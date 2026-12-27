/** Runs a scenario's scripted feedback steps through the SDK: the app's "Run steps" and the tests. */
import type { Attachment } from '@iauti/platform';
import type { HarnessOps, Session } from './client';
import { statusOf } from './scenarios/expected';
import type { FeedbackStep } from './scenarios/types';

export interface StepResult {
  ok: boolean;
  status?: string;
  pending: number;
  requests: number;
  raised?: boolean;
  prompt: string | null;
  /** An error message turned up in a request body. */
  leaked?: boolean;
}

export async function runStep(
  ops: HarnessOps,
  session: Session,
  step: FeedbackStep,
  screenshot: () => Promise<Attachment | null>,
): Promise<StepResult> {
  if (step.transport) session.transport.setMode(step.transport);
  if (step.advanceMinutes) session.advance(step.advanceMinutes);
  if (step.flush) await ops.feedback.flush();
  if (step.dismiss) ops.feedback.dismissPrompt();
  let raised: boolean | undefined;
  if (step.error) {
    const error = new Error(step.error.message);
    error.name = step.error.name;
    raised = ops.feedback.reportError(error, step.error.eventId ? { eventId: step.error.eventId } : {});
    session.errorMessages.push(step.error.message);
  }
  let status: string | undefined;
  if (step.draft) {
    const { screenshot: wantShot, ...draft } = step.draft;
    const shot = wantShot ? await screenshot() : null;
    status = statusOf(await ops.feedback.submit({ ...draft, ...(shot ? { attachments: [shot] } : {}) }));
  }
  const pending = ops.feedback.pending$.get();
  const log = session.transport.log$.get();
  const requests = log.length;
  const prompt = ops.feedback.prompt$.get()?.trigger ?? null;
  const last = log[log.length - 1];
  const leaked = log.some((e) => session.errorMessages.some((m) => e.body.includes(m)));
  const want = step.expect;
  const ok =
    (want.status === undefined || want.status === status) &&
    want.pending === pending &&
    (want.requests === undefined || want.requests === requests) &&
    (want.raised === undefined || want.raised === raised) &&
    (want.prompt === undefined || want.prompt === prompt) &&
    Object.entries(want.context ?? {}).every(([k, v]) => (last?.context[k] ?? null) === v) &&
    !leaked;
  return { ok, ...(status ? { status } : {}), pending, requests, ...(raised !== undefined ? { raised } : {}), prompt, ...(leaked ? { leaked } : {}) };
}

export function describeStep(step: FeedbackStep): string {
  const parts: string[] = [];
  if (step.transport) parts.push(`endpoint → ${step.transport}`);
  if (step.advanceMinutes) parts.push(`skip ${step.advanceMinutes} min`);
  if (step.flush) parts.push('flush');
  if (step.dismiss) parts.push('dismiss prompt');
  if (step.error) parts.push(`error ${step.error.name}${step.error.eventId ? ` (${step.error.eventId})` : ''}`);
  if (step.draft)
    parts.push(
      `send ${step.draft.kind ?? 'bug'} "${step.draft.message.length > 24 ? `${step.draft.message.slice(0, 24)}…` : step.draft.message}"` +
        (step.draft.email ? ` <${step.draft.email}>` : '') +
        (step.draft.screenshot ? ' + screenshot' : ''),
    );
  const e = step.expect;
  const extra = [
    ...(e.raised !== undefined ? [e.raised ? 'prompted' : 'not prompted'] : []),
    ...(e.prompt !== undefined ? [`prompt ${e.prompt ?? 'none'}`] : []),
    ...Object.entries(e.context ?? {}).map(([k, v]) => `${k} ${v ?? '—'}`),
  ];
  return `${parts.join(', ')} ⇒ ${e.status ? `${e.status}, ` : ''}pending ${e.pending}${e.requests !== undefined ? `, requests ${e.requests}` : ''}${extra.length ? `, ${extra.join(', ')}` : ''}`;
}
