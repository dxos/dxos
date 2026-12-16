//
// Copyright 2026 DXOS.org
//

import { type Bitcoin } from '#types';

import { SATS_PER_BTC } from '../constants.ts';

/** One ledger row a chain transaction makes for an account: what it received, what it sent, the fee it paid. */
export type Movement = {
  readonly kind: 'deposit' | 'withdrawal' | 'fee';
  readonly txid: string;
  /** ISO date-time of the block. */
  readonly date: string;
  /** Signed, in BTC: positive into the account, negative out of it. */
  readonly quantity: number;
  /** The first foreign address on the other side, when there is one. */
  readonly counterparty?: string;
};

/** Satoshis as BTC, rounded to the satoshi so float error never shows. */
export const toBtc = (sats: number): number => Number((sats / SATS_PER_BTC).toFixed(8));

const sum = (outputs: readonly (Bitcoin.EsploraOutput | null | undefined)[]): number =>
  outputs.reduce((total, output) => total + (output?.value ?? 0), 0);

/**
 * The movements a transaction makes for an account holding `own` addresses, from the account's perspective. What its
 * inputs spent and its outputs received net to one deposit or withdrawal; a fee row is added when every input was the
 * account's, since only then did the account pay it. A transfer between the account's own addresses nets to its fee
 * alone, so it is not counted as money leaving and arriving.
 */
export const movementsOf = (transaction: Bitcoin.EsploraTransaction, own: ReadonlySet<string>): Movement[] => {
  const isOwn = (output: Bitcoin.EsploraOutput | null | undefined) =>
    output?.scriptpubkey_address !== undefined && own.has(output.scriptpubkey_address);
  const spent = sum(transaction.vin.map((input) => input.prevout).filter(isOwn));
  const received = sum(transaction.vout.filter(isOwn));
  if (spent === 0 && received === 0) {
    return [];
  }

  const paidFee = spent > 0 && transaction.vin.every((input) => isOwn(input.prevout));
  const fee = paidFee ? transaction.fee : 0;
  const net = received - spent + fee;
  const date = new Date((transaction.status.block_time ?? 0) * 1000).toISOString();
  const movements: Movement[] = [];
  if (net !== 0) {
    const counterparty =
      net > 0
        ? transaction.vin.find((input) => input.prevout && !isOwn(input.prevout))?.prevout?.scriptpubkey_address
        : transaction.vout.find((output) => !isOwn(output))?.scriptpubkey_address;
    movements.push({
      kind: net > 0 ? 'deposit' : 'withdrawal',
      txid: transaction.txid,
      date,
      quantity: toBtc(net),
      ...(counterparty ? { counterparty } : {}),
    });
  }
  if (fee > 0) {
    movements.push({ kind: 'fee', txid: transaction.txid, date, quantity: -toBtc(fee) });
  }
  return movements;
};
