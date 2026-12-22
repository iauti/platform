/**
 * Platform Harness: every UI surface and condition of @iauti/platform-react-native from fixed
 * manifests. Deep links open a scenario directly: iauti-harness://scenario/<id>?case=<n>
 */
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Linking, View, useColorScheme } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { scenario as findScenario } from './scenarios/catalogue';
import { ScenarioList, ScenarioScreen, type Settings } from './ui/screens';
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

export function App() {
  const system = useColorScheme();
  const [settings, setSettings] = useState<Settings>({ locale: 'auto', theme: 'system' });
  const [route, setRoute] = useState<Route | null>(null);
  const theme = themes[settings.theme === 'system' ? (system === 'dark' ? 'dark' : 'light') : settings.theme];

  useEffect(() => {
    void Linking.getInitialURL().then((url) => {
      const r = url ? parseLink(url) : null;
      if (r) setRoute(r);
    });
    const sub = Linking.addEventListener('url', ({ url }) => {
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
            {scenario && route ? (
              <ScenarioScreen
                key={`${route.id}:${route.caseIndex}:${route.n}`}
                scenario={scenario}
                initialCase={route.caseIndex}
                settings={settings}
                onBack={() => setRoute(null)}
                header={null}
              />
            ) : (
              <ScenarioList settings={settings} onSettings={setSettings} onOpen={(id) => setRoute({ id, caseIndex: 0, n: ++linkCount })} />
            )}
          </View>
        </SafeAreaView>
      </ThemeContext.Provider>
    </SafeAreaProvider>
  );
}
