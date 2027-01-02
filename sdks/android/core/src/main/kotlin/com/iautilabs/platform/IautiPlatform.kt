package com.iautilabs.platform

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.cancel
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeout
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import kotlinx.serialization.json.put
import java.time.Instant
import java.util.UUID
import java.util.concurrent.atomic.AtomicLong

/**
 * The IAUTI Platform runtime: reads the manifest, evaluates it on the device and exposes the results.
 *
 * ```
 * val platform = IautiPlatform.builder(app = "suitcase", info = AndroidPlatform.info(context))
 *     .use(StaticConfig("https://cdn.example.com/suitcase.json"))
 *     .use(SharedPreferencesStorage(context))
 *     .build()
 * lifecycleScope.launch { platform.start() }
 * ```
 */
public class IautiPlatform private constructor(
    public val app: String,
    public val info: AppInfo,
    private val configSource: ConfigSource?,
    private val storeVersionSource: StoreVersionSource?,
    private val reviewPresenter: ReviewPresenter?,
    private val storage: KeyValueStorage,
    private val factsProviders: List<FactsProvider>,
    private val contextProviders: List<ReportContextProvider>,
    private val hooks: List<Hooks>,
    sinks: List<FeedbackSink>,
    private val staticFacts: Facts,
    private val configTimeoutMs: Long,
    private val factsTimeoutMs: Long,
    private val clock: () -> Long,
    private val newId: () -> String,
    private val scope: CoroutineScope,
    private val autoRetry: Boolean,
    private val presenceSink: PresenceSink?,
    private val presenceIntervalMs: Long,
    private val shakeSource: ShakeSource?,
    private val errorSource: ErrorSource?,
    private val errorPromptCooldownMs: Long,
    private val screenshotSource: ScreenshotSource?,
    private val screenCapture: ScreenCapture?,
) {
    public companion object {
        public fun builder(app: String, info: AppInfo): Builder = Builder(app, info)
    }

    private val key = "platform.$app."
    private val startMutex = Mutex()
    private var started = false
    private var installId: String? = null
    private var installHash: String? = null
    private var facts: Facts = staticFacts
    private var history = ReviewHistory(sessions = 0, firstSeenAt = clock())
    private var rawUpdate: UpdateResult = UpdateResult.NO_MANIFEST
    private val presenceMutex = Mutex()
    private var identity: Identity? = null
    private var identityLoaded = false
    private var lastOutcomeKey: String? = null

    private val _manifest = MutableStateFlow<Manifest?>(null)

    /** The manifest in use (cached or fresh), or null when there is none. */
    public val manifest: StateFlow<Manifest?> = _manifest.asStateFlow()

    public val updates: Updates = Updates()
    public val notices: Notices = Notices()
    public val feedback: Feedback = Feedback(sinks)
    public val review: Review = Review()

    /**
     * Cached manifest → facts → fetch → validate → cache → evaluate. Never throws: every failure
     * goes to `onError` and the SDK keeps (or falls back to) the cached manifest, or none.
     * Safe to call again (on resume, say); sessions are counted once per instance.
     *
     * Returns within the config timeout (1.5 s by default) with the cached manifest when the
     * fetch is slower. The fetch keeps going in the background (up to 30 s); a manifest that
     * lands then is cached and applied, and [manifest], [Updates.state] and the other flows update.
     */
    public suspend fun start() {
        try {
            startMutex.withLock { startLocked() }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            error("start", e)
        }
        if (autoRetry) scope.launchSafely("flush") { feedback.flush() }
        scheduleCheckIn()
    }

    // ---- check-ins and identity (spec §12) ---------------------------------------------------

    /**
     * Tells the presence sink who this install is (after sign-in, when a push token arrives).
     * [userId] and [pushToken] replace the stored values when given; [traits] merge. Kept on the
     * device and sent with every check-in. Without a presence plugin it is only stored.
     * [pushTokenType] says which service issued the token ([PushTokenType.FCM] for Firebase
     * Messaging); left out, the server infers it.
     */
    public suspend fun identify(
        userId: String? = null,
        traits: Map<String, Any?>? = null,
        pushToken: String? = null,
        pushTokenType: PushTokenType? = null,
    ) {
        presenceMutex.withLock {
            ensureIdentity()
            val next = (identity ?: Identity()).merged(Identity(userId, traits, pushToken, pushTokenType))
            identity = next
            guard("storage") { storage.set(key + "identity", next.toJsonObject().toString()) }
        }
        if (started) checkIn(force = true)
    }

    /** Forgets the identity (sign-out). The install stays counted, anonymously. */
    public suspend fun resetIdentity() {
        presenceMutex.withLock {
            identityLoaded = true
            identity = null
            guard("storage") { storage.remove(key + "identity") }
        }
        if (started) checkIn(force = true)
    }

    /** What `identify` stored. */
    public suspend fun identity(): Identity? = presenceMutex.withLock { ensureIdentity(); identity }

    /** The check-in the presence sink would receive now; null before `start`. */
    public suspend fun presenceSnapshot(): PresenceSnapshot? = presenceMutex.withLock { snapshotLocked() }

    /**
     * Sends a check-in now unless an identical one went out within the presence interval (12 h by
     * default). One at a time; returns whether one was sent. `start()` and `updates.check()` call it.
     */
    public suspend fun checkIn(force: Boolean = false): Boolean = presenceMutex.withLock {
        val sink = presenceSink ?: return@withLock false
        val snapshot = snapshotLocked() ?: return@withLock false
        val dedup = snapshot.dedupKey
        val last = guard("storage") { storage.get(key + "presence") }?.split('\n', limit = 2)
        val lastAt = last?.getOrNull(0)?.toLongOrNull()
        if (!checkInDue(last?.getOrNull(1), lastAt, dedup, clock(), presenceIntervalMs, force)) return@withLock false
        val ok = bounded("presence", PRESENCE_TIMEOUT_MS) { sink.report(snapshot); true } ?: false
        if (ok) guard("storage") { storage.set(key + "presence", "${clock()}\n$dedup") }
        ok
    }

    @Volatile private var backgroundCheckIn: Job? = null

    /** Waits for the check-in `start()`, `updates.check()` or a new decision started in the background. For tests. */
    public suspend fun awaitBackgroundCheckIn() {
        backgroundCheckIn?.join()
    }

    private fun scheduleCheckIn() {
        val previous = backgroundCheckIn
        backgroundCheckIn = scope.launchSafely("presence") {
            previous?.join()
            checkIn()
        }
    }

    private suspend fun ensureIdentity() {
        if (identityLoaded) return
        identityLoaded = true
        identity = guard("storage") { storage.get(key + "identity") }?.let(::identityFromJson)
    }

    private suspend fun snapshotLocked(): PresenceSnapshot? {
        val id = installId ?: return null
        ensureIdentity()
        val m = _manifest.value
        val u = rawUpdate
        return PresenceSnapshot(
            installId = id,
            app = PresenceSnapshot.App(
                id = app, platform = info.platform, version = info.version, build = info.build,
                osVersion = info.osVersion, locale = info.locale, region = info.region?.uppercase(),
                installSource = info.installSource,
            ),
            sessions = history.sessions.coerceAtLeast(1),
            firstSeenAt = history.firstSeenAt,
            update = if (m == null) null else PresenceSnapshot.Update(u.outcome.wire, u.ruleId, u.target),
            identity = identity,
            at = clock(),
        )
    }

    private suspend fun startLocked() {
        if (!started) {
            loadIdentity()
            feedback.loadQueue()
            feedback.loadSwitches()
            started = true
            guard("cache") {
                storage.get(key + "manifest")?.let { Manifest.parse(it) }?.let { cached ->
                    _manifest.value = cached
                    emit { it.onConfig?.invoke(ConfigEvent(cached.manifestVersion, ConfigOrigin.CACHE)) }
                }
            }
        }
        facts = collectFacts()
        evaluate(lookupStore = false)
        try {
            loadConfig()
        } finally {
            updates.settle()
            feedback.syncErrorSource()
        }
    }

    /** Bumped by every config load; a late manifest applies only if no newer load started since. */
    private val configSeq = AtomicLong(0)

    @Volatile private var lateConfig: Job? = null

    /** Waits for a manifest fetch that outlived the config timeout to land (or give up). For tests. */
    public suspend fun awaitLateConfig() {
        lateConfig?.join()
    }

    private suspend fun loadConfig() {
        val source = configSource ?: return evaluate(lookupStore = true)
        val seq = configSeq.incrementAndGet()
        // Detached from the caller so a source that ignores cancellation cannot hold start() up,
        // and not cancelled at the budget: a slow link still gets a new rule or kill switch, applied
        // when it arrives (the next launch would otherwise get a 304 for it and keep the stale cache).
        val fetch = scope.async {
            withTimeout(maxOf(configTimeoutMs, LATE_CONFIG_TIMEOUT_MS)) { source.load(info) }
        }
        val text = try {
            withTimeoutOrNull(configTimeoutMs) { fetch.await() }
                ?: if (fetch.isCompleted) fetch.await() else null.also { lateConfig(fetch, seq) }
        } catch (e: CancellationException) {
            if (!currentCoroutineContext().isActive) {
                fetch.cancel()
                throw e
            }
            error("config", e)
            null
        } catch (e: Throwable) {
            error("config", e)
            null
        }
        if (text != null) applyFresh(text)
        evaluate(lookupStore = true)
    }

    private fun lateConfig(fetch: Deferred<String?>, seq: Long) {
        error("config", IllegalStateException("timed out after $configTimeoutMs ms; still loading in the background"))
        lateConfig = scope.launch {
            val text = try {
                fetch.await()
            } catch (e: CancellationException) {
                if (!isActive) throw e
                error("config", e) // the background fetch hit its own upper timeout
                null
            } catch (e: Throwable) {
                error("config", e)
                null
            } ?: return@launch
            startMutex.withLock {
                // A newer start() fetched since: its answer is fresher than this one.
                if (seq != configSeq.get()) return@withLock
                if (guard("config") { applyFresh(text) } == true) {
                    guard("evaluate") { evaluate(lookupStore = true) }
                    feedback.syncErrorSource()
                }
            }
        }
    }

    /** Validates, caches and publishes a fetched manifest. False when it was rejected. */
    private suspend fun applyFresh(text: String): Boolean {
        val fresh = Manifest.parse(text)
        if (fresh == null) {
            error("config", IllegalArgumentException("manifest rejected: not JSON or schemaVersion != 1"))
            return false
        }
        guard("cache") { storage.set(key + "manifest", text) }
        _manifest.value = fresh
        emit { it.onConfig?.invoke(ConfigEvent(fresh.manifestVersion, ConfigOrigin.NETWORK)) }
        return true
    }

    /** The lowercase hex SHA-256 of this install's id, for `installAllowlist` (show it on a debug screen). */
    public suspend fun installHash(): String {
        startMutex.withLock { if (installId == null) loadIdentity() }
        return installHash!!
    }

    /** Stops retry timers. The instance is unusable afterwards. */
    public fun close() {
        scope.cancel()
    }

    private suspend fun loadIdentity() {
        val id = guard("storage") { storage.get(key + "installId") } ?: newId().also { guard("storage") { storage.set(key + "installId", it) } }
        installId = id
        installHash = sha256Hex(id)
        val now = clock()
        val firstSeen = guard("storage") { storage.get(key + "firstSeenAt")?.toLongOrNull() }
            ?: now.also { guard("storage") { storage.set(key + "firstSeenAt", it.toString()) } }
        val sessions = (guard("storage") { storage.get(key + "sessions")?.toIntOrNull() } ?: 0) + 1
        guard("storage") { storage.set(key + "sessions", sessions.toString()) }
        history = ReviewHistory(sessions, firstSeen, readPrompts())
        notices.loadDismissed()
        updates.loadDismissed()
    }

    private fun context(): EvalContext = EvalContext(
        platform = info.platform,
        version = info.version,
        build = info.build,
        osVersion = info.osVersion,
        region = info.region?.uppercase(),
        locale = info.locale,
        installSource = info.installSource,
        installId = installId,
        installHash = installHash,
        now = clock(),
    )

    private suspend fun collectFacts(): Facts {
        if (factsProviders.isEmpty()) return staticFacts
        val results = factsProviders.mapIndexed { i, provider ->
            scope.async { bounded("facts[$i]", factsTimeoutMs) { provider() } }
        }.awaitAll()
        val merged = LinkedHashMap(staticFacts)
        for (r in results) if (r != null) merged.putAll(r)
        return merged
    }

    /**
     * With a store source, a due update is published only with the store's answer: until then the
     * decision stays as it was, so a prompt never shows and vanishes again (spec §6.1).
     */
    private suspend fun evaluate(lookupStore: Boolean) {
        val m = _manifest.value
        val ctx = context()
        var result = evaluateUpdate(m, ctx, facts)
        val source = storeVersionSource
        if (source != null && (result.outcome == Outcome.REQUIRED || result.outcome == Outcome.RECOMMENDED)) {
            if (!lookupStore) {
                notices.publish(m, ctx)
                feedback.publishConfig(m, ctx)
                return
            }
            val store = bounded("storeVersion", configTimeoutMs) { source.latestVersion(info) }
            if (store != null) result = evaluateUpdate(m, ctx, facts, store)
        }
        rawUpdate = result
        updates.publish()
        notices.publish(m, ctx)
        feedback.publishConfig(m, ctx)
        emit { it.onUpdateOutcome?.invoke(UpdateOutcomeEvent(result, m?.manifestVersion)) }
        // The installs table shows the decision the app acts on: check in when it changes after
        // this launch's config load (the store lookup finished, a refresh brought a new rule).
        val outcomeKey = updatePromptKey(result) ?: "${result.outcome.wire}|${result.reason.wire}"
        if (outcomeKey != lastOutcomeKey) {
            val changed = lastOutcomeKey != null
            lastOutcomeKey = outcomeKey
            if (changed && updates.settled.value) scheduleCheckIn()
        }
    }

    // ---- sub-APIs ---------------------------------------------------------------------------

    public inner class Updates internal constructor() {
        private val _state = MutableStateFlow(UpdateResult.NO_MANIFEST)
        /** Spec §6.1: dismissed prompt keys, newest last, at most [MAX_DISMISSED_UPDATES]. */
        private var dismissedKeys: List<String> = emptyList()

        /** The update outcome to show. A dismissed recommended update reads `none` / `dismissed`. */
        public val state: StateFlow<UpdateResult> = _state.asStateFlow()

        /** Re-evaluates now, with fresh facts and the store version when a source is installed. */
        public suspend fun check(): UpdateResult {
            try {
                startMutex.withLock {
                    if (!started) loadIdentity().also { started = true }
                    facts = collectFacts()
                    evaluate(lookupStore = true)
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                error("updates.check", e)
            }
            scheduleCheckIn()
            return _state.value
        }

        private val _settled = MutableStateFlow(false)

        /**
         * This launch's first config load finished (fresh, failed or timed out). Show a
         * recommended prompt only then, so it never shows text a fresher manifest replaces
         * (spec §6.1); `required` and `block` show at once (`required` after the store's answer,
         * when a [StoreVersionSource] is installed).
         */
        public val settled: StateFlow<Boolean> = _settled.asStateFlow()

        internal fun settle() {
            _settled.value = true
        }

        /** Spec §6.1: identifies the current prompt; show a one-time prompt once per key. */
        public val promptKey: String? get() = updatePromptKey(rawUpdate)

        /**
         * Hides the current recommended update until its rule, target or text changes (spec §6.1).
         * Keeps the [MAX_DISMISSED_UPDATES] most recent dismissals.
         */
        public suspend fun dismiss() {
            val current = rawUpdate
            if (current.outcome != Outcome.RECOMMENDED) return
            val k = updatePromptKey(current) ?: return
            dismissedKeys = (dismissedKeys.filter { it != k } + k).takeLast(MAX_DISMISSED_UPDATES)
            guard("storage") { storage.set(key + "dismissedUpdateKeys", dismissedKeys.joinToString("\n")) }
            publish()
        }

        internal suspend fun loadDismissed() {
            dismissedKeys = guard("storage") { storage.get(key + "dismissedUpdateKeys") }
                ?.split('\n')?.filter { it.isNotEmpty() } ?: emptyList()
            // Before prompt keys only the last dismissed target was kept; it cannot be carried over.
            guard("storage") { storage.remove(key + "dismissedUpdate") }
        }

        internal fun publish() {
            val r = rawUpdate
            val k = updatePromptKey(r)
            _state.value = if (r.outcome == Outcome.RECOMMENDED && k != null && k in dismissedKeys) {
                UpdateResult(Outcome.NONE, UpdateReason.DISMISSED, target = r.target, storeUrl = r.storeUrl)
            } else {
                r
            }
        }
    }

    public inner class Notices internal constructor() {
        private val _state = MutableStateFlow<List<Notice>>(emptyList())
        private val dismissed = LinkedHashSet<String>()

        /** Notices to show now, in manifest order. */
        public val state: StateFlow<List<Notice>> = _state.asStateFlow()

        /** Hides a dismissible notice for good (persisted). */
        public suspend fun dismiss(id: String) {
            val notice = _manifest.value?.notices?.firstOrNull { it.id == id }
            if (notice != null && !notice.dismissible) return
            dismissed += id
            guard("storage") {
                storage.set(key + "dismissedNotices", JsonArray(dismissed.map { JsonPrimitive(it) }).toString())
            }
            _state.value = _state.value.filter { it.id != id }
        }

        internal suspend fun loadDismissed() {
            guard("storage") {
                storage.get(key + "dismissedNotices")?.let { text ->
                    Json.parseToJsonElement(text).let { it as? JsonArray }?.forEach { dismissed += it.jsonPrimitive.content }
                }
            }
        }

        internal fun publish(m: Manifest?, ctx: EvalContext) {
            _state.value = evaluateNotices(m, ctx, facts, dismissed)
        }
    }

    public data class ReviewMomentResult(val shown: Boolean, val reason: ReviewReason)

    public inner class Review internal constructor() {
        /**
         * Call when the user finished something worth a review prompt. Shows the store's prompt when
         * the manifest allows it (spec §8) and no required/block update is pending.
         */
        public suspend fun moment(id: String): ReviewMomentResult {
            val result = try {
                decide(id)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                error("review", e)
                ReviewMomentResult(false, ReviewReason.PRESENTER_FAILED)
            }
            emit { it.onReviewMoment?.invoke(id, result.shown, result.reason) }
            return result
        }

        private suspend fun decide(id: String): ReviewMomentResult {
            val pending = rawUpdate.outcome
            if (pending == Outcome.REQUIRED || pending == Outcome.BLOCK) return ReviewMomentResult(false, ReviewReason.UPDATE_PENDING)
            val ctx = context()
            val decision = evaluateReview(_manifest.value, ctx, facts, id, history)
            if (!decision.show) return ReviewMomentResult(false, decision.reason)
            val presenter = reviewPresenter ?: return ReviewMomentResult(false, ReviewReason.NO_PRESENTER)
            try {
                presenter.requestReview()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                error("review.presenter", e)
                return ReviewMomentResult(false, ReviewReason.PRESENTER_FAILED)
            }
            history = history.copy(prompts = history.prompts + ReviewPrompt(ctx.now, info.version))
            guard("storage") {
                storage.set(key + "reviewPrompts", buildJsonArray {
                    for (p in history.prompts) add(buildJsonObject { put("at", p.at); put("version", p.version) })
                }.toString())
            }
            return ReviewMomentResult(true, ReviewReason.OK)
        }
    }

    private suspend fun readPrompts(): List<ReviewPrompt> = guard("storage") {
        storage.get(key + "reviewPrompts")?.let { text ->
            (Json.parseToJsonElement(text) as? JsonArray)?.map {
                val o = it.jsonObject
                ReviewPrompt(o.getValue("at").jsonPrimitive.long, o.getValue("version").jsonPrimitive.content)
            }
        }
    } ?: emptyList()

    public inner class Feedback internal constructor(private val sinks: List<FeedbackSink>) {
        private val _config = MutableStateFlow(resolveFeedbackConfig(null, EvalContext(info.platform, info.version, now = 0)))
        private val _pending = MutableStateFlow(0)
        private val queueMutex = Mutex()
        private var queue: MutableList<QueueItem> = mutableListOf()
        private var queueLoaded = false
        private val appContext = LinkedHashMap<String, String>()
        private var retryJob: Job? = null

        private val _prompt = MutableStateFlow<FeedbackPrompt?>(null)
        private val promptLock = Any()
        private var lastErrorPromptAt: Long? = null
        private var errorSubscription: AutoCloseable? = null
        private val _userOff = MutableStateFlow<Set<FeedbackTrigger>>(emptySet())
        private val _switches = MutableStateFlow<List<FeedbackTriggerSwitch>>(emptyList())
        private val switchesMutex = Mutex()

        /**
         * Spec §9.1: the current prompt (shake, screenshot or error), or null. While it is collected
         * and those triggers fire, the installed [ShakeSource] and [ScreenshotSource] listen.
         * Cleared by [dismissPrompt] and by a submitted report.
         */
        public val prompt: StateFlow<FeedbackPrompt?> = _prompt.asStateFlow()

        /**
         * The switches a form shows ("Shake to report a problem"): triggers on in the manifest
         * with `userCanDisable`, in spec order, with the user's choice.
         */
        public val switches: StateFlow<List<FeedbackTriggerSwitch>> = _switches.asStateFlow()

        init {
            // Shakes and screenshots feed the prompt only while someone collects it, so the sensors
            // stay off otherwise.
            shakeSource?.let { source -> gate("shake", FeedbackTrigger.SHAKE) { source.onShake { shake() } } }
            screenshotSource?.let { source ->
                gate("screenshots", FeedbackTrigger.SCREENSHOT) { source.onScreenshot { screenshotTaken() } }
            }
        }

        private fun gate(where: String, trigger: FeedbackTrigger, subscribe: () -> AutoCloseable) {
            scope.launchSafely(where) {
                var handle: AutoCloseable? = null
                try {
                    combine(_prompt.subscriptionCount, _config, _userOff) { watchers, c, off -> watchers > 0 && fires(trigger, c, off) }
                        .distinctUntilChanged()
                        .collect { on ->
                            if (on && handle == null) {
                                handle = guard(where) { subscribe() }
                            } else if (!on) {
                                handle?.let { h -> guard(where) { h.close() } }
                                handle = null
                            }
                        }
                } finally {
                    handle?.close()
                }
            }
        }

        private fun fires(trigger: FeedbackTrigger, c: FeedbackConfig = _config.value, off: Set<FeedbackTrigger> = _userOff.value): Boolean {
            val t = c.trigger(trigger)
            return c.enabled && t.action != FeedbackTriggerAction.OFF && !(t.userCanDisable && trigger in off)
        }

        private fun publishSwitches() {
            val c = _config.value
            val off = _userOff.value
            _switches.value = if (!c.enabled) emptyList() else FeedbackTrigger.entries.mapNotNull { t ->
                val tc = c.trigger(t)
                if (tc.action == FeedbackTriggerAction.OFF || !tc.userCanDisable) null else FeedbackTriggerSwitch(t, t !in off)
            }
        }

        /** Whether a trigger fires now: on in the manifest, feedback enabled, not switched off by the user. */
        public fun triggerEnabled(trigger: FeedbackTrigger): Boolean = fires(trigger)

        /**
         * The user's own switch for a trigger, kept on the device. Applies only where the manifest
         * sets `userCanDisable`; the manifest's `off` always wins. Safe from any thread.
         */
        public fun setTriggerEnabled(trigger: FeedbackTrigger, on: Boolean) {
            synchronized(promptLock) {
                val current = _userOff.value
                val next = if (on) current - trigger else current + trigger
                if (next == current) return
                _userOff.value = next
            }
            publishSwitches()
            syncErrorSource()
            scope.launchSafely("storage") { saveSwitches() }
        }

        /** Writes the switches as they are when the write runs, so the last change always lands. */
        internal suspend fun saveSwitches() {
            switchesMutex.withLock {
                val off = _userOff.value
                guard("storage") {
                    storage.set(key + "feedback.triggersOff", JsonArray(FeedbackTrigger.entries.filter { it in off }.map { JsonPrimitive(it.wire) }).toString())
                }
            }
        }

        internal suspend fun loadSwitches() {
            val stored = guard("storage") { storage.get(key + "feedback.triggersOff") }?.let { text ->
                runCatching { (Json.parseToJsonElement(text) as? JsonArray)?.mapNotNull { FeedbackTrigger.fromWire((it as? JsonPrimitive)?.content) } }.getOrNull()
            }
            if (stored != null) _userOff.value = stored.toSet()
            publishSwitches()
        }

        /**
         * After an error (a caught exception, a failed sync): raises an error prompt when the error
         * trigger fires, [start] finished, no error prompt was raised within the cooldown (default
         * 5 min) and no fresher prompt is up. Only the error's type is kept, never its message or
         * stack. [eventId] links the report to the crash; [source] is a short label (`sync`).
         * Returns whether a prompt was raised (with `screenshot: attach` it arrives once the screen
         * is captured). Safe from any thread.
         */
        public fun reportError(error: Throwable, eventId: String? = null, source: String? = null): Boolean =
            raiseError(PromptFilter.nameOf(error), eventId, source)

        /** [reportError] with the error's type name, e.g. from a crash reporter. */
        public fun reportError(name: String?, eventId: String? = null, source: String? = null): Boolean =
            raiseError(name, eventId, source)

        /**
         * The device was shaken: raises a shake prompt when the shake trigger fires. The installed
         * [ShakeSource] calls it for you; call it when you detect shakes yourself.
         */
        public fun shake(): Boolean = raiseTrigger(FeedbackTrigger.SHAKE)

        /**
         * The user took a system screenshot: raises a screenshot prompt when that trigger fires.
         * The installed [ScreenshotSource] calls it for you.
         */
        public fun screenshotTaken(): Boolean = raiseTrigger(FeedbackTrigger.SCREENSHOT)

        /** The user declined or closed the form: forget the prompt. */
        public fun dismissPrompt() {
            _prompt.value = null
        }

        /** Captures the screen with the installed [ScreenCapture] when the manifest allows screenshots (3 s at most). */
        public suspend fun captureScreen(): Attachment? {
            val capture = screenCapture ?: return null
            if (!_config.value.screenshot) return null
            return bounded("captureScreen", 3_000) { capture.capture() }
        }

        /** The prompt [trigger] raises as the manifest configures it, before any screenshot. */
        private fun promptFor(trigger: FeedbackTrigger, at: Long): FeedbackPrompt {
            val t = _config.value.trigger(trigger)
            return FeedbackPrompt(
                trigger, at,
                action = if (t.action == FeedbackTriggerAction.FORM) FeedbackPrompt.Action.FORM else FeedbackPrompt.Action.ASK,
                kind = t.kind,
                screenshotMode = t.screenshot,
            )
        }

        /** Raises [prompt]; with `screenshot: attach` the screen is captured first, at trigger time. */
        private fun deliver(prompt: FeedbackPrompt) {
            if (prompt.screenshotMode != FeedbackScreenshotMode.ATTACH || screenCapture == null) {
                raise(prompt)
                return
            }
            scope.launchSafely("captureScreen") { raise(prompt.copy(screenshot = captureScreen())) }
        }

        private fun raiseTrigger(trigger: FeedbackTrigger): Boolean {
            if (!fires(trigger)) return false
            deliver(promptFor(trigger, clock()))
            return true
        }

        private fun raiseError(name: String?, eventId: String?, source: String?): Boolean {
            if (!updates.settled.value || !fires(FeedbackTrigger.ERROR)) return false
            val prompt = synchronized(promptLock) {
                val now = clock()
                val last = lastErrorPromptAt
                if (last != null && now - last < errorPromptCooldownMs) return false
                // Leave a prompt the user may be answering right now (a fresh shake) alone.
                val current = _prompt.value
                if (current != null && now - current.at < errorPromptCooldownMs) return false
                lastErrorPromptAt = now
                promptFor(FeedbackTrigger.ERROR, now).copy(
                    eventId = PromptFilter.token(eventId),
                    errorName = PromptFilter.errorName(name),
                    source = PromptFilter.token(source),
                )
            }
            deliver(prompt)
            return true
        }

        private fun raise(prompt: FeedbackPrompt) {
            _prompt.value = prompt
            val event = prompt.copy(screenshot = prompt.screenshot?.copy(data = null))
            emit { it.onFeedbackPrompt?.invoke(event) }
        }

        /** Listens to the [ErrorSource] while the error trigger fires and start has finished. */
        internal fun syncErrorSource() {
            val source = errorSource ?: return
            val want = updates.settled.value && fires(FeedbackTrigger.ERROR)
            synchronized(promptLock) {
                if (want && errorSubscription == null) {
                    errorSubscription = try {
                        source.onError { e -> raiseError(e.errorName, e.eventId, source.name) }
                    } catch (e: Throwable) {
                        error("errorSource", e)
                        null
                    }
                } else if (!want) {
                    errorSubscription?.let { runCatching { it.close() } }
                    errorSubscription = null
                }
            }
        }

        /** The primary sink's thread token per report sent this session, for [submit]'s answer. */
        private val threadTokens = java.util.concurrent.ConcurrentHashMap<String, String>()

        /** Whether feedback shows and how the form looks (spec §9). */
        public val config: StateFlow<FeedbackConfig> = _config.asStateFlow()

        /** Reports the primary sink has not taken yet. */
        public val pending: StateFlow<Int> = _pending.asStateFlow()

        /** Adds (or with null removes) a context entry for later reports, e.g. `setContext("screen", "export")`. */
        public fun setContext(key: String, value: String?) {
            synchronized(appContext) { if (value == null) appContext.remove(key) else appContext[key] = value }
        }

        /** The exact report [submit] would send, to show the user first. */
        public suspend fun preview(draft: FeedbackDraft): FeedbackReport {
            // Plugins first, then the prompt (its event id wins over a plugin's last event id: it is
            // the error the user saw), then the app's own lines.
            val context = LinkedHashMap<String, String>()
            contextProviders.forEachIndexed { i, provider ->
                bounded("reportContext[$i]", factsTimeoutMs) { provider() }?.let { context.putAll(it) }
            }
            _prompt.value?.let { context.putAll(it.context) }
            context.putAll(synchronized(appContext) { LinkedHashMap(appContext) })
            val config = _config.value
            val m = _manifest.value
            val update = rawUpdate
            return FeedbackReport(
                id = newId(),
                kind = draft.kind,
                message = draft.message.trim(),
                email = if (config.email == "hidden") null else draft.email?.trim()?.takeIf { it.isNotEmpty() },
                context = context,
                attachments = if (config.screenshot) draft.attachments else draft.attachments.filterNot { it.contentType.startsWith("image/") },
                app = ReportApp(app, info.platform, info.version, info.build, info.osVersion, info.locale, info.installSource),
                update = if (m == null) null else ReportUpdate(update.ruleId, update.outcome, m.manifestVersion),
                createdAt = Instant.ofEpochMilli(clock()).toString(),
            )
        }

        /** Validates, queues (persisted) and tries to send at once. */
        public suspend fun submit(draft: FeedbackDraft): SubmitResult {
            validate(draft.message, draft.email)?.let { return SubmitResult.Invalid(it) }
            return submit(preview(draft))
        }

        /** Sends a report from [preview] as it was shown. */
        public suspend fun submit(report: FeedbackReport): SubmitResult {
            validate(report.message, report.email)?.let { return SubmitResult.Invalid(it) }
            _prompt.value = null
            val now = clock()
            val item = QueueItem(report, sinks.first().name, sinks.associate { it.name to SinkState(0, now) }.toMutableMap(), false)
            queueMutex.withLock {
                ensureQueue()
                queue.removeAll { it.report.id == report.id }
                queue += item
                saveQueue()
            }
            emit { it.onReportQueued?.invoke(report.id) }
            flush()
            return SubmitResult.Queued(report.id, item.primarySent, threadTokens.remove(report.id))
        }

        private fun validate(message: String, email: String?): FeedbackError? {
            val config = _config.value
            if (!config.enabled) return FeedbackError.DISABLED
            if (sinks.isEmpty()) return FeedbackError.NO_SINK
            val text = message.trim()
            if (text.isEmpty()) return FeedbackError.EMPTY
            if (text.length > config.maxLength) return FeedbackError.TOO_LONG
            val mail = email?.trim().orEmpty()
            if (config.email == "required" && mail.isEmpty()) return FeedbackError.EMAIL_REQUIRED
            if (config.email != "hidden" && mail.isNotEmpty() && !EMAIL.matches(mail)) return FeedbackError.INVALID_EMAIL
            return null
        }

        /**
         * Tries every due delivery now. Each sink retries on its own with exponential backoff
         * (30 s doubling, capped at 1 h, at most [MAX_ATTEMPTS] tries). Returns the reports still pending.
         */
        public suspend fun flush(): Int {
            queueMutex.withLock {
                ensureQueue()
                val byName = sinks.associateBy { it.name }
                for (item in queue.toList()) {
                    val order = item.sinks.keys.sortedBy { if (it == item.primary) 0 else 1 }
                    for (name in order) {
                        val state = item.sinks[name] ?: continue
                        if (state.nextAt > clock()) continue
                        val sink = byName[name]
                        if (sink == null) {
                            item.sinks.remove(name)
                            continue
                        }
                        val report = if (sink.acceptsAttachments) item.report else item.report.copy(attachments = emptyList())
                        try {
                            val result = sink.submit(report, SinkMeta(installId))
                            item.sinks.remove(name)
                            if (name == item.primary) {
                                item.primarySent = true
                                result.threadToken?.let { threadTokens[item.report.id] = it }
                            }
                            emit { it.onReportSent?.invoke(item.report.id, name) }
                        } catch (e: CancellationException) {
                            throw e
                        } catch (e: RetryableException) {
                            val attempts = state.attempts + 1
                            if (attempts >= MAX_ATTEMPTS) {
                                item.sinks.remove(name)
                                emit { it.onReportFailed?.invoke(item.report.id, name, true) }
                            } else {
                                item.sinks[name] = SinkState(attempts, clock() + backoff(attempts))
                                emit { it.onReportFailed?.invoke(item.report.id, name, false) }
                            }
                        } catch (e: Throwable) {
                            item.sinks.remove(name)
                            emit { it.onReportFailed?.invoke(item.report.id, name, true) }
                        }
                    }
                    if (item.sinks.isEmpty()) queue.remove(item)
                }
                saveQueue()
                scheduleRetry()
                return _pending.value
            }
        }

        internal suspend fun loadQueue() {
            queueMutex.withLock { ensureQueue() }
        }

        private suspend fun ensureQueue() {
            if (queueLoaded) return
            queueLoaded = true
            queue = guard("queue") {
                storage.get(key + "queue")?.let { text ->
                    (Json.parseToJsonElement(text) as? JsonArray)?.mapNotNull { QueueItem.fromJson(it as? JsonObject) }?.toMutableList()
                }
            } ?: mutableListOf()
            updatePending()
        }

        private suspend fun saveQueue() {
            guard("queue") {
                if (queue.isEmpty()) storage.remove(key + "queue")
                else storage.set(key + "queue", JsonArray(queue.map { it.toJson() }).toString())
            }
            updatePending()
        }

        private fun updatePending() {
            _pending.value = queue.count { !it.primarySent && it.sinks.containsKey(it.primary) }
        }

        private fun scheduleRetry() {
            if (!autoRetry) return
            val next = queue.flatMap { it.sinks.values }.minOfOrNull { it.nextAt } ?: return
            retryJob?.cancel()
            retryJob = scope.launchSafely("flush") {
                kotlinx.coroutines.delay((next - clock()).coerceAtLeast(1_000))
                flush()
            }
        }

        internal fun publishConfig(m: Manifest?, ctx: EvalContext) {
            _config.value = resolveFeedbackConfig(m, ctx, facts)
            publishSwitches()
            syncErrorSource()
        }
    }

    // ---- helpers ----------------------------------------------------------------------------

    private suspend fun <T> bounded(where: String, timeoutMs: Long, block: suspend () -> T?): T? {
        // Detached from the caller so a source that ignores cancellation cannot hold start() up.
        val job = scope.async { block() }
        return try {
            withTimeoutOrNull(timeoutMs) { job.await() } ?: run {
                if (job.isActive) error(where, IllegalStateException("timed out after $timeoutMs ms"))
                job.cancel()
                null
            }
        } catch (e: CancellationException) {
            job.cancel()
            // The caller was cancelled: propagate. A source that threw its own cancellation: an error.
            if (!currentCoroutineContext().isActive) throw e
            error(where, e)
            null
        } catch (e: Throwable) {
            error(where, e)
            null
        }
    }

    private suspend fun <T> guard(where: String, block: suspend () -> T?): T? = try {
        block()
    } catch (e: CancellationException) {
        throw e
    } catch (e: Throwable) {
        error(where, e)
        null
    }

    private fun CoroutineScope.launchSafely(where: String, block: suspend () -> Unit): Job =
        launch { guard(where) { block() } }

    private inline fun emit(call: (Hooks) -> Unit) {
        for (h in hooks) {
            try {
                call(h)
            } catch (e: Throwable) {
                error("hook", e)
            }
        }
    }

    private fun error(where: String, e: Throwable) {
        for (h in hooks) {
            try {
                h.onError?.invoke(where, e)
            } catch (_: Throwable) {
                // An error hook that throws is ignored.
            }
        }
    }

    /** Collects plugins. Ports with one owner: last `use()` wins. Sinks, facts, context and hooks add up. */
    public class Builder internal constructor(private val app: String, private val info: AppInfo) {
        private var configSource: ConfigSource? = null
        private var storeVersionSource: StoreVersionSource? = null
        private var reviewPresenter: ReviewPresenter? = null
        private var storage: KeyValueStorage? = null
        private val sinks = mutableListOf<FeedbackSink>()
        private val factsProviders = mutableListOf<FactsProvider>()
        private val contextProviders = mutableListOf<ReportContextProvider>()
        private val hooks = mutableListOf<Hooks>()
        private var facts: Facts = emptyMap()
        private var configTimeoutMs = 1_500L
        private var factsTimeoutMs = 300L
        private var clock: () -> Long = System::currentTimeMillis
        private var newId: () -> String = { UUID.randomUUID().toString() }
        private var scope: CoroutineScope? = null
        private var autoRetry = true
        private var presence: PresenceSink? = null
        private var presenceIntervalMs = 12 * 60 * 60 * 1000L
        private var shake: ShakeSource? = null
        private var errorSource: ErrorSource? = null
        private var errorPromptCooldownMs = 5 * 60 * 1000L
        private var screenshots: ScreenshotSource? = null
        private var screenCapture: ScreenCapture? = null

        /** @throws IllegalArgumentException when the plugin needs a newer plugin API than this SDK has. */
        public fun use(plugin: Plugin): Builder = apply {
            require(plugin.apiVersion <= Plugin.API_VERSION) {
                "IAUTI Platform plugin '${plugin.name}' needs plugin API ${plugin.apiVersion}; this SDK speaks ${Plugin.API_VERSION}"
            }
            plugin.configSource?.let { configSource = it }
            plugin.storeVersionSource?.let { storeVersionSource = it }
            plugin.reviewPresenter?.let { reviewPresenter = it }
            plugin.storage?.let { storage = it }
            sinks += plugin.feedbackSinks
            plugin.facts?.let { factsProviders += it }
            plugin.reportContext?.let { contextProviders += it }
            plugin.hooks?.let { hooks += it }
            plugin.presence?.let { presence = it }
            plugin.shake?.let { shake = it }
            plugin.errorSource?.let { errorSource = it }
            plugin.screenshots?.let { screenshots = it }
            plugin.screenCapture?.let { screenCapture = it }
        }

        /** Installs a plugin bundle such as `PlatformCloud(key)`. */
        public fun use(provider: PluginProvider): Builder = use(provider.asPlugin())
        public fun use(sink: PresenceSink): Builder = use(Plugin(name = sink.name, presence = sink))

        /** Spec §12: an unchanged check-in is sent again after this long. Default 12 h. */
        public fun presenceInterval(ms: Long): Builder = apply { presenceIntervalMs = ms }

        public fun use(source: ConfigSource): Builder = use(Plugin(name = "config", configSource = source))
        public fun use(sink: FeedbackSink): Builder = use(Plugin(name = sink.name, feedbackSinks = listOf(sink)))
        public fun use(source: StoreVersionSource): Builder = use(Plugin(name = "store", storeVersionSource = source))
        public fun use(presenter: ReviewPresenter): Builder = use(Plugin(name = "review", reviewPresenter = presenter))
        public fun use(storage: KeyValueStorage): Builder = use(Plugin(name = "storage", storage = storage))
        public fun use(hooks: Hooks): Builder = use(Plugin(name = "hooks", hooks = hooks))
        public fun use(source: ShakeSource): Builder = use(Plugin(name = "shake", shake = source))
        public fun use(source: ErrorSource): Builder = use(Plugin(name = source.name, errorSource = source))
        public fun use(source: ScreenshotSource): Builder = use(Plugin(name = "screenshots", screenshots = source))
        public fun use(capture: ScreenCapture): Builder = use(Plugin(name = "screen-capture", screenCapture = capture))

        /** Spec §9.1: at most one error prompt per this long, so an error loop never nags. Default 5 min. */
        public fun errorPromptCooldown(ms: Long): Builder = apply { errorPromptCooldownMs = ms }
        public fun facts(provider: FactsProvider): Builder = use(Plugin(name = "facts", facts = provider))
        public fun reportContext(provider: ReportContextProvider): Builder = use(Plugin(name = "context", reportContext = provider))

        /** Facts the app knows up front (`plan`, `trial`). Providers override them. */
        public fun facts(values: Facts): Builder = apply { facts = values }

        /**
         * How long `start()` waits for the manifest (default 1.5 s). A slower fetch is not
         * cancelled: it finishes in the background and its manifest is applied when it arrives.
         */
        public fun configTimeout(ms: Long): Builder = apply { configTimeoutMs = ms }
        public fun factsTimeout(ms: Long): Builder = apply { factsTimeoutMs = ms }
        public fun clock(clock: () -> Long): Builder = apply { this.clock = clock }
        public fun idGenerator(newId: () -> String): Builder = apply { this.newId = newId }

        /** Where background work runs (fetch, retries). Defaults to a private Dispatchers.Default scope. */
        public fun scope(scope: CoroutineScope): Builder = apply { this.scope = scope }

        /** Retry queued reports on a timer. On by default; turn off to only send on start/submit/flush. */
        public fun autoRetry(enabled: Boolean): Builder = apply { autoRetry = enabled }

        public fun build(): IautiPlatform = IautiPlatform(
            app = app,
            info = info,
            configSource = configSource,
            storeVersionSource = storeVersionSource,
            reviewPresenter = reviewPresenter,
            storage = storage ?: MemoryStorage(),
            factsProviders = factsProviders.toList(),
            contextProviders = contextProviders.toList(),
            hooks = hooks.toList(),
            sinks = sinks.distinctBy { it.name },
            staticFacts = facts,
            configTimeoutMs = configTimeoutMs,
            factsTimeoutMs = factsTimeoutMs,
            clock = clock,
            newId = newId,
            scope = scope ?: CoroutineScope(SupervisorJob() + Dispatchers.Default),
            autoRetry = autoRetry,
            presenceSink = presence,
            presenceIntervalMs = presenceIntervalMs,
            shakeSource = shake,
            errorSource = errorSource,
            errorPromptCooldownMs = errorPromptCooldownMs,
            screenshotSource = screenshots,
            screenCapture = screenCapture,
        )
    }
}

private const val PRESENCE_TIMEOUT_MS = 10_000L

/** How long a manifest fetch may run on after the config timeout before it is given up. */
private const val LATE_CONFIG_TIMEOUT_MS = 30_000L

/** Tries per sink before the report is given up for that sink. */
public const val MAX_ATTEMPTS: Int = 8

internal fun backoff(attempts: Int): Long = (30_000L shl (attempts - 1).coerceIn(0, 7)).coerceAtMost(3_600_000L)

private val EMAIL = Regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$")

internal data class SinkState(val attempts: Int, val nextAt: Long)

internal class QueueItem(
    val report: FeedbackReport,
    val primary: String,
    val sinks: MutableMap<String, SinkState>,
    var primarySent: Boolean,
) {
    fun toJson(): JsonObject = buildJsonObject {
        put("report", report.toJsonObject())
        put("primary", primary)
        put("primarySent", primarySent)
        put("sinks", buildJsonObject {
            for ((name, s) in sinks) put(name, buildJsonObject { put("attempts", s.attempts); put("nextAt", s.nextAt) })
        })
    }

    companion object {
        fun fromJson(o: JsonObject?): QueueItem? = try {
            o!!
            QueueItem(
                report = FeedbackReport.fromJsonObject(o.getValue("report").jsonObject),
                primary = o.getValue("primary").jsonPrimitive.content,
                sinks = o.getValue("sinks").jsonObject.mapValues { (_, v) ->
                    val so = v.jsonObject
                    SinkState(so.getValue("attempts").jsonPrimitive.content.toInt(), so.getValue("nextAt").jsonPrimitive.long)
                }.toMutableMap(),
                primarySent = o["primarySent"]?.jsonPrimitive?.content == "true",
            )
        } catch (_: Exception) {
            null
        }
    }
}

/** Spec §6.1: dismissed update prompts kept per install. */
public const val MAX_DISMISSED_UPDATES: Int = 20
