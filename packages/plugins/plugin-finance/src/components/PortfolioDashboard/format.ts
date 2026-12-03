//
// Copyright 2026 DXOS.org
//

/** Shown in place of an amount in privacy mode. */
export const MASK = '•••';

/** Formats amounts in one display currency, converting from base. */
export type MoneyFormat = {
  readonly currency: string;
  /** Base-currency amount → display-currency amount. */
  readonly convert: (base: number) => number;
  readonly format: (base: number, options?: { readonly signed?: boolean; readonly compact?: boolean }) => string;
};

/** A money formatter for `currency`, converting base amounts at `rate` (base per display unit). */
export const moneyFormat = (currency: string, rate: number): MoneyFormat => {
  const convert = (base: number) => base / rate;
  return {
    currency,
    convert,
    format: (base, { signed = false, compact = false } = {}) => {
      const value = convert(base);
      try {
        return new Intl.NumberFormat(undefined, {
          style: 'currency',
          currency,
          maximumFractionDigits: compact || Math.abs(value) >= 1000 ? 0 : 2,
          notation: compact ? 'compact' : 'standard',
          signDisplay: signed ? 'exceptZero' : 'auto',
        }).format(value);
      } catch {
        // An unknown currency code formats as a plain number with its code.
        return `${Math.round(value).toLocaleString()} ${currency}`;
      }
    },
  };
};

/** A ratio as a percentage, e.g. `0.1234` → `+12.3%`. */
export const percent = (value: number | undefined, { signed = true }: { signed?: boolean } = {}): string =>
  value === undefined || !Number.isFinite(value)
    ? '—'
    : new Intl.NumberFormat(undefined, {
        style: 'percent',
        maximumFractionDigits: 1,
        minimumFractionDigits: 1,
        signDisplay: signed ? 'exceptZero' : 'auto',
      }).format(value);
