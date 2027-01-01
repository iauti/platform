'use client';
import { UiTextProvider } from '@iauti/platform-ui';
import { useTranslations } from 'next-intl';

/** Gives @iauti/platform-ui its words in the dashboard's language (Common messages). */
export function IntlUiText({ children }: { children: React.ReactNode }) {
  const t = useTranslations('Common');
  return (
    <UiTextProvider
      value={{
        copy: t('copy'),
        copied: t('copied'),
        copySnippet: t('copySnippet'),
        install: t('install'),
        setUp: t('setUp'),
        nothingYet: t('nothingYet'),
        noMatch: t('noMatch'),
        // The <code> tag wraps {value} in the message; the styled value replaces it whole.
        useValue: (value) => t.rich('useValue', { value: '', code: () => value }),
        remove: (label) => t('remove', { label }),
        noCheckIns: t('noCheckIns'),
        fileUpload: t('file.upload'),
        fileHint: t('file.hint'),
        fileRead: (name) => t('file.read', { name }),
        fileTooLarge: (name, kb) => t('file.tooLarge', { name, kb }),
        fileNotText: (name) => t('file.notText', { name }),
      }}
    >
      {children}
    </UiTextProvider>
  );
}
