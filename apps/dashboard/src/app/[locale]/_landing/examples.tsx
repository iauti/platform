import { getFormatter, getTranslations } from 'next-intl/server';
import { ExampleTabs } from './example-tabs';
import { DashButton, DashCard, DashRow, Phone } from './mockups';

const EXAMPLES = ['bugfix', 'maintenance', 'feedback', 'reminder'] as const;
type Example = (typeof EXAMPLES)[number];

// A Saturday maintenance window for the notice example, shown in the reader's language.
const MAINTENANCE = { from: new Date('2027-01-09T01:00:00Z'), until: new Date('2027-01-09T03:00:00Z') };

/** "See it in action": four situations, each as what you set in the dashboard and what users see. */
export async function Examples() {
  const t = await getTranslations('Landing.examples');
  const format = await getFormatter();
  const appName = t('appName');
  const range = format.dateTimeRange(MAINTENANCE.from, MAINTENANCE.until, { weekday: 'long', hour: 'numeric', minute: '2-digit' });

  const visuals: Record<Example, { dash: React.ReactNode; phone: React.ReactNode }> = {
    bugfix: {
      dash: (
        <DashCard title={t('items.bugfix.card')} status={t('items.bugfix.live')}>
          <DashRow label={t('items.bugfix.minimum')} value="2.3.1" changed />
          <DashRow label={t('items.bugfix.platforms')} value={t('items.bugfix.platformsValue')} />
          <DashRow label={t('items.bugfix.outcome')} value={t('items.bugfix.required')} />
        </DashCard>
      ),
      phone: (
        <Phone
          appName={appName}
          overlay={
            <div className="flex flex-col gap-2">
              <div className="mx-auto mb-1 h-1 w-8 rounded-full bg-line-strong" />
              <span className="text-[14px] font-extrabold text-ink">{t('items.bugfix.sheetTitle')}</span>
              <span className="text-[11px] leading-snug text-body-2">{t('items.bugfix.sheetBody')}</span>
              <span className="mt-1 rounded-full bg-accent py-2 text-center text-[12px] font-bold text-on-accent">{t('items.bugfix.button')}</span>
              <span className="text-center text-[10px] text-muted">{t('items.bugfix.current', { version: '2.3.0' })}</span>
            </div>
          }
        />
      ),
    },
    maintenance: {
      dash: (
        <DashCard title={t('items.maintenance.card')} status={t('items.bugfix.live')}>
          <DashRow label={t('items.maintenance.style')} value={t('items.maintenance.banner')} />
          <DashRow label={t('items.maintenance.audience')} value={t('items.maintenance.audienceValue')} changed />
          <DashRow label={t('items.maintenance.window')} value={range} />
        </DashCard>
      ),
      phone: (
        <Phone
          appName={appName}
          top={
            <div className="mx-3 mt-1 flex gap-2 rounded-[12px] bg-warn-bg px-3 py-2.5 text-[11px] leading-snug text-warn-fg">
              <span className="font-bold">!</span>
              <span>{t('items.maintenance.bannerText', { range })}</span>
              <span className="ml-auto font-bold">×</span>
            </div>
          }
        />
      ),
    },
    feedback: {
      dash: (
        <DashCard title={t('items.feedback.card')}>
          <div className="flex gap-3">
            <div className="flex h-[92px] w-[52px] shrink-0 flex-col gap-1 rounded-[8px] border border-line bg-surface-2 p-1.5" title={t('items.feedback.screenshot')}>
              <div className="h-1.5 w-3/4 rounded-full bg-line-strong/60" />
              <div className="h-1.5 w-full rounded-full bg-line" />
              <div className="mt-auto h-3 rounded-[4px] border border-dashed border-danger-dot" />
            </div>
            <div className="flex min-w-0 flex-col gap-1.5">
              <span className="self-start rounded-full bg-danger-bg px-2 py-0.5 text-meta font-bold text-danger-fg">{t('items.feedback.kind')}</span>
              <span className="text-label font-semibold text-ink">{t('items.feedback.report')}</span>
              <span className="text-meta text-muted">{t('items.feedback.device')}</span>
            </div>
          </div>
          <div className="rounded-[10px] border border-accent-line bg-accent-wash px-3 py-2 text-label text-ink">{t('items.feedback.reply')}</div>
          <DashButton>{t('items.feedback.send')}</DashButton>
        </DashCard>
      ),
      phone: (
        <Phone
          appName={t('items.feedback.screen')}
          app={
            <div className="flex flex-col gap-2 px-3 pt-2 text-[11px] leading-snug">
              <div className="ml-6 rounded-[14px] rounded-br-[4px] bg-surface-2 px-3 py-2 text-ink">
                <div className="mb-0.5 text-[9px] font-bold text-muted">{t('items.feedback.you')}</div>
                {t('items.feedback.report')}
              </div>
              <div className="mr-6 rounded-[14px] rounded-bl-[4px] bg-accent px-3 py-2 text-on-accent">
                <div className="mb-0.5 text-[9px] font-bold opacity-80">{t('items.feedback.team')}</div>
                {t('items.feedback.reply')}
              </div>
            </div>
          }
        />
      ),
    },
    reminder: {
      dash: (
        <DashCard title={t('items.reminder.card')}>
          <DashRow label={t('items.reminder.audience')} value={t('items.reminder.below', { version: '2.4.0' })} changed />
          <div className="flex flex-col gap-1 text-label">
            <span className="text-muted">{t('items.reminder.message')}</span>
            <span className="rounded-[10px] border border-line bg-surface-2 px-3 py-2 text-ink">{t('items.reminder.push')}</span>
          </div>
          <DashButton>{t('items.reminder.send')}</DashButton>
        </DashCard>
      ),
      phone: (
        <Phone
          appName={appName}
          lock={
            <div className="flex gap-2 rounded-[16px] bg-surface/85 p-2.5 text-[10.5px] leading-snug text-ink backdrop-blur">
              <span className="size-7 shrink-0 rounded-[8px] bg-accent" />
              <div className="flex min-w-0 flex-col">
                <span className="flex justify-between gap-2 font-bold">
                  {appName}
                  <span className="font-normal text-muted">{t('items.reminder.now')}</span>
                </span>
                <span>{t('items.reminder.push')}</span>
              </div>
            </div>
          }
        />
      ),
    },
  };

  return (
    <ExampleTabs label={t('tabsLabel')} tabs={EXAMPLES.map((e) => t(`items.${e}.tab`))}>
      {EXAMPLES.map((e) => (
        <div key={e} className="grid grid-cols-[minmax(0,1fr)] items-center gap-8 lg:grid-cols-[minmax(0,0.7fr)_minmax(0,1.3fr)]">
          <div className="flex flex-col gap-5">
            <h3 className="text-[22px] leading-tight font-extrabold tracking-title text-ink">{t(`items.${e}.situation`)}</h3>
            <dl className="flex flex-col gap-4">
              <div className="flex flex-col gap-1">
                <dt className="text-meta font-bold tracking-[0.08em] text-accent-text uppercase">{t('inDashboard')}</dt>
                <dd className="text-body text-body-2">{t(`items.${e}.action`)}</dd>
              </div>
              <div className="flex flex-col gap-1">
                <dt className="text-meta font-bold tracking-[0.08em] text-accent-text uppercase">{t('inApp')}</dt>
                <dd className="text-body text-body-2">{t(`items.${e}.result`)}</dd>
              </div>
            </dl>
          </div>
          <div className="bg-brand-wash flex flex-col items-center gap-4 rounded-[24px] border border-line p-5 sm:flex-row sm:p-7">
            <div className="w-full max-w-[360px] sm:flex-1" aria-hidden>{visuals[e].dash}</div>
            <span aria-hidden className="text-[22px] font-bold text-accent-text max-sm:rotate-90">→</span>
            {visuals[e].phone}
          </div>
        </div>
      ))}
    </ExampleTabs>
  );
}
