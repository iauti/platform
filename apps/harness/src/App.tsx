/**
 * Platform Harness: every UI surface and condition of @iauti/platform-react-native from fixed
 * manifests. Deep links open a scenario directly: iauti-harness://scenario/<id>?case=<n>
 * (optional &theme=light|dark&locale=<tag>; Android tests open scenarios this way).
 */
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Linking, Platform, Settings as IosDefaults, View, useColorScheme } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { nextLinkCount, parseLink, parseLiveLink, type Route } from './links';
import { scenario as findScenario } from './scenarios/catalogue';
import { LiveScreen } from './ui/live';
import { DemoScreen } from './ui/demo';
import { LOCALES, ScenarioList, ScenarioScreen, type Settings } from './ui/screens';
import { ThemeContext, themes } from './ui/theme';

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
function toSettings(theme: string | undefined, locale: string | undefined): Settings {
  return {
    theme: theme === 'light' || theme === 'dark' ? theme : 'system',
    locale: (LOCALES as readonly string[]).includes(locale ?? '') ? (locale as Settings['locale']) : 'auto',
  };
}
function initialSettings(): Settings {
  return toSettings(launchArgument('harnessTheme'), launchArgument('harnessLocale'));
}

export function App() {
  const system = useColorScheme();
  const [settings, setSettings] = useState<Settings>(initialSettings);
  const [route, setRoute] = useState<Route | null>(initialRoute);
  // `-harnessLive 1` or iauti-harness://live opens the live screen (real cloud, real network);
  // `-harnessLiveKey ipk_…` points it at another project (the live e2e test's own).
  const [live, setLive] = useState(() => launchArgument('harnessLive') === '1');
  const [liveKey, setLiveKey] = useState(() => launchArgument('harnessLiveKey'));
  // `-harnessDemo 1` or iauti-harness://demo opens the "My Notes" demo app (launch video).
  const [demo, setDemo] = useState(() => launchArgument('harnessDemo') === '1');
  const demoVersion = launchArgument('harnessDemoVersion');
  const theme = themes[settings.theme === 'system' ? (system === 'dark' ? 'dark' : 'light') : settings.theme];

  useEffect(() => {
    const open = (r: Route | null) => {
      if (!r) return;
      if (r.theme || r.locale) setSettings(toSettings(r.theme, r.locale));
      setRoute(r);
    };
    const onUrl = (url: string) => {
      if (/^iauti-harness:\/\/demo\/?$/.test(url)) return setDemo(true);
      const l = parseLiveLink(url);
      if (!l) return open(parseLink(url));
      if (l.key) setLiveKey(l.key);
      setLive(true);
    };
    void Linking.getInitialURL().then((url) => url && onUrl(url));
    const sub = Linking.addEventListener('url', ({ url }) => onUrl(url));
    return () => sub.remove();
  }, []);

  const scenario = route ? findScenario(route.id) : undefined;
  return (
    <SafeAreaProvider>
      <ThemeContext.Provider value={theme}>
        <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
        <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }} edges={['top', 'left', 'right']}>
          <View style={{ flex: 1 }} testID={`theme-is-${theme.scheme}`}>
            {demo ? (
              <DemoScreen {...(demoVersion ? { version: demoVersion } : {})} />
            ) : live ? (
              <LiveScreen onBack={() => setLive(false)} key={liveKey ?? 'default'} liveKey={liveKey} />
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
              <ScenarioList settings={settings} onSettings={setSettings} onOpen={(id) => setRoute({ id, caseIndex: 0, n: nextLinkCount() })} onLive={() => setLive(true)} />
            )}
          </View>
        </SafeAreaView>
      </ThemeContext.Provider>
    </SafeAreaProvider>
  );
}
