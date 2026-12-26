// Generated from packages/push/src/store.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/** The push store port: what the `push` edge function needs from the database (ops_api). */
import type { Audience, DeliveryResult, Provider, PushMessage, Recipient, Via } from './types.ts';

export interface StoredProvider {
  provider: Provider;
  /** Sealed (encryptSecret); only the edge function holds the key. */
  secret: string;
  summary: Record<string, unknown>;
}

export interface CreateSendInput {
  /** The owner sending by hand; null for automatic reminders. */
  userId: string | null;
  projectId: string;
  idempotencyKey: string;
  kind: 'manual' | 'auto';
  via: Via;
  audience: Audience;
  message: PushMessage;
}

export interface SendRow {
  id: string;
  /** False: a send with this key existed already; nothing new is created. */
  created: boolean;
  status: 'sending' | 'done' | 'failed';
  matched: number;
}

export interface SendContextRow {
  projectId: string;
  projectSlug: string;
  via: Via;
  platform: string;
  message: PushMessage;
}

export interface AutoCandidate {
  projectId: string;
  platform: string;
  kind: 'new_version' | 'below_minimum';
  version: string;
  /** The platform's update message from the manifest (may be missing). */
  message: unknown;
}

export interface PushStore {
  saveProvider(userId: string, projectId: string, provider: Provider, sealed: string, summary: Record<string, unknown>): Promise<void>;
  providers(projectId: string): Promise<StoredProvider[]>;
  createSend(input: CreateSendInput): Promise<SendRow>;
  sendContext(sendId: string): Promise<SendContextRow | null>;
  /** Takes up to `limit` installs (the weekly cap is applied by the database). */
  claim(sendId: string, limit: number): Promise<Recipient[]>;
  record(sendId: string, results: DeliveryResult[]): Promise<void>;
  finish(sendId: string, status: 'done' | 'failed', error?: string): Promise<void>;
  autoCandidates(): Promise<AutoCandidate[]>;
}

/** A refusal from the database, by its SQLSTATE (PT402 plan, PT403 not an owner, PT409 no provider, 22023 bad input). */
export class PushError extends Error {
  constructor(
    readonly code: string,
    readonly reason?: string,
  ) {
    super(`push: ${code}`);
    this.name = 'PushError';
  }
}
