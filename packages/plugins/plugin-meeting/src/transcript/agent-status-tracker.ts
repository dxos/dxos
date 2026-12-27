//
// Copyright 2026 DXOS.org
//

import type * as Trajectory from '@dxos/compute/Trajectory';

import type * as AgentActivity from './AgentActivity.ts';
import * as AgentStatus from './AgentStatus.ts';

export type AgentStatusTrackerOptions = {
  /** Called when what the agent is doing changes. */
  onChange: (status: AgentStatus.Status) => void;
  now?: () => number;
};

/**
 * What the agent is doing in the meeting this device's call is for, from the two things an `AgentWatcher` announces:
 * working from a hand-off until its reply, and listening otherwise. Turns are kept by meeting, so the call moving to
 * another meeting and back neither shows one meeting's turn on the other nor loses it. A turn with no reply stops
 * counting on a timer, so a hand-off that failed does not leave the agent working for ever.
 */
export class AgentStatusTracker {
  readonly #onChange: AgentStatusTrackerOptions['onChange'];
  readonly #now: () => number;
  /** By meeting id; a meeting with nothing pending has no entry. */
  readonly #states = new Map<string, AgentStatus.State>();
  #selected: string | undefined;
  #status: AgentStatus.Status = AgentStatus.status(AgentStatus.initial);
  #timer: ReturnType<typeof setTimeout> | undefined;

  constructor({ onChange, now = Date.now }: AgentStatusTrackerOptions) {
    this.#onChange = onChange;
    this.#now = now;
  }

  /** What the agent is doing in the selected meeting; listening when none is selected. */
  get status(): AgentStatus.Status {
    return this.#status;
  }

  /** Names the meeting whose status is reported: the one the device's call is for, if it is in one. */
  select(meetingId: string | undefined): void {
    this.#selected = meetingId;
    this.#refresh();
  }

  handOff(meetingId: string, prompt: Trajectory.Event): void {
    this.#states.set(meetingId, AgentStatus.handOff(this.#state(meetingId), prompt, this.#now()));
    this.#refresh();
  }

  reply(meetingId: string, reply: AgentActivity.Reply): void {
    this.#states.set(meetingId, AgentStatus.reply(this.#state(meetingId), reply));
    this.#refresh();
  }

  /** Drops the meeting's turns that the agent's replies in its transcript already answer; plays and shows nothing. */
  settle(meetingId: string, replies: readonly AgentActivity.Reply[]): void {
    const state = this.#states.get(meetingId);
    if (state) {
      this.#states.set(meetingId, AgentStatus.settle(state, replies));
      this.#refresh();
    }
  }

  /** Forgets every turn of every meeting: the call was left, and the next one starts with the agent listening. */
  reset(): void {
    this.#states.clear();
    this.#refresh();
  }

  #state(meetingId: string): AgentStatus.State {
    return this.#states.get(meetingId) ?? AgentStatus.initial;
  }

  #refresh(): void {
    const now = this.#now();
    for (const [meetingId, state] of this.#states) {
      const current = AgentStatus.expire(state, now);
      if (current.turns.length === 0 && current.answered.length === 0 && current.unattributed.length === 0) {
        this.#states.delete(meetingId);
      } else {
        this.#states.set(meetingId, current);
      }
    }
    clearTimeout(this.#timer);
    const expiries = [...this.#states.values()].flatMap((state) => AgentStatus.nextExpiry(state) ?? []);
    this.#timer = expiries.length > 0 ? setTimeout(() => this.#refresh(), Math.min(...expiries) - now) : undefined;
    const status = AgentStatus.status(this.#selected === undefined ? AgentStatus.initial : this.#state(this.#selected));
    if (status !== this.#status) {
      this.#status = status;
      this.#onChange(status);
    }
  }
}
