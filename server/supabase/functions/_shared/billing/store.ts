// Generated from packages/billing/src/store.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/** The billing store port: where accounts and processed webhook events live. */
import type { AccountPatch, BillingAccount } from './account.ts';
import type { WithdrawalClaim, WithdrawalRecord, WithdrawalResult } from './withdrawal.ts';

export interface AccountRef {
  accountId?: string | null;
  customerId?: string | null;
  subscriptionId?: string | null;
}

export interface BillingStore {
  /** The first account matching the ref, tried in order: account id, subscription id, customer id. */
  findAccount(ref: AccountRef): Promise<BillingAccount | null>;
  /** The user's own account, created on first use (every new user starts on Free). */
  accountForUser(userId: string): Promise<BillingAccount>;
  updateAccount(id: string, patch: AccountPatch): Promise<void>;
  /** Whether this webhook event id was applied already. */
  hasProcessed(eventId: string): Promise<boolean>;
  markProcessed(eventId: string, type: string): Promise<void>;
  /**
   * Log an event that names no account we know (ops.billing_events, status unknown_account, with
   * a delivery count). It does not count as processed: a later delivery can still apply it.
   */
  recordUnknown(eventId: string, type: string): Promise<void>;
  /** The account's newest withdrawal (ops.withdrawals), or null. */
  latestWithdrawal(accountId: string): Promise<WithdrawalRecord | null>;
  /**
   * Records a withdrawal as received (pending), once per subscription: a second claim for the
   * same subscription returns the first record unchanged (its receivedAt, name and email).
   */
  claimWithdrawal(claim: WithdrawalClaim): Promise<WithdrawalRecord>;
  /** Marks it completed with the refund; completing a completed one returns it unchanged. */
  completeWithdrawal(id: string, result: WithdrawalResult): Promise<WithdrawalRecord>;
}
