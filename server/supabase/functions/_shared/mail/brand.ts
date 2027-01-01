// Generated from packages/mail/src/brand.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/**
 * The mail look: IAUTI Platform, light. Mail clients need inline styles and literal colours, so
 * the values are copied from @iauti/platform-theme here (test/brand.test.ts fails when they drift).
 */
export const brand = {
  product: 'IAUTI Platform',
  from: { email: 'no-reply@iautilabs.com', name: 'IAUTI Platform' },
  replyTo: { email: 'support@iautilabs.com', name: 'IAUTI Platform support' },
  dashboardUrl: 'https://platform.iautilabs.com',
  /** Who sells Pro: named in the contract confirmation and the withdrawal mails. */
  seller: {
    name: 'IG Next e.U.',
    address: 'Vorgartenstraße 120B/18, 1020 Wien',
    country: { en: 'Austria', de: 'Österreich' },
    email: 'hello@iautilabs.com',
  },
  font: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  colors: {
    accent: '#6624FF',
    'on-accent': '#FFFFFF',
    'accent-text': '#5A1FE0',
    ink: '#0E0E14',
    'body-2': '#3B3B48',
    muted: '#5A6478',
    ground: '#F6F6FA',
    surface: '#FFFFFF',
    line: '#E6E6EE',
    'warn-bg': '#FFF4DC',
    'warn-fg': '#8A5A00',
  },
} as const;
