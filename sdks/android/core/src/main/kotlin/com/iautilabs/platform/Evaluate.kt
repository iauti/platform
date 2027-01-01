package com.iautilabs.platform

/** What the device is (spec §2). [now] is epoch milliseconds. */
public data class EvalContext(
    val platform: String,
    val version: String,
    val build: Long? = null,
    val osVersion: String? = null,
    val region: String? = null,
    val locale: String? = null,
    val installSource: String? = null,
    val installId: String? = null,
    val installHash: String? = null,
    val now: Long,
)

private fun versionRange(value: String?, range: VersionRange): Boolean {
    if (value == null) return false
    fun cmp(other: String) = compareVersions(value, other)
    if (range.eq != null && cmp(range.eq) != 0) return false
    if (range.ne != null && cmp(range.ne) == 0) return false
    if (range.lt != null && cmp(range.lt) >= 0) return false
    if (range.lte != null && cmp(range.lte) > 0) return false
    if (range.gt != null && cmp(range.gt) <= 0) return false
    if (range.gte != null && cmp(range.gte) < 0) return false
    if (range.`in` != null && range.`in`.none { cmp(it) == 0 }) return false
    return true
}

private fun numberRange(value: Double?, range: NumberRange): Boolean {
    if (value == null) return false
    if (range.eq != null && value != range.eq) return false
    if (range.ne != null && value == range.ne) return false
    if (range.lt != null && !(value < range.lt)) return false
    if (range.lte != null && !(value <= range.lte)) return false
    if (range.gt != null && !(value > range.gt)) return false
    if (range.gte != null && !(value >= range.gte)) return false
    if (range.`in` != null && value !in range.`in`) return false
    return true
}

private fun factHolds(facts: Facts, c: FactCondition): Boolean {
    val value = facts[c.fact]
    val present = value != null
    if (c.exists != null && c.exists != present) return false
    if (value == null) {
        // A missing fact matches only `exists: false` and `ne`.
        val keys = listOfNotNull(
            c.eq?.let { "eq" }, c.ne?.let { "ne" }, c.`in`?.let { "in" },
            c.lt?.let { "lt" }, c.lte?.let { "lte" }, c.gt?.let { "gt" }, c.gte?.let { "gte" },
            c.exists?.let { "exists" },
        )
        return keys.isNotEmpty() && keys.all { it == "ne" || (it == "exists" && c.exists == false) }
    }
    if (c.eq != null && value != c.eq) return false
    if (c.ne != null && value == c.ne) return false
    if (c.`in` != null && value !in c.`in`) return false
    val number = (value as? FactValue.Num)?.value
    fun numeric(bound: Double?, test: (Double, Double) -> Boolean) = bound == null || (number != null && test(number, bound))
    return numeric(c.lt) { a, b -> a < b } &&
        numeric(c.lte) { a, b -> a <= b } &&
        numeric(c.gt) { a, b -> a > b } &&
        numeric(c.gte) { a, b -> a >= b }
}

/** Spec §3. [key] is the id the rollout bucket is keyed by. */
public fun matches(`when`: Condition?, ctx: EvalContext, facts: Facts, key: String): Boolean {
    val w = `when` ?: return true
    if (w.platform != null && ctx.platform !in w.platform) return false
    if (w.version != null && !versionRange(ctx.version, w.version)) return false
    if (w.os != null && !versionRange(ctx.osVersion, w.os)) return false
    if (w.build != null && !numberRange(ctx.build?.toDouble(), w.build)) return false
    if (w.installSource != null && (ctx.installSource == null || ctx.installSource !in w.installSource)) return false
    if (w.region != null) {
        val region = ctx.region?.uppercase() ?: return false
        if (w.region.none { it.uppercase() == region }) return false
    }
    if (w.rollout != null && !inRollout(key, ctx.installId, w.rollout)) return false
    if (w.installAllowlist != null) {
        val hash = ctx.installHash?.lowercase() ?: return false
        if (w.installAllowlist.none { it.lowercase() == hash }) return false
    }
    if (w.window != null) {
        if (w.window.from != null && ctx.now < w.window.from) return false
        if (w.window.until != null && ctx.now >= w.window.until) return false
    }
    if (w.facts != null && !w.facts.all { factHolds(facts, it) }) return false
    return true
}

/** Why an update outcome is what it is. [wire] is the spelling shared with the other SDKs. */
public enum class UpdateReason(public val wire: String) {
    EXEMPT("exempt"),
    RULE("rule"),
    BELOW_MINIMUM("below_minimum"),
    BELOW_LATEST("below_latest"),
    UP_TO_DATE("up_to_date"),
    OS_UNSUPPORTED("os_unsupported"),
    STORE_NOT_READY("store_not_ready"),
    NO_PLATFORM("no_platform"),
    NO_MANIFEST("no_manifest"),

    /** Runtime only, never from [evaluateUpdate]: the user dismissed this recommended update. */
    DISMISSED("dismissed"),
}

public data class UpdateResult(
    val outcome: Outcome,
    val reason: UpdateReason,
    val ruleId: String? = null,
    val target: String? = null,
    val storeUrl: String? = null,
    val url: String? = null,
    val message: LocalizedText? = null,
    /** How to show [message]; set whenever [message] is (spec §10). */
    val format: TextFormat? = null,
    /** An https URL for the update screen's image (spec §6.0). */
    val image: String? = null,
) {
    public companion object {
        public val NO_MANIFEST: UpdateResult = UpdateResult(Outcome.NONE, UpdateReason.NO_MANIFEST)
    }
}

/** Spec §6. [storeVersion] is the version the store serves now, when a [StoreVersionSource] knew it. */
public fun evaluateUpdate(
    manifest: Manifest?,
    ctx: EvalContext,
    facts: Facts = emptyMap(),
    storeVersion: String? = null,
): UpdateResult {
    if (manifest == null) return UpdateResult.NO_MANIFEST
    val p = manifest.platforms[ctx.platform]
    fun cmp(other: String) = compareVersions(ctx.version, other)
    val storeUrl = p?.storeUrl

    if (p != null && p.exempt.any { cmp(it) == 0 }) return UpdateResult(Outcome.NONE, UpdateReason.EXEMPT, storeUrl = storeUrl)

    var result: UpdateResult
    val rule = manifest.rules.firstOrNull { matches(it.`when`, ctx, facts, it.id) }
    if (rule != null) {
        result = UpdateResult(
            outcome = rule.outcome,
            reason = UpdateReason.RULE,
            ruleId = rule.id,
            target = rule.target ?: p?.latest,
            storeUrl = storeUrl,
            url = rule.url,
            message = rule.message ?: p?.message,
            format = when {
                rule.message != null -> rule.format
                p?.message != null -> p.format
                else -> null
            },
            image = imageOf(rule.image) ?: imageOf(p?.image),
        )
    } else {
        if (p == null) return UpdateResult(Outcome.NONE, UpdateReason.NO_PLATFORM)
        val (outcome, reason) = when {
            p.minimum != null && cmp(p.minimum) < 0 -> Outcome.REQUIRED to UpdateReason.BELOW_MINIMUM
            p.latest != null && cmp(p.latest) < 0 && p.skip.none { cmp(it) == 0 } ->
                Outcome.RECOMMENDED to UpdateReason.BELOW_LATEST
            else -> Outcome.NONE to UpdateReason.UP_TO_DATE
        }
        result = UpdateResult(
            outcome = outcome,
            reason = reason,
            target = p.latest ?: p.minimum,
            storeUrl = storeUrl,
            message = if (outcome != Outcome.NONE) p.message else null,
            format = if (outcome != Outcome.NONE && p.message != null) p.format else null,
            image = if (outcome != Outcome.NONE) imageOf(p.image) else null,
        )
    }

    // Floor: the minimum version is a hard line no rule can soften.
    if (result.reason == UpdateReason.RULE && p?.minimum != null && cmp(p.minimum) < 0 &&
        result.outcome.severity < Outcome.REQUIRED.severity
    ) {
        result = result.copy(
            outcome = Outcome.REQUIRED,
            reason = UpdateReason.BELOW_MINIMUM,
            ruleId = null,
            target = result.target ?: p.latest ?: p.minimum,
        )
    }

    if (result.outcome == Outcome.REQUIRED || result.outcome == Outcome.RECOMMENDED) {
        fun none(reason: UpdateReason) = UpdateResult(Outcome.NONE, reason, storeUrl = storeUrl)
        val target = result.target
        if (target != null && cmp(target) >= 0) return none(UpdateReason.UP_TO_DATE)
        if (p?.minOs != null && ctx.osVersion != null && compareVersions(ctx.osVersion, p.minOs) < 0) {
            return none(UpdateReason.OS_UNSUPPORTED)
        }
        if (target != null && storeVersion != null && compareVersions(storeVersion, target) < 0) {
            return none(UpdateReason.STORE_NOT_READY)
        }
    }
    return result
}

private val HTTPS_IMAGE = Regex("(?U)^https://\\S+$", RegexOption.IGNORE_CASE)

/** Spec §6: only an `https://` URL counts as an image; anything else is left out. */
internal fun imageOf(value: String?): String? = value?.takeIf { HTTPS_IMAGE.matches(it) }

/** Spec §7. */
public fun evaluateNotices(
    manifest: Manifest?,
    ctx: EvalContext,
    facts: Facts = emptyMap(),
    dismissed: Collection<String> = emptyList(),
): List<Notice> = manifest?.notices.orEmpty().filter { it.id !in dismissed && matches(it.`when`, ctx, facts, it.id) }

/** One review prompt the SDK showed. [at] is epoch milliseconds. */
public data class ReviewPrompt(val at: Long, val version: String)

public data class ReviewHistory(
    val sessions: Int,
    /** Epoch milliseconds of the first launch the SDK saw. */
    val firstSeenAt: Long,
    val prompts: List<ReviewPrompt> = emptyList(),
)

public enum class ReviewReason(public val wire: String) {
    DISABLED("disabled"),
    UNKNOWN_MOMENT("unknown_moment"),
    CONDITION("condition"),
    MIN_SESSIONS("min_sessions"),
    MIN_DAYS("min_days"),
    ONCE_PER_VERSION("once_per_version"),
    COOLDOWN("cooldown"),
    YEARLY_CAP("yearly_cap"),
    OK("ok"),

    /** Runtime only: the current update outcome is required or block. */
    UPDATE_PENDING("update_pending"),

    /** Runtime only: no [ReviewPresenter] is installed. */
    NO_PRESENTER("no_presenter"),

    /** Runtime only: the presenter threw. */
    PRESENTER_FAILED("presenter_failed"),
}

public data class ReviewDecision(val show: Boolean, val reason: ReviewReason)

private const val DAY = 86_400_000.0

/** Spec §8. */
public fun evaluateReview(
    manifest: Manifest?,
    ctx: EvalContext,
    facts: Facts,
    momentId: String,
    history: ReviewHistory,
): ReviewDecision {
    fun no(reason: ReviewReason) = ReviewDecision(false, reason)
    val review = manifest?.review
    if (review == null || review.enabled == false) return no(ReviewReason.DISABLED)
    val moment = review.moments.firstOrNull { it.id == momentId } ?: return no(ReviewReason.UNKNOWN_MOMENT)
    if (!matches(moment.`when`, ctx, facts, moment.id)) return no(ReviewReason.CONDITION)
    if (history.sessions < (moment.minSessions ?: 0)) return no(ReviewReason.MIN_SESSIONS)
    if ((ctx.now - history.firstSeenAt) / DAY < (moment.minDaysSinceInstall ?: 0.0)) return no(ReviewReason.MIN_DAYS)
    if ((moment.oncePerVersion ?: true) && history.prompts.any { compareVersions(it.version, ctx.version) == 0 }) {
        return no(ReviewReason.ONCE_PER_VERSION)
    }
    val last = history.prompts.maxOfOrNull { it.at }
    if (last != null && (ctx.now - last) / DAY < (review.cooldownDays ?: 120.0)) return no(ReviewReason.COOLDOWN)
    if (history.prompts.count { ctx.now - it.at < 365 * DAY } >= (review.maxPerYear ?: 3)) return no(ReviewReason.YEARLY_CAP)
    return ReviewDecision(true, ReviewReason.OK)
}

/** How one trigger behaves, resolved from the manifest (spec §9.1). */
public data class FeedbackTriggerConfig(
    val action: FeedbackTriggerAction = FeedbackTriggerAction.OFF,
    val screenshot: FeedbackScreenshotMode = FeedbackScreenshotMode.OFFER,
    val kind: String? = null,
    val userCanDisable: Boolean = false,
)

public data class FeedbackConfig(
    val enabled: Boolean,
    /** The shake trigger's action is not `off`. */
    val shake: Boolean,
    val screenshot: Boolean,
    /** `optional`, `required` or `hidden`. */
    val email: String,
    val kinds: List<String>,
    val maxLength: Int,
    /** The error trigger's action is not `off`. */
    val onError: Boolean = false,
    /** Every trigger, resolved (spec §9.1). Defaults to `ask` for [shake] / [onError]. */
    val triggers: Map<FeedbackTrigger, FeedbackTriggerConfig> = legacyTriggers(shake, onError, screenshot),
) {
    /** One trigger's config. */
    public fun trigger(trigger: FeedbackTrigger): FeedbackTriggerConfig =
        triggers[trigger] ?: FeedbackTriggerConfig(screenshot = if (screenshot) FeedbackScreenshotMode.OFFER else FeedbackScreenshotMode.OFF)

    public companion object {
        public val DEFAULT_KINDS: List<String> = listOf("bug", "idea", "question", "praise")

        internal fun legacyTriggers(shake: Boolean, onError: Boolean, screenshot: Boolean): Map<FeedbackTrigger, FeedbackTriggerConfig> {
            val mode = if (screenshot) FeedbackScreenshotMode.OFFER else FeedbackScreenshotMode.OFF
            fun t(on: Boolean) = FeedbackTriggerConfig(if (on) FeedbackTriggerAction.ASK else FeedbackTriggerAction.OFF, mode)
            return mapOf(FeedbackTrigger.SHAKE to t(shake), FeedbackTrigger.ERROR to t(onError), FeedbackTrigger.SCREENSHOT to t(false))
        }
    }
}

/**
 * Spec §9.1: a listed trigger is `ask` unless it says otherwise; an unlisted one follows its legacy
 * boolean. Screenshots off in the manifest turn every mode off.
 */
internal fun resolveFeedbackTrigger(t: FeedbackTriggerSettings?, legacy: Boolean?, screenshots: Boolean): FeedbackTriggerConfig {
    val off = FeedbackScreenshotMode.OFF
    if (t == null) {
        return FeedbackTriggerConfig(
            if (legacy == true) FeedbackTriggerAction.ASK else FeedbackTriggerAction.OFF,
            if (screenshots) FeedbackScreenshotMode.OFFER else off,
        )
    }
    return FeedbackTriggerConfig(
        action = t.action ?: FeedbackTriggerAction.ASK,
        screenshot = if (screenshots) t.screenshot ?: FeedbackScreenshotMode.OFFER else off,
        kind = t.kind,
        userCanDisable = t.userCanDisable == true,
    )
}

/** Spec §9. */
public fun resolveFeedbackConfig(manifest: Manifest?, ctx: EvalContext, facts: Facts = emptyMap()): FeedbackConfig {
    val f = manifest?.feedback ?: FeedbackSettings()
    val screenshot = f.screenshot ?: true
    val listed = f.triggers.orEmpty()
    val triggers = mapOf(
        FeedbackTrigger.SHAKE to resolveFeedbackTrigger(listed[FeedbackTrigger.SHAKE], f.shake, screenshot),
        FeedbackTrigger.ERROR to resolveFeedbackTrigger(listed[FeedbackTrigger.ERROR], f.onError, screenshot),
        FeedbackTrigger.SCREENSHOT to resolveFeedbackTrigger(listed[FeedbackTrigger.SCREENSHOT], null, screenshot),
    )
    return FeedbackConfig(
        enabled = (f.enabled ?: true) && matches(f.`when`, ctx, facts, "feedback"),
        shake = triggers.getValue(FeedbackTrigger.SHAKE).action != FeedbackTriggerAction.OFF,
        screenshot = screenshot,
        email = f.email ?: "optional",
        kinds = f.kinds?.takeIf { it.isNotEmpty() } ?: FeedbackConfig.DEFAULT_KINDS,
        maxLength = f.maxLength ?: 4000,
        onError = triggers.getValue(FeedbackTrigger.ERROR).action != FeedbackTriggerAction.OFF,
        triggers = triggers,
    )
}

/**
 * Spec §6.1: what identifies an update prompt. Same rule, target and text give the same key, so a
 * dismissal sticks; new text for the same target gives a new key. `null` for [Outcome.NONE].
 */
public fun updatePromptKey(result: UpdateResult): String? {
    if (result.outcome == Outcome.NONE) return null
    val content = StringBuilder((result.format ?: TextFormat.PLAIN).wire).append('\n')
    val message = result.message ?: emptyMap()
    for (locale in message.keys.sorted()) {
        val t = message.getValue(locale)
        content.append(locale).append('\u001F').append(t.title ?: "").append('\u001F')
            .append(t.body ?: "").append('\u001F').append(t.action ?: "").append('\u001E')
    }
    val hex8 = fnv1a32(content.toString()).toString(16).padStart(8, '0')
    return "${result.outcome.wire}:${result.ruleId ?: ""}:${result.target ?: ""}:$hex8"
}

/** Spec §10: exact locale, then its language, then `en`, then the first entry. */
public fun pickText(text: LocalizedText?, locale: String?): Text? {
    if (text.isNullOrEmpty()) return null
    val keys = text.keys.toList()
    fun find(wanted: String) = keys.firstOrNull { it.equals(wanted, ignoreCase = true) }
    val language = locale?.split('-', '_')?.firstOrNull()
    val key = locale?.let { find(it) } ?: language?.let { find(it) } ?: find("en") ?: keys.first()
    return text[key]
}
