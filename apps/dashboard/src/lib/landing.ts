/**
 * Copy and facts for the public landing page at `/` (signed out). Plan limits come from
 * @iauti/platform-billing, so the page cannot promise more than the API enforces; prices match
 * the live Stripe prices and the terms (checked by test/landing.test.ts).
 */
import { PLANS, type PlanId } from '@iauti/platform-billing';
import { num } from './format';

export const REPO_URL = 'https://github.com/iauti/platform';
export const DOCS_URL = `${REPO_URL}#docs`;

/** Euro amounts, VAT included where it applies (terms §3). */
export const PRICES = { proMonthly: 19, proYearly: 190 } as const;

export interface Feature {
  title: string;
  problem: string;
  solution: string;
}

export const FEATURES: Feature[] = [
  {
    title: 'Update rules',
    problem: 'A broken build or an old API client stays on phones for months.',
    solution: 'Set a minimum and a latest version per platform, with rules by build, OS, region, install source or rollout %. A kill switch when it has to stop now.',
  },
  {
    title: 'Notices',
    problem: 'Maintenance, a changed price, a new terms page — and no way to tell the users who need it.',
    solution: 'Banners and sheets in the app, targeted by the same rules. Published from the dashboard, live on the next start.',
  },
  {
    title: 'Feedback',
    problem: 'Bug reports arrive as one-star reviews, with no version and no screenshot.',
    solution: 'An in-app report with a preview of everything sent, a screenshot and an offline queue. Reply from the inbox; the user sees it in the app.',
  },
  {
    title: 'Push reminders',
    problem: 'Users on an old version never open the store page.',
    solution: 'Remind only the installs below your latest version, through your own provider or IAUTI Cloud (APNs, FCM, Expo). Cooldowns included.',
  },
  {
    title: 'Review moments',
    problem: 'The store prompt pops up at the worst moment and spends your yearly quota.',
    solution: 'Ask only after something the user did — an export, a finished task — with caps and cooldowns.',
  },
  {
    title: 'Versions in use',
    problem: 'You ship a fix and cannot tell who still runs the old build.',
    solution: 'Monthly active installs by version, platform and OS, so you know when it is safe to drop support.',
  },
];

export const BACKENDS = ['IAUTI Cloud', 'Your Supabase', 'Firebase', 'Sentry', 'A static JSON file', 'A webhook'];

export const SNIPPET = `import { createPlatform, updates, notices,
         feedback, review } from '@iauti/platform'
import { reactNativePlatform, storeReview }
         from '@iauti/platform-react-native'
import { platformCloud } from '@iauti/platform-cloud'

export const ops = createPlatform({ app: 'my-app' })
  .use(reactNativePlatform())
  .use(platformCloud({ key: 'ipk_…' }))
  .use(storeReview())
  .with(updates())
  .with(notices())
  .with(feedback())
  .with(review())

await ops.start()  // at most 1.5 s, then cache
ops.updates.get()  // { outcome: 'required', … }`;

export interface PlanCard {
  id: PlanId;
  name: string;
  tagline: string;
  price: string;
  priceNote: string;
  items: string[];
}

const items = (id: PlanId): string[] => {
  const l = PLANS[id].limits;
  return [
    l.apps === null ? 'Unlimited apps' : `${num(l.apps)} app`,
    `${num(l.monthlyActiveInstalls)} monthly active installs`,
    `${num(l.historyDays)} days of history`,
    l.screenshots ? 'Screenshots with feedback' : 'Feedback without screenshots',
    l.teamMembers ? 'Your team, with roles' : 'Owner only',
    l.cloudPush ? 'Push via IAUTI Cloud or your own provider' : 'Push via your own provider',
  ];
};

export const PLAN_CARDS: PlanCard[] = [
  { id: 'free', name: PLANS.free.name, tagline: PLANS.free.tagline, price: '€0', priceNote: 'No card needed', items: items('free') },
  {
    id: 'pro',
    name: PLANS.pro.name,
    tagline: PLANS.pro.tagline,
    price: `€${PRICES.proMonthly}`,
    priceNote: `per month, or €${PRICES.proYearly} per year. VAT included where it applies.`,
    items: items('pro'),
  },
];

export const FAQ: { q: string; a: string }[] = [
  { q: 'Does it slow down my app start?', a: 'No. start() waits at most 1.5 s for the manifest, then goes on with the one cached on the device. Network errors never reach your users.' },
  { q: 'Am I locked in?', a: 'No. The SDKs are MIT-licensed, and every backend piece is a plugin: keep the manifest in a static file, your Supabase or Firebase, or self-host the server.' },
  { q: 'Where is the data?', a: 'In the EU: database and functions in Frankfurt, the dashboard served from Frankfurt. Reports older than 13 months are deleted.' },
  { q: 'Which platforms?', a: 'React Native and Expo (Expo Go works), native iOS (Swift package) and native Android.' },
];
