/**
 * Platform Harness: every UI surface and condition of @iauti/platform-react-native from fixed
 * manifests. Deep links open a scenario directly: iauti-harness://scenario/<id>?case=<n>
 */
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Linking, Platform, Settings as IosDefaults, View, useColorScheme } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { scenario as findScenario } from './scenarios/catalogue';
import { LiveScreen } from './ui/live';
import { LOCALES, ScenarioList, ScenarioScreen, type Settings } from './ui/screens';
import { ThemeContext, themes } from './ui/theme';

interface Route {
  id: string;
  caseIndex: number;
  /** Bumped by every link, so the same link twice starts the scenario afresh. */
  n: number;
}

let linkCount = 0;
/** `iauti-harness://scenario/<id>?case=<n>`, also `…/scenario/<id>/<n>`. */
export function parseLink(url: string): Route | null {
  const m = /^iauti-harness:\/\/scenario\/([a-z0-9-]+)(?:\/(\d+))?(?:\?case=(\d+))?/.exec(url);
  if (!m || !findScenario(m[1]!)) return null;
  return { id: m[1]!, caseIndex: Number(m[2] ?? m[3] ?? 0), n: ++linkCount };
}

/**
 * iOS launch arguments land in NSUserDefaults: `-harnessScenario <id> -harnessCase <n>` opens a
 * scenario without the system's "Open in…" prompt that a deep link gets; `-harnessTheme dark`.
 */
function launchArgument(key: string): string | undefined {
  if (Platform.OS !== 'ios') return undefined;
  try {
    const value: unknown = IosDefaults.get(key);
    return value === undefined || value === null || value === '' ? undefined : String(value);
  } catch {
    return undefined;
  }
}
function initialRoute(): Route | null {
  const id = launchArgument('harnessScenario');
  return id ? parseLink(`iauti-harness://scenario/${id}?case=${launchArgument('harnessCase') ?? 0}`) : null;
}
function initialSettings(): Settings {
  const theme = launchArgument('harnessTheme');
  const locale = launchArgument('harnessLocale');
  return {
    theme: theme === 'light' || theme === 'dark' ? theme : 'system',
    locale: (LOCALES as readonly string[]).includes(locale ?? '') ? (locale as Settings['locale']) : 'auto',
  };
}

export function App() {
  const system = useColorScheme();
  const [settings, setSettings] = useState<Settings>(initialSettings);
  const [route, setRoute] = useState<Route | null>(initialRoute);
  // `-harnessLive 1` or iauti-harness://live opens the live screen (real cloud, real network);
  // `-harnessLiveKey ipk_…` points it at another project (the live e2e test's own).
  const [live, setLive] = useState(() => launchArgument('harnessLive') === '1');
  const theme = themes[settings.theme === 'system' ? (system === 'dark' ? 'dark' : 'light') : settings.theme];

  useEffect(() => {
    void Linking.getInitialURL().then((url) => {
      const r = url ? parseLink(url) : null;
      if (r) setRoute(r);
    });
    const sub = Linking.addEventListener('url', ({ url }) => {
      if (url.startsWith('iauti-harness://live')) return setLive(true);
      const r = parseLink(url);
      if (r) setRoute(r);
    });
    return () => sub.remove();
  }, []);

  const scenario = route ? findScenario(route.id) : undefined;
  return (
    <SafeAreaProvider>
      <ThemeContext.Provider value={theme}>
        <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
        <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }} edges={['top', 'left', 'right']}>
          <View style={{ flex: 1 }} testID={`theme-is-${theme.scheme}`}>
            {live ? (
              <LiveScreen onBack={() => setLive(false)} liveKey={launchArgument('harnessLiveKey')} />
            ) : scenario && route ? (
              <ScenarioScreen
                key={`${route.id}:${route.caseIndex}:${route.n}`}
                scenario={scenario}
                initialCase={route.caseIndex}
                settings={settings}
                onBack={() => setRoute(null)}
                header={null}
              />
            ) : (
              <ScenarioList settings={settings} onSettings={setSettings} onOpen={(id) => setRoute({ id, caseIndex: 0, n: ++linkCount })} onLive={() => setLive(true)} />
            )}
          </View>
        </SafeAreaView>
      </ThemeContext.Provider>
    </SafeAreaProvider>
  );
}
