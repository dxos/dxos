//
// Copyright 2026 DXOS.org
//

/**
 * What a bank notification reports. The names and signs match `Finance.TransactionKind` in plugin-finance, which this
 * core package cannot depend on, so a parsed kind passes to the finance operations unchanged.
 */
export type TransactionKind = 'deposit' | 'withdrawal' | 'transfer' | 'payment' | 'refund';

/** The kind of account a notification names; matches `Finance.AccountKind`. */
export type AccountKind = 'brokerage' | 'checking' | 'savings' | 'credit-card' | 'other';

/** Money moved between accounts by bank transfer, in and out; card payments, refunds and cash withdrawals are retail. */
export const TRANSFER_KINDS: readonly TransactionKind[] = ['deposit', 'transfer'];

/** Signs a magnitude by kind: money in is positive, money out negative. */
export const signedAmount = (kind: TransactionKind, magnitude: number): number => {
  const value = Math.abs(magnitude);
  switch (kind) {
    case 'withdrawal':
    case 'payment':
    case 'transfer':
      return -value;
    case 'deposit':
    case 'refund':
      return value;
  }
};

/** The account a transaction belongs to, shaped as `FinanceOperation.AccountInput`. */
export type AccountInput = {
  readonly name: string;
  readonly institution: string;
  readonly number?: string;
  readonly currency?: string;
  readonly kind?: AccountKind;
};

/** One transaction, shaped as `FinanceOperation.TransactionInput`; `id` makes a re-import add nothing. */
export type TransactionInput = {
  readonly kind: TransactionKind;
  readonly date: string;
  readonly amount: number;
  readonly currency: string;
  readonly counterparty?: string;
  readonly description?: string;
  readonly id?: string;
};
