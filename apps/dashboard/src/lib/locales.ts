import type { PickerOption } from '@/components/picker';

/** Languages and countries for the pickers, named in the dashboard's language (English by default) with the platform's Intl data. */

/** Languages apps commonly ship, as BCP 47 tags. Any other valid tag can still be typed. */
export const LANGUAGES = [
  'en', 'en-GB', 'en-US', 'de', 'de-AT', 'de-CH', 'fr', 'fr-CA', 'es', 'es-MX', 'es-419', 'it', 'pt', 'pt-BR', 'pt-PT',
  'nl', 'pl', 'ro', 'ro-MD', 'ru', 'uk', 'be', 'tr', 'cs', 'sk', 'hu', 'bg', 'hr', 'sr', 'sl', 'bs', 'mk', 'sq', 'el',
  'sv', 'da', 'nb', 'fi', 'is', 'et', 'lv', 'lt', 'ga', 'ca', 'eu', 'gl', 'ka', 'hy', 'az', 'kk', 'uz', 'ky',
  'ar', 'he', 'fa', 'ur', 'hi', 'bn', 'ta', 'te', 'mr', 'th', 'vi', 'id', 'ms', 'fil', 'ja', 'ko', 'zh-Hans', 'zh-Hant',
  'sw', 'am', 'af', 'zu',
] as const;

/** ISO 3166-1 alpha-2. */
export const COUNTRIES = (
  'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ ' +
  'CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR ' +
  'GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP ' +
  'KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT ' +
  'MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW ' +
  'SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG ' +
  'UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW'
).split(' ');

const displayNames = new Map<string, Intl.DisplayNames>();
const names = (locale: string, type: 'language' | 'region') => {
  const key = `${locale}:${type}`;
  let n = displayNames.get(key);
  if (!n) displayNames.set(key, (n = new Intl.DisplayNames([locale], { type, fallback: 'none' })));
  return n;
};

export function languageName(tag: string, locale = 'en'): string {
  try {
    return names(locale, 'language').of(tag) ?? tag;
  } catch {
    return tag;
  }
}

export function countryName(code: string, locale = 'en'): string {
  try {
    return names(locale, 'region').of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}

/** 🇦🇹 from "AT" (regional indicator symbols). XK has no official flag emoji but renders on most systems. */
export const flag = (code: string) =>
  /^[A-Za-z]{2}$/.test(code) ? String.fromCodePoint(...[...code.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65)) : '';

/** A language tag's country, for its flag: de-AT → AT, pt-BR → BR. Plain languages get none. */
export const languageFlag = (tag: string) => {
  const region = tag.split('-').find((p, i) => i > 0 && /^[A-Z]{2}$/.test(p));
  return region ? flag(region) : '';
};

/** Install sources (spec §3). Product names stay as they are; the others are `Rules.sources` messages. */
export const INSTALL_SOURCES = [
  { value: 'appstore', label: 'App Store' },
  { value: 'testflight', label: 'TestFlight' },
  { value: 'play', label: 'Google Play' },
  { value: 'sideload', label: null },
  { value: 'dev', label: null },
  { value: 'unknown', label: null },
] as const;
export type WordedSource = Extract<(typeof INSTALL_SOURCES)[number], { label: null }>['value'];

// ── picker options ────────────────────────────────────────────────────────────────────────

export const languageOption = (tag: string, locale = 'en'): PickerOption => ({ value: tag, label: languageName(tag, locale), hint: tag, icon: languageFlag(tag) });
export const languageOptions = (extra: readonly string[] = [], locale = 'en'): PickerOption[] =>
  [...new Set([...extra, ...LANGUAGES])].map((t) => languageOption(t, locale)).sort((a, b) => a.label.localeCompare(b.label, locale));

export const countryOptions = (locale = 'en'): PickerOption[] =>
  COUNTRIES.map((c) => ({ value: c, label: countryName(c, locale), hint: c, icon: flag(c) })).sort((a, b) => a.label.localeCompare(b.label, locale));

/** `word` names the sources that are not product names (sideloaded, development build, unknown). */
export const sourceOptions = (word: (source: WordedSource) => string): PickerOption[] =>
  INSTALL_SOURCES.map((s) => ({ value: s.value, label: s.label ?? word(s.value) }));

/** A typed BCP 47 tag, canonicalized (DE-at → de-AT), or null. */
export function canonicalLocale(s: string): string | null {
  try {
    const [tag] = Intl.getCanonicalLocales(s.trim());
    return tag ?? null;
  } catch {
    return null;
  }
}
