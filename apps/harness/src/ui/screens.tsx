/** The scenario list and the scenario screen (list → detail, no navigation library). */
import { PlatformProvider, reactNativePlatform, storeReview, useStore } from '@iauti/platform-react-native';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { PixelRatio, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import * as ViewShot from 'react-native-view-shot';
import { buildClient, createSession, type Env, type HarnessOps } from '../client';
import { SCENARIOS } from '../scenarios/catalogue';
import { describeDevice } from '../scenarios/expected';
import { GROUPS, type Scenario } from '../scenarios/types';
import { FeedbackPanel, ThreadsPanel } from './feedback';
import { Button, Card, Chip, Label, VerdictContext, styles as kit, type Verdict } from './kit';
import { LocalePanel, MarkdownPanel, NoticesPanel, ReviewPanel } from './panels';
import { useTheme, type ThemeMode } from './theme';
import { HarnessContext, HeaderVerdict, UpdateGate, UpdatePanel } from './update';

/** reactNativePlatform with every device fact injected and only the screenshot module live. */
const env: Env = {
  platform: (info, storage, openUrl) => {
    const plugin = reactNativePlatform({
      storage,
      info,
      modules: { application: null, constants: null, localization: null, sensors: null, viewShot: ViewShot },
    });
    // Store pages and links are recorded, not opened, so the harness stays in front.
    const platform = plugin.provides!.platform!;
    return { ...plugin, provides: { ...plugin.provides, platform: { ...platform, openUrl } } };
  },
  review: (module) => storeReview(module),
};

export const LOCALES = ['auto', 'en', 'de', 'de-AT', 'ru', 'ro', 'fr-FR'] as const;
export type LocaleChoice = (typeof LOCALES)[number];

export interface Settings {
  locale: LocaleChoice;
  theme: ThemeMode;
}

function SettingsBar({ settings, onChange }: { settings: Settings; onChange(s: Settings): void }) {
  const t = useTheme();
  const scale = PixelRatio.getFontScale();
  return (
    <Card title="Harness settings">
      <Text style={{ color: t.muted, fontSize: 13 }}>Device locale (cases without their own)</Text>
      <View style={kit.row}>
        {LOCALES.map((l) => (
          <Chip key={l} testID={`locale-${l}`} label={l} selected={settings.locale === l} onPress={() => onChange({ ...settings, locale: l })} />
        ))}
      </View>
      <Text style={{ color: t.muted, fontSize: 13 }}>Theme</Text>
      <View style={kit.row}>
        {(['system', 'light', 'dark'] as const).map((m) => (
          <Chip key={m} testID={`theme-${m}`} label={m} selected={settings.theme === m} onPress={() => onChange({ ...settings, theme: m })} />
        ))}
      </View>
      <Label testID="appearance-state" muted style={{ fontSize: 13 }}>{`scheme ${t.scheme} · font scale ${scale.toFixed(2)}`}</Label>
    </Card>
  );
}

export function ScenarioList({ settings, onSettings, onOpen, onLive }: { settings: Settings; onSettings(s: Settings): void; onOpen(id: string): void; onLive?(): void }) {
  const t = useTheme();
  const cases = SCENARIOS.reduce((n, s) => n + s.cases.length, 0);
  return (
    <ScrollView testID="scenario-list" contentContainerStyle={{ padding: 16, gap: 12 }}>
      <Text testID="harness-title" style={{ color: t.text, fontSize: 28, fontWeight: '800' }}>
        Platform Harness
      </Text>
      <Label muted testID="harness-summary">{`${SCENARIOS.length} scenarios · ${cases} cases · offline`}</Label>
      {onLive ? <Button testID="open-live" kind="secondary" label="Live: IAUTI Platform Cloud" onPress={onLive} /> : null}
      <SettingsBar settings={settings} onChange={onSettings} />
      {GROUPS.map((g) => {
        const items = SCENARIOS.filter((s) => s.group === g.id);
        if (!items.length) return null;
        return (
          <View key={g.id} style={{ gap: 8 }}>
            <Text style={{ color: t.muted, fontSize: 13, fontWeight: '700', textTransform: 'uppercase', marginTop: 8 }}>{g.title}</Text>
            {items.map((s) => (
              <Pressable
                key={s.id}
                testID={`scenario-${s.id}`}
                accessibilityRole="button"
                accessibilityLabel={s.title}
                onPress={() => onOpen(s.id)}
                style={({ pressed }) => ({ backgroundColor: t.card, borderColor: t.border, borderWidth: 1, borderRadius: 12, padding: 12, gap: 4, opacity: pressed ? 0.7 : 1 })}
              >
                <Text style={{ color: t.text, fontSize: 16, fontWeight: '600' }}>{s.title}</Text>
                <Text style={{ color: t.muted, fontSize: 13 }}>{`${s.summary} (${s.cases.length} case${s.cases.length > 1 ? 's' : ''})`}</Text>
              </Pressable>
            ))}
          </View>
        );
      })}
    </ScrollView>
  );
}

const localeOf = (s: Settings) => (s.locale === 'auto' ? undefined : s.locale);

export function ScenarioScreen({
  scenario,
  initialCase,
  settings,
  onBack,
  header,
}: {
  scenario: Scenario;
  initialCase: number;
  settings: Settings;
  onBack(): void;
  header: ReactNode;
}) {
  const t = useTheme();
  const first = Math.min(initialCase, scenario.cases.length - 1);
  const [caseIndex, setCaseIndex] = useState(first);
  // A session is the device: storage, clock, fakes. "Restart app" rebuilds the client on the same
  // session; a case switch starts a new one (or keeps storage when the scenario says so).
  const [session, setSession] = useState(() => createSession(scenario, scenario.cases[first]!));
  const [launch, setLaunch] = useState(0);
  const c = session.case;
  const selectCase = (i: number) => {
    setCaseIndex(i);
    setSession((prev) => createSession(scenario, scenario.cases[i]!, prev));
  };
  const resetDevice = () => setSession(createSession({ ...scenario, keepStorage: false }, c));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const ops = useMemo<HarnessOps>(() => buildClient(session, env, { locale: localeOf(settings) }), [session, launch, settings.locale]);
  const started = useStore(ops.runtime.started$);
  useEffect(() => {
    void ops.start();
  }, [ops]);

  const [verdicts, setVerdicts] = useState<Record<string, Verdict>>({});
  const report = useCallback((section: string, v: Verdict) => setVerdicts((m) => (m[section] === v ? m : { ...m, [section]: v })), []);
  useEffect(() => setVerdicts({}), [ops]);
  const values = Object.values(verdicts);
  const overall: Verdict = values.includes('FAIL') ? 'FAIL' : values.includes('WAITING') || !values.length ? 'WAITING' : 'PASS';
  const errors = useStore(session.errors$);
  const { height } = useWindowDimensions();

  return (
    <HarnessContext.Provider value={{ session, ops }}>
      <PlatformProvider ops={ops}>
        <VerdictContext.Provider value={report}>
          <View style={{ flex: 1 }}>
            {header}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, paddingVertical: 8, borderBottomWidth: 1, borderColor: t.border, alignItems: 'center' }}>
              <Button kind="secondary" testID="harness-back" label="‹ Scenarios" onPress={onBack} />
              <Button kind="secondary" testID="harness-restart" label="Restart app" onPress={() => setLaunch((n) => n + 1)} />
              <Button kind="secondary" testID="harness-reset" label="Reset device" onPress={resetDevice} />
              <HeaderVerdict verdict={overall} gated={started && scenario.surfaces.includes('update')} />
            </View>
            <View style={{ flex: 1 }}>
              <ScrollView testID="scenario-scroll" keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: height / 2 }}>
                <Text testID="scenario-title" style={{ color: t.text, fontSize: 22, fontWeight: '800' }}>
                  {scenario.title}
                </Text>
                <Label muted>{scenario.summary}</Label>
                {scenario.cases.length > 1 ? (
                  <View style={kit.row}>
                    {scenario.cases.map((x, i) => (
                      <Chip key={x.id} testID={`case-${x.id}`} label={x.label} selected={i === caseIndex} onPress={() => selectCase(i)} />
                    ))}
                  </View>
                ) : null}
                <Card title="Case">
                  <Label testID="case-label" style={{ fontWeight: '600' }}>
                    {c.label}
                  </Label>
                  <Label testID="case-source" muted style={{ fontSize: 13 }}>
                    {c.source}
                  </Label>
                  <Label testID="case-device" muted style={{ fontSize: 13 }}>
                    {describeDevice(c, localeOf(settings))}
                  </Label>
                  <Label testID="case-started" muted style={{ fontSize: 13 }}>
                    {started ? `launch ${launch + 1} · started` : 'starting…'}
                  </Label>
                </Card>
                {started ? (
                  <>
                    {scenario.surfaces.includes('update') ? <UpdatePanel /> : null}
                    {scenario.surfaces.includes('notices') ? <NoticesPanel /> : null}
                    {scenario.surfaces.includes('review') ? <ReviewPanel /> : null}
                    {scenario.surfaces.includes('feedback') ? <FeedbackPanel /> : null}
                    {scenario.surfaces.includes('threads') ? <ThreadsPanel /> : null}
                    {scenario.surfaces.includes('locale') ? <LocalePanel /> : null}
                    {scenario.surfaces.includes('markdown') ? <MarkdownPanel /> : null}
                  </>
                ) : null}
                {errors.length ? (
                  <Card title="Swallowed errors (onError)" testID="errors">
                    {errors.map((e, i) => (
                      <Text key={i} testID={`error-${i}`} style={[kit.mono, { color: t.muted }]}>
                        {e}
                      </Text>
                    ))}
                  </Card>
                ) : null}
              </ScrollView>
              {started && scenario.surfaces.includes('update') ? <UpdateGate verdict={overall} /> : null}
            </View>
          </View>
        </VerdictContext.Provider>
      </PlatformProvider>
    </HarnessContext.Provider>
  );
}
