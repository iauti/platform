"""Writes spec/conformance/*.json. Expected values are written by hand from the spec; hashes are
computed here with Python's own hashlib so the TypeScript implementation is checked independently."""
import hashlib, json, pathlib

OUT = pathlib.Path(__file__).resolve().parent.parent / "spec" / "conformance"
sha = lambda s: hashlib.sha256(s.encode()).hexdigest()
NOW = "2026-12-22T10:00:00Z"

def dump(name, data):
    (OUT / name).write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")

dump("versions.json", {"cases": [
    {"a": "1.2.0", "b": "1.2.0", "cmp": 0},
    {"a": "1.2", "b": "1.2.0", "cmp": 0},
    {"a": "v1.2.0", "b": "1.2.0", "cmp": 0},
    {"a": "1.2.0", "b": "1.10.0", "cmp": -1},
    {"a": "2.0.0", "b": "1.99.99", "cmp": 1},
    {"a": "1.2.0-beta.1", "b": "1.2.0", "cmp": -1},
    {"a": "1.2.0", "b": "1.2.0-rc.1", "cmp": 1},
    {"a": "1.2.0-alpha", "b": "1.2.0-beta", "cmp": -1},
    {"a": "1.2.0-beta", "b": "1.2.0-beta", "cmp": 0},
    {"a": "1.2.x", "b": "1.2.0", "cmp": 0},
    {"a": "10", "b": "9.9.9", "cmp": 1},
    {"a": "1.0.0.1", "b": "1.0.0", "cmp": 1},
]})

IOS = {"minimum": "1.2.0", "latest": "1.5.0", "minOs": "16.0",
       "storeUrl": "https://apps.apple.com/app/id1", "skip": ["1.4.1"], "exempt": ["0.0.1"],
       "message": {"en": {"title": "Update available"}}}
BASE = {"schemaVersion": 1, "manifestVersion": 3,
        "platforms": {"ios": IOS, "android": {"minimum": "2.0", "latest": "2.1"}}}
RULES = {"schemaVersion": 1, "manifestVersion": 9,
  "platforms": {"ios": IOS, "android": {"minimum": "2.0", "latest": "2.1"}},
  "rules": [
    {"id": "kill-1.3.0", "when": {"platform": "ios", "version": {"eq": "1.3.0"}}, "outcome": "block",
     "message": {"en": {"title": "This version is broken"}}},
    {"id": "pro-required", "when": {"facts": [{"fact": "plan", "eq": "pro"}], "version": {"lt": "1.5.0"}},
     "outcome": "required"},
    {"id": "allow", "when": {"installAllowlist": [sha("install-1")]}, "outcome": "notice"},
    {"id": "de-notice", "when": {"region": ["de"]}, "outcome": "notice", "message": {"en": {"title": "Hallo"}}},
    {"id": "window", "when": {"installSource": ["testflight"],
     "window": {"from": "2026-12-01T00:00:00Z", "until": "2027-01-01T00:00:00Z"}}, "outcome": "recommended"},
    {"id": "nudge-half", "when": {"version": {"lt": "1.5.0"}, "rollout": 50}, "outcome": "recommended", "target": "1.5.0"},
    {"id": "quiet-1.4", "when": {"platform": ["ios"], "version": {"gte": "1.4.0", "lt": "1.5.0"}}, "outcome": "none"},
  ]}

def ctx(version, **kw):
    c = {"platform": "ios", "version": version, "now": NOW}
    c.update(kw)
    if "installId" in c and c.get("installHash") is True:
        c["installHash"] = sha(c["installId"])
    return c

def case(name, manifest, context, expect, facts=None, storeVersion="__absent"):
    c = {"name": name, "manifest": manifest, "context": context, "expect": expect}
    if facts is not None: c["facts"] = facts
    if storeVersion != "__absent": c["storeVersion"] = storeVersion
    return c

def small(rule, ios=None):
    return {"schemaVersion": 1, "platforms": {"ios": ios or {"latest": "1.0.0"}}, "rules": [rule]}

update = [
    case("up to date", BASE, ctx("1.5.0"), {"outcome": "none", "reason": "up_to_date"}),
    case("newer than latest", BASE, ctx("1.6.0"), {"outcome": "none", "reason": "up_to_date"}),
    case("below latest", BASE, ctx("1.4.0"), {"outcome": "recommended", "reason": "below_latest", "target": "1.5.0", "storeUrl": "https://apps.apple.com/app/id1"}),
    case("skipped version gets no nudge", BASE, ctx("1.4.1"), {"outcome": "none", "reason": "up_to_date"}),
    case("below minimum", BASE, ctx("1.1.9"), {"outcome": "required", "reason": "below_minimum", "target": "1.5.0"}),
    case("exempt", BASE, ctx("0.0.1"), {"outcome": "none", "reason": "exempt"}),
    case("no platform entry", BASE, {"platform": "web", "version": "1.0.0", "now": NOW}, {"outcome": "none", "reason": "no_platform"}),
    case("no manifest", None, ctx("1.0.0"), {"outcome": "none", "reason": "no_manifest"}),
    case("os too old for the update", BASE, ctx("1.4.0", osVersion="15.7"), {"outcome": "none", "reason": "os_unsupported"}),
    case("os exactly the minimum", BASE, ctx("1.4.0", osVersion="16"), {"outcome": "recommended", "reason": "below_latest"}),
    case("store still serves the old version", BASE, ctx("1.4.0"), {"outcome": "none", "reason": "store_not_ready"}, storeVersion="1.4.5"),
    case("store serves the target", BASE, ctx("1.4.0"), {"outcome": "recommended", "reason": "below_latest"}, storeVersion="1.5.0"),
    case("store lookup failed", BASE, ctx("1.4.0"), {"outcome": "recommended", "reason": "below_latest"}, storeVersion=None),
    case("1.2 equals 1.2.0", BASE, ctx("1.2"), {"outcome": "recommended", "reason": "below_latest"}),
    case("pre-release below its release", BASE, ctx("1.5.0-beta.1"), {"outcome": "recommended", "reason": "below_latest"}),
    case("android baseline", BASE, {"platform": "android", "version": "2.0.5", "now": NOW}, {"outcome": "recommended", "reason": "below_latest", "target": "2.1"}),

    case("kill switch", RULES, ctx("1.3.0"), {"outcome": "block", "reason": "rule", "ruleId": "kill-1.3.0", "target": "1.5.0"}),
    case("block is never softened by the OS check", RULES, ctx("1.3.0", osVersion="15.0"), {"outcome": "block", "reason": "rule", "ruleId": "kill-1.3.0"}),
    case("block is never softened by the store check", RULES, ctx("1.3.0"), {"outcome": "block", "reason": "rule"}, storeVersion="1.0.0"),
    case("fact targets pro users", RULES, ctx("1.4.0"), {"outcome": "required", "reason": "rule", "ruleId": "pro-required", "target": "1.5.0"}, facts={"plan": "pro"}),
    case("allowlisted install", RULES, ctx("1.4.0", installId="install-1", installHash=True), {"outcome": "notice", "reason": "rule", "ruleId": "allow"}),
    case("region compared case-insensitively", RULES, ctx("1.4.0", region="DE"), {"outcome": "notice", "reason": "rule", "ruleId": "de-notice"}),
    case("floor: below minimum beats a weaker rule", RULES, ctx("1.1.0", region="DE"), {"outcome": "required", "reason": "below_minimum", "ruleId": None, "target": "1.5.0"}),
    case("testflight inside the window", RULES, ctx("1.4.0", installSource="testflight"), {"outcome": "recommended", "reason": "rule", "ruleId": "window", "target": "1.5.0"}),
    case("window end is exclusive", RULES, ctx("1.4.0", installSource="testflight", now="2027-01-01T00:00:00Z"), {"outcome": "none", "reason": "rule", "ruleId": "quiet-1.4"}),
    case("rule target already reached", RULES, ctx("1.5.0", installSource="testflight"), {"outcome": "none", "reason": "up_to_date"}),
    case("in the 50% rollout (bucket 371)", RULES, ctx("1.4.0", installId="install-3"), {"outcome": "recommended", "reason": "rule", "ruleId": "nudge-half"}),
    case("outside the 50% rollout (bucket 8466)", RULES, ctx("1.4.0", installId="install-4", installHash=True), {"outcome": "none", "reason": "rule", "ruleId": "quiet-1.4"}),
    case("no install id is outside a partial rollout", RULES, ctx("1.4.0"), {"outcome": "none", "reason": "rule", "ruleId": "quiet-1.4"}),
    case("platform condition as a list", RULES, {"platform": "android", "version": "2.0.5", "now": NOW}, {"outcome": "recommended", "reason": "below_latest", "target": "2.1"}),
    case("rollout 100 matches without an install id", small({"id": "all", "when": {"rollout": 100}, "outcome": "notice"}), ctx("1.0.0"), {"outcome": "notice", "reason": "rule", "ruleId": "all"}),
    case("rollout 0 never matches", small({"id": "nobody", "when": {"rollout": 0}, "outcome": "notice"}), ctx("1.0.0", installId="install-3"), {"outcome": "none", "reason": "up_to_date"}),
    case("missing fact matches ne", small({"id": "not-pro", "when": {"facts": [{"fact": "plan", "ne": "pro"}]}, "outcome": "notice"}), ctx("1.0.0"), {"outcome": "notice", "reason": "rule", "ruleId": "not-pro"}),
    case("missing fact fails eq", small({"id": "pro", "when": {"facts": [{"fact": "plan", "eq": "pro"}]}, "outcome": "notice"}), ctx("1.0.0"), {"outcome": "none", "reason": "up_to_date"}),
    case("missing fact fails exists", small({"id": "has-plan", "when": {"facts": [{"fact": "plan", "exists": True}]}, "outcome": "notice"}), ctx("1.0.0"), {"outcome": "none", "reason": "up_to_date"}),
    case("missing fact matches exists false", small({"id": "no-plan", "when": {"facts": [{"fact": "plan", "exists": False}]}, "outcome": "notice"}), ctx("1.0.0"), {"outcome": "notice", "reason": "rule", "ruleId": "no-plan"}),
    case("numeric fact range", small({"id": "heavy", "when": {"facts": [{"fact": "documents", "gte": 100}]}, "outcome": "notice"}), ctx("1.0.0"), {"outcome": "notice", "reason": "rule"}, facts={"documents": 120}),
    case("fact in list", small({"id": "tier", "when": {"facts": [{"fact": "tier", "in": ["gold", "silver"]}]}, "outcome": "notice"}), ctx("1.0.0"), {"outcome": "notice", "reason": "rule"}, facts={"tier": "silver"}),
    case("build range", small({"id": "old-builds", "when": {"build": {"lt": 40}}, "outcome": "required", "target": "1.0.0"}, {"latest": "1.0.0"}), ctx("0.9.0", build=39), {"outcome": "required", "reason": "rule", "ruleId": "old-builds"}),
    case("build range without a build", small({"id": "old-builds", "when": {"build": {"lt": 40}}, "outcome": "required"}, {"latest": "1.0.0"}), ctx("1.0.0"), {"outcome": "none", "reason": "up_to_date"}),
    case("os range", small({"id": "ios15", "when": {"os": {"lt": "16"}}, "outcome": "notice"}), ctx("1.0.0", osVersion="15.8"), {"outcome": "notice", "reason": "rule", "ruleId": "ios15"}),
    case("os range without an os version", small({"id": "ios15", "when": {"os": {"lt": "16"}}, "outcome": "notice"}), ctx("1.0.0"), {"outcome": "none", "reason": "up_to_date"}),
    case("version in list", small({"id": "bad", "when": {"version": {"in": ["0.9.1", "0.9.3"]}}, "outcome": "block"}), ctx("0.9.3"), {"outcome": "block", "reason": "rule", "ruleId": "bad"}),
    case("rule without when matches everyone", small({"id": "everyone", "outcome": "notice"}), ctx("1.0.0"), {"outcome": "notice", "reason": "rule"}),
    case("rule with no platform entry", {"schemaVersion": 1, "rules": [{"id": "x", "outcome": "notice"}]}, ctx("1.0.0"), {"outcome": "notice", "reason": "rule", "ruleId": "x"}),
]
dump("update.json", {"note": "Keys in `expect` must equal the result; a null value means the key is absent.", "cases": update})

N = {"schemaVersion": 1, "notices": [
    {"id": "maintenance", "when": {"window": {"until": "2026-12-24T00:00:00Z"}}, "text": {"en": {"title": "Paused"}}},
    {"id": "de-only", "when": {"region": ["DE", "AT"]}, "text": {"de": {"title": "Hallo"}, "en": {"title": "Hi"}}},
    {"id": "half", "when": {"rollout": 50}, "text": {"en": {"title": "Half"}}},
    {"id": "always", "text": {"en": {"title": "Always"}}},
]}
dump("notices.json", {"cases": [
    {"name": "window, rollout, region", "manifest": N, "context": ctx("1.0.0", region="AT", installId="install-3"), "dismissed": [], "expect": ["maintenance", "de-only", "always"]},
    {"name": "dismissed and expired", "manifest": N, "context": ctx("1.0.0", now="2026-12-25T00:00:00Z", installId="install-2"), "dismissed": ["always"], "expect": ["half"]},
    {"name": "no manifest", "manifest": None, "context": ctx("1.0.0"), "dismissed": [], "expect": []},
]})

R = {"schemaVersion": 1, "review": {"cooldownDays": 30, "maxPerYear": 2, "moments": [
    {"id": "export_done", "minSessions": 3, "minDaysSinceInstall": 2},
    {"id": "pro_only", "when": {"facts": [{"fact": "plan", "eq": "pro"}]}},
    {"id": "every_version_off", "oncePerVersion": False},
]}}
H = lambda sessions=5, first="2026-12-01T00:00:00Z", prompts=None: {"sessions": sessions, "firstSeenAt": first, "prompts": prompts or []}
dump("review.json", {"cases": [
    {"name": "ok", "manifest": R, "context": ctx("1.0.0"), "moment": "export_done", "history": H(), "expect": {"show": True, "reason": "ok"}},
    {"name": "no review block", "manifest": BASE, "context": ctx("1.0.0"), "moment": "export_done", "history": H(), "expect": {"show": False, "reason": "disabled"}},
    {"name": "disabled", "manifest": {"schemaVersion": 1, "review": {"enabled": False, "moments": [{"id": "export_done"}]}}, "context": ctx("1.0.0"), "moment": "export_done", "history": H(), "expect": {"show": False, "reason": "disabled"}},
    {"name": "unknown moment", "manifest": R, "context": ctx("1.0.0"), "moment": "nope", "history": H(), "expect": {"show": False, "reason": "unknown_moment"}},
    {"name": "condition", "manifest": R, "context": ctx("1.0.0"), "moment": "pro_only", "history": H(), "facts": {"plan": "free"}, "expect": {"show": False, "reason": "condition"}},
    {"name": "too few sessions", "manifest": R, "context": ctx("1.0.0"), "moment": "export_done", "history": H(sessions=2), "expect": {"show": False, "reason": "min_sessions"}},
    {"name": "installed yesterday", "manifest": R, "context": ctx("1.0.0"), "moment": "export_done", "history": H(first="2026-12-21T12:00:00Z"), "expect": {"show": False, "reason": "min_days"}},
    {"name": "already asked on this version", "manifest": R, "context": ctx("1.0.0"), "moment": "export_done", "history": H(prompts=[{"at": "2026-06-01T00:00:00Z", "version": "1.0"}]), "expect": {"show": False, "reason": "once_per_version"}},
    {"name": "cooldown", "manifest": R, "context": ctx("1.0.0"), "moment": "every_version_off", "history": H(prompts=[{"at": "2026-12-10T00:00:00Z", "version": "1.0.0"}]), "expect": {"show": False, "reason": "cooldown"}},
    {"name": "yearly cap", "manifest": R, "context": ctx("1.2.0"), "moment": "export_done", "history": H(prompts=[{"at": "2026-03-01T00:00:00Z", "version": "1.0.0"}, {"at": "2026-07-01T00:00:00Z", "version": "1.1.0"}]), "expect": {"show": False, "reason": "yearly_cap"}},
    {"name": "old prompts fall out of the year", "manifest": R, "context": ctx("1.2.0"), "moment": "export_done", "history": H(prompts=[{"at": "2025-03-01T00:00:00Z", "version": "1.0.0"}, {"at": "2026-07-01T00:00:00Z", "version": "1.1.0"}]), "expect": {"show": True, "reason": "ok"}},
]})

# Spec §9 / §9.1: triggers resolved from the legacy booleans and `triggers`.
def T(action="off", screenshot="offer", kind=None, user=False):
    t = {"action": action, "screenshot": screenshot, "userCanDisable": user}
    if kind: t["kind"] = kind
    return t
OFF3 = {"shake": T(), "error": T(), "screenshot": T()}
FB = lambda f: {"schemaVersion": 1, "feedback": f}
dump("feedback.json", {"cases": [
    {"name": "defaults", "manifest": BASE, "context": ctx("1.0.0"), "expect": {"enabled": True, "shake": False, "onError": False, "screenshot": True, "email": "optional", "kinds": ["bug", "idea", "question", "praise"], "maxLength": 4000, "triggers": OFF3}},
    {"name": "no manifest", "manifest": None, "context": ctx("1.0.0"), "expect": {"enabled": True, "shake": False, "onError": False, "screenshot": True, "email": "optional", "kinds": ["bug", "idea", "question", "praise"], "maxLength": 4000, "triggers": OFF3}},
    {"name": "configured", "manifest": FB({"shake": True, "onError": True, "email": "hidden", "kinds": ["bug"], "maxLength": 500}), "context": ctx("1.0.0"), "expect": {"enabled": True, "shake": True, "onError": True, "screenshot": True, "email": "hidden", "kinds": ["bug"], "maxLength": 500}},
    {"name": "off by condition", "manifest": FB({"when": {"platform": "android"}}), "context": ctx("1.0.0"), "expect": {"enabled": False}},
    {"name": "off", "manifest": FB({"enabled": False}), "context": ctx("1.0.0"), "expect": {"enabled": False}},
    {"name": "malformed condition hides feedback", "manifest": FB({"when": {"platform": 5}}), "context": ctx("1.0.0"), "expect": {"enabled": False}},
    {"name": "legacy booleans ask", "manifest": FB({"shake": True, "onError": True}), "context": ctx("1.0.0"),
     "expect": {"shake": True, "onError": True, "triggers": {"shake": T("ask"), "error": T("ask"), "screenshot": T()}}},
    {"name": "a listed trigger wins over its boolean", "manifest": FB({"shake": True, "onError": False, "triggers": {
        "shake": {"action": "off"}, "error": {}, "screenshot": {"action": "form", "screenshot": "attach", "kind": "bug", "userCanDisable": True}}}),
     "context": ctx("1.0.0"),
     "expect": {"shake": False, "onError": True, "triggers": {"shake": T("off"), "error": T("ask"), "screenshot": T("form", "attach", "bug", True)}}},
    {"name": "every field of a trigger", "manifest": FB({"triggers": {"shake": {"action": "form", "screenshot": "off", "kind": "idea", "userCanDisable": True}}}),
     "context": ctx("1.0.0"),
     "expect": {"shake": True, "onError": False, "triggers": {"shake": T("form", "off", "idea", True), "error": T(), "screenshot": T()}}},
    {"name": "an unknown action falls back to the boolean, unknown fields to defaults", "manifest": FB({"shake": True, "triggers": {
        "shake": {"action": "popup", "kind": "bug"}, "error": "form", "screenshot": {"action": "ask", "screenshot": "always", "kind": "rant", "userCanDisable": "yes"}}}),
     "context": ctx("1.0.0"),
     "expect": {"shake": True, "onError": False, "triggers": {"shake": T("ask"), "error": T(), "screenshot": T("ask")}}},
    {"name": "screenshots off turn every screenshot mode off", "manifest": FB({"screenshot": False, "triggers": {"shake": {"screenshot": "attach"}, "error": {"screenshot": "offer"}}}),
     "context": ctx("1.0.0"),
     "expect": {"screenshot": False, "triggers": {"shake": T("ask", "off"), "error": T("ask", "off"), "screenshot": T("off", "off")}}},
]})

T = {"en": {"title": "Update"}, "de": {"title": "Aktualisieren"}, "pt-BR": {"title": "Atualizar"}}
dump("text.json", {"cases": [
    {"text": T, "locale": "de-AT", "expect": "Aktualisieren"},
    {"text": T, "locale": "pt-br", "expect": "Atualizar"},
    {"text": T, "locale": "fr-FR", "expect": "Update"},
    {"text": T, "locale": None, "expect": "Update"},
    {"text": {"ru": {"title": "Обновить"}}, "locale": "fr", "expect": "Обновить"},
]})

dump("manifest.json", {"note": "parseManifest: null means 'treated as absent'; otherwise the counts after dropping malformed entries (moments = review.moments, when given).", "cases": [
    {"name": "not json", "input": "{oops", "expect": None},
    {"name": "wrong schema version", "input": {"schemaVersion": 2}, "expect": None},
    {"name": "not an object", "input": [1, 2], "expect": None},
    {"name": "empty v1", "input": {"schemaVersion": 1}, "expect": {"rules": 0, "notices": 0}},
    {"name": "drops malformed rules and notices", "input": {"schemaVersion": 1,
        "rules": [{"id": "ok", "outcome": "block"}, {"id": "", "outcome": "block"}, {"id": "bad-outcome", "outcome": "explode"}, {"outcome": "none"}, "junk"],
        "notices": [{"id": "ok", "text": {"en": {"title": "x"}}}, {"id": "no-text"}],
        "unknownKey": True}, "expect": {"rules": 1, "notices": 1}},
    {"name": "drops entries whose condition has a wrong type (never match-everyone)", "input": {"schemaVersion": 1,
        "rules": [{"id": "typo", "when": {"version": "1.0"}, "outcome": "block"},
                  {"id": "bad-region", "when": {"region": "DE"}, "outcome": "block"},
                  {"id": "bad-rollout", "when": {"rollout": "50"}, "outcome": "block"},
                  {"id": "bad-fact", "when": {"facts": [{"eq": "pro"}]}, "outcome": "block"},
                  {"id": "bad-when", "when": "always", "outcome": "block"},
                  {"id": "unknown-key-is-fine", "when": {"future": {"x": 1}}, "outcome": "notice"}],
        "notices": [{"id": "n", "when": {"window": {"from": 5}}, "text": {"en": {"title": "x"}}}],
        "review": {"moments": [{"id": "m", "when": {"build": {"lt": "40"}}}]}},
     "expect": {"rules": 1, "notices": 0, "moments": 0}},
]})
print("ok")
