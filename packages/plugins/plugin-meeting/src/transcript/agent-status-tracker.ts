//
// Copyright 2026 DXOS.org
//

import type * as Trajectory from '@dxos/compute/Trajectory';
import { type Message } from '@dxos/types';

import * as AgentStatus from './AgentStatus.ts';

export type AgentStatusTrackerOptions = {
  /** Called when what the agent is doing changes. */
  onChange: (status: AgentStatus.Status) => void;
  now?: () => number;
};

/**
 * What the agent is doing in the call this device is in, from the two things an `AgentWatcher` announces: working from
 * a hand-off until its reply, and listening otherwise. A turn with no reply stops counting on a timer, so a hand-off
 * that failed does not leave the agent working for ever.
 */
export class AgentStatusTracker {
  readonly #onChange: AgentStatusTrackerOptions['onChange'];
  readonly #now: () => number;
  #state = AgentStatus.initial;
  #status: AgentStatus.Status = AgentStatus.status(AgentStatus.initial);
  #timer: ReturnType<typeof setTimeout> | undefined;

  constructor({ onChange, now = Date.now }: AgentStatusTrackerOptions) {
    this.#onChange = onChange;
    this.#now = now;
  }

  get status(): AgentStatus.Status {
    return this.#status;
  }

  handOff(prompt: Trajectory.Event): void {
    this.#update(AgentStatus.handOff(this.#state, prompt, this.#now()));
  }

  reply(message: Message.Message): void {
    this.#update(AgentStatus.reply(this.#state, message));
  }

  /** Forgets every turn: the call was left, and the next one starts with the agent listening. */
  reset(): void {
    this.#update(AgentStatus.initial);
  }

  #update(state: AgentStatus.State): void {
    this.#state = AgentStatus.expire(state, this.#now());
    clearTimeout(this.#timer);
    const expiry = AgentStatus.nextExpiry(this.#state);
    this.#timer = expiry === undefined ? undefined : setTimeout(() => this.#update(this.#state), expiry - this.#now());
    const status = AgentStatus.status(this.#state);
    if (status !== this.#status) {
      this.#status = status;
      this.#onChange(status);
    }
  }
}
