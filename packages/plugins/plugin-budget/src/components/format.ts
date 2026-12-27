//
// Copyright 2026 DXOS.org
//

const cents = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 });
const mills = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumSignificantDigits: 2 });

/** USD to the cent, except below a cent, where a call priced in fractions of one would read as `$0.00`. */
export const formatUsd = (usd: number): string => (usd > 0 && usd < 0.01 ? mills.format(usd) : cents.format(usd));
