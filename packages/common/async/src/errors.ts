//
// Copyright 2020 DXOS.org
//

// TODO(burdon): Move to debug.
//  Use: https://nodejs.org/api/errors.html
export const toError = (err: any) => (err === undefined || typeof err === 'string' ? new Error(err) : err);

export class TimeoutError extends Error {
  constructor(timeout?: number, label?: string) {
    super(timeout ? `Timeout [${timeout.toLocaleString()}ms]${label === undefined ? '' : `: ${label}`}` : 'Timeout');
  }
}
