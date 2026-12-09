//
// Copyright 2026 DXOS.org
//

import * as Context from 'effect/Context';

import { Event, synchronized } from '@dxos/async';
import { log } from '@dxos/log';

import { type ConnectRealtimeKit, type RealtimeKitMeeting, connectRealtimeKit } from './realtime-kit.ts';

/** The device's one RealtimeKit client SDK session, shared by everything that reads a call on this device. */
export interface RealtimeKitSessionApi {
  /** The joined meeting, if any. */
  readonly meeting: RealtimeKitMeeting | undefined;
  /** Fires with the joined meeting after each join, and with `undefined` after a leave. */
  readonly changed: Event<RealtimeKitMeeting | undefined>;
  /** Joins the meeting the participant token is for, leaving the current one first. */
  join(authToken: string): Promise<RealtimeKitMeeting>;
  /** Leaves the joined meeting, if any. */
  leave(): Promise<void>;
}

export class RealtimeKitSessionImpl implements RealtimeKitSessionApi {
  readonly changed = new Event<RealtimeKitMeeting | undefined>();
  #meeting?: RealtimeKitMeeting;
  #unsubscribeRoomLeft?: () => void;

  constructor(private readonly _connect: ConnectRealtimeKit = connectRealtimeKit) {}

  get meeting(): RealtimeKitMeeting | undefined {
    return this.#meeting;
  }

  // Serialized with `leave`, so a device is never in two meetings at once.
  @synchronized
  async join(authToken: string): Promise<RealtimeKitMeeting> {
    await this.#leave();
    const meeting = await this._connect(authToken);
    this.#meeting = meeting;
    // RealtimeKit can end the session on its own (kicked, ended, disconnected); the device is then in no meeting.
    // Returns the leave, so a caller that awaits the callback (a test) sees it done.
    this.#unsubscribeRoomLeft = meeting.onRoomLeft(() => this._leaveMeeting(meeting));
    this.changed.emit(meeting);
    return meeting;
  }

  @synchronized
  async leave(): Promise<void> {
    await this.#leave();
  }

  /** Leaves `meeting` if it is still the current one once the lock is held; a join queued first may have replaced it. */
  @synchronized
  private async _leaveMeeting(meeting: RealtimeKitMeeting): Promise<void> {
    if (this.#meeting === meeting) {
      await this.#leave();
    }
  }

  async #leave(): Promise<void> {
    const meeting = this.#meeting;
    if (!meeting) {
      return;
    }
    this.#unsubscribeRoomLeft?.();
    this.#unsubscribeRoomLeft = undefined;
    this.#meeting = undefined;
    try {
      await meeting.leave();
    } catch (error) {
      // A meeting that is already gone cannot be left; the device is out of it either way.
      log.catch(error);
    } finally {
      this.changed.emit(undefined);
    }
  }
}

/** The device's one RealtimeKit SDK session; browser only, so a plain tag rather than a contract. */
export const RealtimeKitSession = Context.Service<RealtimeKitSessionApi>('@dxos/av/RealtimeKitSession');
