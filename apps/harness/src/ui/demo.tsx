/**
 * Demo: a small "My Notes" app for the launch video and screenshots. It runs the real SDK against
 * IAUTI Platform Cloud with the "My Notes" demo project, so a minimum version set in the dashboard
 * shows the real `<UpdatePrompt />` on the next launch. Open it with `-harnessDemo 1`
 * (`-harnessDemoVersion 2.3.1` sets the version the app reports) or `iauti-harness://demo`.
 */
import { createPlatform, memoryStorage, updates } from '@iauti/platform';
import { platformCloud } from '@iauti/platform-cloud';
import { PlatformProvider, reactNativePlatform, UpdatePrompt } from '@iauti/platform-react-native';
import { useEffect, useMemo } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { LIVE_HOST } from '../live';

/** The "My Notes" demo project's public key: safe to ship, like any app's. */
export const DEMO_KEY = 'ipk_f0765aa91ae99d9f0062cf813d0dd0666df1';

const NOTES = [
  { title: 'Trip to Lisbon', body: 'Book the tram 28 tour, pastéis at Manteigaria, sunset at Miradouro da Graça.', date: 'Today', tag: '#6366F1' },
  { title: 'Groceries', body: 'Oat milk, lemons, basil, sourdough, coffee beans.', date: 'Yesterday', tag: '#10B981' },
  { title: 'Q1 planning', body: 'Ship the new onboarding, interview five users, clean up the backlog.', date: 'Mon', tag: '#F59E0B' },
  { title: 'Book list', body: 'The Left Hand of Darkness, Piranesi, Project Hail Mary.', date: 'Dec 28', tag: '#EC4899' },
  { title: 'Gift ideas', body: 'Ceramics class for Ana, a good pen for Tom.', date: 'Dec 20', tag: '#0EA5E9' },
];

export function DemoScreen({ version = '2.3.1' }: { version?: string }) {
  const ops = useMemo(
    () =>
      createPlatform({ app: 'my-notes' })
        .use(reactNativePlatform({ storage: memoryStorage(), modules: { sensors: null }, info: { version } }))
        .use(platformCloud({ key: DEMO_KEY, host: LIVE_HOST }))
        .with(updates()),
    [version],
  );
  useEffect(() => {
    void ops.start().catch(() => {});
  }, [ops]);

  return (
    <PlatformProvider ops={ops}>
      <View testID="demo-screen" style={{ flex: 1, backgroundColor: '#F7F7FB' }}>
        <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 120, gap: 12 }}>
          <Text style={{ fontSize: 34, fontWeight: '800', color: '#111827', letterSpacing: -0.5 }}>My Notes</Text>
          <View style={{ backgroundColor: '#ECECF3', borderRadius: 12, paddingVertical: 10, paddingHorizontal: 14, marginBottom: 4 }}>
            <Text style={{ color: '#8A8FA3', fontSize: 16 }}>Search</Text>
          </View>
          {NOTES.map((n) => (
            <View key={n.title} style={{ backgroundColor: '#FFFFFF', borderRadius: 16, padding: 16, gap: 6, shadowColor: '#1F2937', shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: n.tag }} />
                <Text style={{ flex: 1, fontSize: 17, fontWeight: '700', color: '#111827' }}>{n.title}</Text>
                <Text style={{ fontSize: 13, color: '#9CA3AF' }}>{n.date}</Text>
              </View>
              <Text numberOfLines={2} style={{ fontSize: 15, lineHeight: 21, color: '#4B5563' }}>{n.body}</Text>
            </View>
          ))}
          <Text style={{ textAlign: 'center', color: '#9CA3AF', fontSize: 13, marginTop: 8 }}>Version {version}</Text>
        </ScrollView>
        <View style={{ position: 'absolute', right: 24, bottom: 40, width: 60, height: 60, borderRadius: 30, backgroundColor: '#6366F1', alignItems: 'center', justifyContent: 'center', shadowColor: '#4338CA', shadowOpacity: 0.35, shadowRadius: 12, shadowOffset: { width: 0, height: 6 } }}>
          <Text style={{ color: '#FFFFFF', fontSize: 32, fontWeight: '400', marginTop: -2 }}>+</Text>
        </View>
      </View>
      <UpdatePrompt testID="demo-update-prompt" theme={{ accent: '#6366F1', onAccent: '#FFFFFF', radius: 16 }} />
    </PlatformProvider>
  );
}
