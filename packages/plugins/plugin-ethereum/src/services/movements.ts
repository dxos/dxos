//
// Copyright 2026 DXOS.org
//

import { Ethereum } from '#types';

import { ETH_DECIMALS, ETH_SYMBOL } from '../constants.ts';

/** What a movement moved: ether, or one ERC-20 token by its contract. */
export type Asset = {
  /** Lower-case token contract; absent for ether. */
  readonly contract?: string;
  readonly symbol: string;
  readonly name: string;
  readonly decimals: number;
};

export const ETHER: Asset = { symbol: ETH_SYMBOL, name: 'Ether', decimals: ETH_DECIMALS };

/** One ledger row a chain transaction makes for an account: what it received or sent of one asset, or the fee it paid. */
export type Movement = {
  readonly kind: 'deposit' | 'withdrawal' | 'fee';
  readonly hash: string;
  /** ISO date-time of the block. */
  readonly date: string;
  readonly asset: Asset;
  /** Signed, in the asset's units: positive into the account, negative out of it. */
  readonly quantity: number;
  /** The first foreign address on the other side, when there is one. */
  readonly counterparty?: string;
};

/** A decoded raw event of the feed. */
export type ChainEvent =
  | { readonly kind: 'transaction'; readonly row: Ethereum.ExplorerTransaction }
  | { readonly kind: 'internal'; readonly row: Ethereum.ExplorerInternal }
  | { readonly kind: 'token'; readonly row: Ethereum.ExplorerTokenTransfer };

/**
 * Base units as a number of whole units, rounded at the asset's decimals so float error never shows. Integer arithmetic
 * runs on bigint, since 18-decimal amounts exceed a double's exact range.
 */
export const toUnits = (value: string | bigint, decimals: number): number => {
  const units = typeof value === 'bigint' ? value : BigInt(value || '0');
  const negative = units < 0n;
  const digits = (negative ? -units : units).toString().padStart(decimals + 1, '0');
  const whole = decimals > 0 ? `${digits.slice(0, -decimals)}.${digits.slice(-decimals)}` : digits;
  return (negative ? -1 : 1) * Number(whole);
};

const lower = (value: string | null | undefined): string => (value ?? '').toLowerCase();

/** The asset a token transfer moved, or nothing for a transfer that is not a fungible token (an NFT). */
export const tokenAsset = (row: Ethereum.ExplorerTokenTransfer): Asset | undefined => {
  const decimals = Number(row.tokenDecimal);
  const symbol = row.tokenSymbol?.trim();
  if (row.tokenID !== undefined || !Number.isInteger(decimals) || row.tokenDecimal === '' || !symbol) {
    return undefined;
  }
  return {
    contract: lower(row.contractAddress),
    symbol,
    name: row.tokenName?.trim() || symbol,
    decimals,
  };
};

type Flow = { asset: Asset; delta: bigint; counterparty?: string };

/**
 * The movements one transaction makes for an account holding `own` addresses, from the account's perspective: per asset,
 * what its ether transfers (direct and internal) and token transfers net to, as one deposit or withdrawal; and a fee row
 * when one of its addresses sent the transaction, which pays the fee even when it reverted. A transfer between the
 * account's own addresses nets to its fee alone, so it is not counted as money leaving and arriving.
 */
export const movementsOf = (hash: string, events: readonly ChainEvent[], own: ReadonlySet<string>): Movement[] => {
  const isOwn = (address: string | null | undefined) => own.has(lower(address));
  const flows = new Map<string, Flow>();
  const add = (asset: Asset, from: string, to: string | null | undefined, value: string) => {
    const amount = BigInt(value || '0');
    const delta = (isOwn(to) ? amount : 0n) - (isOwn(from) ? amount : 0n);
    if (amount === 0n || (!isOwn(from) && !isOwn(to))) {
      return;
    }
    const id = asset.contract ?? asset.symbol;
    const flow = flows.get(id) ?? { asset, delta: 0n };
    flow.delta += delta;
    const other = isOwn(to) ? from : to;
    if (flow.counterparty === undefined && other && !isOwn(other)) {
      flow.counterparty = lower(other);
    }
    flows.set(id, flow);
  };

  let fee = 0n;
  let time = 0;
  for (const event of events) {
    time = Math.max(time, Number(event.row.timeStamp));
    switch (event.kind) {
      case 'transaction': {
        const { row } = event;
        if (isOwn(row.from)) {
          fee += BigInt(row.gasUsed || '0') * BigInt(row.gasPrice || '0');
        }
        if (row.isError !== '1') {
          add(ETHER, row.from, row.to, row.value);
        }
        break;
      }
      case 'internal': {
        if (event.row.isError !== '1') {
          add(ETHER, event.row.from, event.row.to, event.row.value);
        }
        break;
      }
      case 'token': {
        const asset = tokenAsset(event.row);
        if (asset) {
          add(asset, event.row.from, event.row.to, event.row.value);
        }
        break;
      }
    }
  }

  const date = new Date(time * 1000).toISOString();
  const movements: Movement[] = [];
  for (const { asset, delta, counterparty } of flows.values()) {
    if (delta !== 0n) {
      movements.push({
        kind: delta > 0n ? 'deposit' : 'withdrawal',
        hash,
        date,
        asset,
        quantity: toUnits(delta, asset.decimals),
        ...(counterparty ? { counterparty } : {}),
      });
    }
  }
  if (fee > 0n) {
    movements.push({ kind: 'fee', hash, date, asset: ETHER, quantity: -toUnits(fee, ETH_DECIMALS) });
  }
  return movements;
};
