/** The agent model both configs use: this Mac's Codex login, else Vercel AI Gateway (see README). */
import { gateway } from 'ai';
import { chatgpt } from 'e2e/oauth/chatgpt';
import { AGENT_SOURCE } from './env.ts';

export const agentModel =
  AGENT_SOURCE === 'codex'
    ? chatgpt(process.env.E2E_MODEL ?? 'gpt-6-luna')
    : AGENT_SOURCE === 'gateway'
      ? gateway(process.env.E2E_MODEL ?? 'anthropic/claude-haiku-5-5')
      : undefined;

/** The Codex access token scripts/run.mjs hands over, to register as a secret. */
export const codexAccess = (() => {
  try {
    return JSON.parse(process.env.E2E_OAUTH_CREDENTIALS ?? '{}').openai?.access as string | undefined;
  } catch {
    return undefined;
  }
})();

/** Values every report, log and trace must redact. */
export function secretsOf(values: Record<string, string | undefined>): Record<string, string> {
  return Object.fromEntries(Object.entries(values).filter((e): e is [string, string] => typeof e[1] === 'string' && e[1].length >= 6));
}
