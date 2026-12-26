import type { Metadata } from 'next';
import { supabaseServer } from '@/lib/supabase/server';
import { Landing } from './_landing/landing';

const DESCRIPTION =
  'Update rules, in-app notices, feedback with screenshots and push reminders for users on old app versions. One SDK for React Native, iOS and Android. Free for one app.';

export const metadata: Metadata = {
  title: { absolute: 'IAUTI Platform — decide which app versions may run' },
  description: DESCRIPTION,
  robots: { index: true, follow: true },
  alternates: { canonical: 'https://platform.iautilabs.com/' },
  openGraph: { type: 'website', url: 'https://platform.iautilabs.com/', siteName: 'IAUTI Platform', title: 'IAUTI Platform — decide which app versions may run', description: DESCRIPTION },
};

/** The landing page for everyone; signed in, its buttons open the dashboard (app/dashboard). */
export default async function Home() {
  const { data } = await (await supabaseServer()).auth.getClaims();
  return <Landing signedIn={Boolean(data?.claims)} />;
}
