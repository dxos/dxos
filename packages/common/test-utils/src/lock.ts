//
// Copyright 2022 DXOS.org
//

import { Trigger } from '@dxos/async';

// Copied from @dxos/async.
export class Lock {
  private _lastPromise = Promise.resolve();

  async executeSynchronized<T>(fun: () => Promise<T>): Promise<T> {
    const prevPromise = this._lastPromise;
    const done = new Trigger();
    this._lastPromise = done.wait();

    await prevPromise;
    try {
      const value = await fun();
      return value;
    } finally {
      done.wake();
    }
  }
}
