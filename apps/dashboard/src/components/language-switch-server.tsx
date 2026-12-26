import { getTranslations } from 'next-intl/server';
import { routing } from '@/i18n/routing';
import { LanguageSwitch } from './language-switch';

/** The language switch with its labels from the `Language` messages. */
export async function LanguageSwitcher({ className }: { className?: string }) {
  const t = await getTranslations('Language');
  const names = Object.fromEntries(routing.locales.map((l) => [l, t(l)]));
  return <LanguageSwitch label={t('label')} names={names} className={className} />;
}
