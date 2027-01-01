package com.iautilabs.platform

/** Update outcomes by severity (spec §6). [wire] is the JSON spelling. */
public enum class Outcome(public val wire: String) {
    NONE("none"),
    NOTICE("notice"),
    RECOMMENDED("recommended"),
    REQUIRED("required"),
    BLOCK("block");

    public val severity: Int get() = ordinal

    public companion object {
        public fun fromWire(value: String): Outcome? = entries.firstOrNull { it.wire == value }
    }
}

/** A fact value: string, number, boolean or JSON null (spec §2). */
public sealed class FactValue {
    public data class Str(val value: String) : FactValue()
    public data class Num(val value: Double) : FactValue()
    public data class Bool(val value: Boolean) : FactValue()
    public data object Null : FactValue()

    public companion object {
        public fun of(value: String): FactValue = Str(value)
        public fun of(value: Number): FactValue = Num(value.toDouble())
        public fun of(value: Boolean): FactValue = Bool(value)
    }
}

/** Extra values plugins or the app supply, collected before evaluation. */
public typealias Facts = Map<String, FactValue>

/** Build [Facts] from plain Kotlin values (String, Number, Boolean, null). */
public fun factsOf(vararg pairs: Pair<String, Any?>): Facts = pairs.associate { (key, value) ->
    key to when (value) {
        null -> FactValue.Null
        is FactValue -> value
        is String -> FactValue.Str(value)
        is Number -> FactValue.Num(value.toDouble())
        is Boolean -> FactValue.Bool(value)
        else -> FactValue.Str(value.toString())
    }
}

/** `{ eq, ne, lt, lte, gt, gte, in }` over versions; every present key must hold. */
public data class VersionRange(
    val eq: String? = null,
    val ne: String? = null,
    val lt: String? = null,
    val lte: String? = null,
    val gt: String? = null,
    val gte: String? = null,
    val `in`: List<String>? = null,
)

/** The same keys as [VersionRange], over numbers. */
public data class NumberRange(
    val eq: Double? = null,
    val ne: Double? = null,
    val lt: Double? = null,
    val lte: Double? = null,
    val gt: Double? = null,
    val gte: Double? = null,
    val `in`: List<Double>? = null,
)

/**
 * `{ fact, eq | ne | in | lt | lte | gt | gte | exists }`. A Kotlin `null` means the key is absent;
 * [FactValue.Null] means the manifest said `null`.
 */
public data class FactCondition(
    val fact: String,
    val eq: FactValue? = null,
    val ne: FactValue? = null,
    val `in`: List<FactValue>? = null,
    val lt: Double? = null,
    val lte: Double? = null,
    val gt: Double? = null,
    val gte: Double? = null,
    val exists: Boolean? = null,
)

/** `from ≤ now < until`, epoch milliseconds, either side optional. */
public data class TimeWindow(val from: Long? = null, val until: Long? = null)

/** A `when` block (spec §3). Every present key must match. */
public data class Condition(
    val platform: List<String>? = null,
    val version: VersionRange? = null,
    val os: VersionRange? = null,
    val build: NumberRange? = null,
    val installSource: List<String>? = null,
    val region: List<String>? = null,
    val rollout: Double? = null,
    val installAllowlist: List<String>? = null,
    val window: TimeWindow? = null,
    val facts: List<FactCondition>? = null,
)

/** One locale's strings. */
public data class Text(val title: String? = null, val body: String? = null, val action: String? = null)

/** `{ "<locale>": Text }` in manifest order (spec §10). */
public typealias LocalizedText = Map<String, Text>

/** How an app shows a message's body (spec §10): [PLAIN] as it is, [MARKDOWN] rendered. */
public enum class TextFormat(public val wire: String) {
    PLAIN("plain"), MARKDOWN("markdown");

    public companion object {
        /** Anything but `markdown` reads as [PLAIN]. */
        public fun fromWire(value: String?): TextFormat = if (value == "markdown") MARKDOWN else PLAIN
    }
}

public data class PlatformEntry(
    val minimum: String? = null,
    val latest: String? = null,
    val minOs: String? = null,
    val storeUrl: String? = null,
    val skip: List<String> = emptyList(),
    val exempt: List<String> = emptyList(),
    val message: LocalizedText? = null,
    val format: TextFormat = TextFormat.PLAIN,
    /** An https URL shown above the update prompt's title (spec §6.0). */
    val image: String? = null,
)

public data class Rule(
    val id: String,
    val `when`: Condition? = null,
    val outcome: Outcome,
    val target: String? = null,
    val message: LocalizedText? = null,
    val format: TextFormat = TextFormat.PLAIN,
    /** An https URL shown above the update prompt's title (spec §6.0); wins over the platform's. */
    val image: String? = null,
    val url: String? = null,
)

public enum class NoticeStyle(public val wire: String) { BANNER("banner"), SHEET("sheet") }

public data class Notice(
    val id: String,
    val `when`: Condition? = null,
    val style: NoticeStyle = NoticeStyle.BANNER,
    val dismissible: Boolean = true,
    val url: String? = null,
    val text: LocalizedText,
    val format: TextFormat = TextFormat.PLAIN,
)

/** `ask`: a prompt the app asks about first; `form`: open the form straight away; `off` (spec §9.1). */
public enum class FeedbackTriggerAction(public val wire: String) {
    ASK("ask"), FORM("form"), OFF("off");

    public companion object {
        public fun fromWire(value: String?): FeedbackTriggerAction? = entries.firstOrNull { it.wire == value }
    }
}

/** `attach`: capture the screen when the trigger fires and pre-attach it; `offer`; `off`. */
public enum class FeedbackScreenshotMode(public val wire: String) {
    ATTACH("attach"), OFFER("offer"), OFF("off");

    public companion object {
        public fun fromWire(value: String?): FeedbackScreenshotMode? = entries.firstOrNull { it.wire == value }
    }
}

/**
 * One entry of `feedback.triggers` as written. An entry with an unknown `action` is not kept (the
 * trigger follows its legacy boolean); unknown `screenshot` and `kind` values read as unset.
 */
public data class FeedbackTriggerSettings(
    val action: FeedbackTriggerAction? = null,
    val screenshot: FeedbackScreenshotMode? = null,
    val kind: String? = null,
    val userCanDisable: Boolean? = null,
)

public data class FeedbackSettings(
    val enabled: Boolean? = null,
    val `when`: Condition? = null,
    /** Legacy: `true` is `triggers[SHAKE] = FeedbackTriggerSettings(ASK)`. */
    val shake: Boolean? = null,
    val screenshot: Boolean? = null,
    val email: String? = null,
    val kinds: List<String>? = null,
    val maxLength: Int? = null,
    /** Legacy: `true` is `triggers[ERROR] = FeedbackTriggerSettings(ASK)` (`feedback.reportError`). */
    val onError: Boolean? = null,
    /** Per trigger; wins over [shake] and [onError] (spec §9.1). */
    val triggers: Map<FeedbackTrigger, FeedbackTriggerSettings>? = null,
)

public data class ReviewMoment(
    val id: String,
    val `when`: Condition? = null,
    val minSessions: Int? = null,
    val minDaysSinceInstall: Double? = null,
    val oncePerVersion: Boolean? = null,
)

public data class ReviewSettings(
    val enabled: Boolean? = null,
    val cooldownDays: Double? = null,
    val maxPerYear: Int? = null,
    val moments: List<ReviewMoment> = emptyList(),
)

/** Manifest v1 (spec §1). Build one with [Manifest.parse]. */
public data class Manifest(
    val schemaVersion: Int = 1,
    val app: String? = null,
    val manifestVersion: Long? = null,
    val publishedAt: String? = null,
    val platforms: Map<String, PlatformEntry> = emptyMap(),
    val rules: List<Rule> = emptyList(),
    val notices: List<Notice> = emptyList(),
    val feedback: FeedbackSettings? = null,
    val review: ReviewSettings? = null,
) {
    public companion object {
        /**
         * Lenient read (spec §1): `null` when [json] is not JSON or not a v1 manifest; otherwise a
         * manifest with unknown keys ignored and malformed rules, notices and moments dropped.
         */
        public fun parse(json: String): Manifest? = ManifestParser.parse(json)
    }
}
