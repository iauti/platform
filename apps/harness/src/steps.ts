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
  let status: string | undefined;
  if (step.draft) {
    const { screenshot: wantShot, ...draft } = step.draft;
    const shot = wantShot ? await screenshot() : null;
    status = statusOf(await ops.feedback.submit({ ...draft, ...(shot ? { attachments: [shot] } : {}) }));
  }
  const pending = ops.feedback.pending$.get();
  const requests = session.transport.log$.get().length;
  const want = step.expect;
  const ok =
    (want.status === undefined || want.status === status) &&
    want.pending === pending &&
    (want.requests === undefined || want.requests === requests);
  return { ok, ...(status ? { status } : {}), pending, requests };
}

export function describeStep(step: FeedbackStep): string {
  const parts: string[] = [];
  if (step.transport) parts.push(`endpoint → ${step.transport}`);
  if (step.advanceMinutes) parts.push(`skip ${step.advanceMinutes} min`);
  if (step.flush) parts.push('flush');
  if (step.draft)
    parts.push(
      `send ${step.draft.kind ?? 'bug'} "${step.draft.message.length > 24 ? `${step.draft.message.slice(0, 24)}…` : step.draft.message}"` +
        (step.draft.email ? ` <${step.draft.email}>` : '') +
        (step.draft.screenshot ? ' + screenshot' : ''),
    );
  const e = step.expect;
  return `${parts.join(', ')} ⇒ ${e.status ? `${e.status}, ` : ''}pending ${e.pending}${e.requests !== undefined ? `, requests ${e.requests}` : ''}`;
}
