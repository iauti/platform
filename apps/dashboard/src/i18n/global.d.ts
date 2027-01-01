import type { routing } from './routing';
import type site from '../../messages/en.json';
import type dashboard from '../../messages/dashboard/en';

declare module 'next-intl' {
  interface AppConfig {
    Locale: (typeof routing.locales)[number];
    Messages: typeof site & typeof dashboard;
  }
}
