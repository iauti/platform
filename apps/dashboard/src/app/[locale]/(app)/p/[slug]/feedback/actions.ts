'use server';
import { getTranslations } from 'next-intl/server';
import { revalidateLocalized } from '@/i18n/server';
import { supabaseServer } from '@/lib/supabase/server';
import { isStatus } from '@/lib/reports';

export type ReplyState = { error: string | null; sent: number };

const MAX_REPLY = 8000;

export async function sendReply(prev: ReplyState, form: FormData): Promise<ReplyState> {
  const project = String(form.get('project') ?? '');
  const report = String(form.get('report') ?? '');
  const slug = String(form.get('slug') ?? '');
  // Form posts turn newlines into CRLF; store the Markdown with plain \n.
  const body = String(form.get('body') ?? '').replace(/\r\n?/g, '\n').trim();
  if (!body || body.length > MAX_REPLY) {
    const t = await getTranslations('Feedback');
    return { ...prev, error: body ? t('reply.tooLong', { max: MAX_REPLY }) : t('reply.empty') };
  }
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc('reply', { p_project: project, p_report: report, p_body: body });
  if (error) return { ...prev, error: error.message };
  revalidateLocalized(`/p/${slug}/feedback`, 'layout');
  return { error: null, sent: prev.sent + 1 };
}

export async function setStatus(form: FormData) {
  const project = String(form.get('project') ?? '');
  const report = String(form.get('report') ?? '');
  const slug = String(form.get('slug') ?? '');
  const status = form.get('status');
  if (!isStatus(status)) return;
  const supabase = await supabaseServer();
  const { error } = await supabase.from('reports').update({ status }).eq('project_id', project).eq('id', report);
  if (error) throw new Error(error.message);
  revalidateLocalized(`/p/${slug}`, 'layout');
}
