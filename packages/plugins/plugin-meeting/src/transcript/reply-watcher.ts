//
// Copyright 2026 DXOS.org
//

import { Filter, Obj, Query } from '@dxos/echo';
import { log } from '@dxos/log';
import { Message } from '@dxos/types';

import { type Meeting } from '#types';

import * as AgentReply from './AgentReply.ts';

export type ReplyWatcherOptions = {
  /** Called once per reply the agent writes to a watched meeting while it is watched. */
  onReply: (meeting: Meeting.Meeting, message: Message.Message) => void;
  /** The clock a reply's age is measured against; a test sets it. */
  now?: () => number;
};

/**
 * Announces the agent's replies in the meetings it is told to watch, by reading their transcript feeds: the reply is
 * written wherever the agent's session runs (this device or EDGE) and reaches this device only as a feed message.
 */
export class ReplyWatcher {
  readonly #onReply: ReplyWatcherOptions['onReply'];
  readonly #now: () => number;
  /** The watched meetings by id, each with the disposer of its subscription. */
  readonly #watched = new Map<string, () => void>();
  /** Kept across meetings, so a meeting watched again never announces a reply twice. */
  readonly #seen = new Set<string>();

  constructor({ onReply, now = Date.now }: ReplyWatcherOptions) {
    this.#onReply = onReply;
    this.#now = now;
  }

  /** Watches exactly `meetings`: one no longer listed is dropped, and a new one announces only replies from now on. */
  setMeetings(meetings: readonly Meeting.Meeting[]): void {
    const wanted = new Map(meetings.map((meeting) => [meeting.id, meeting]));
    for (const [id, dispose] of this.#watched) {
      if (!wanted.has(id)) {
        dispose();
        this.#watched.delete(id);
      }
    }
    for (const [id, meeting] of wanted) {
      if (!this.#watched.has(id)) {
        this.#watched.set(id, this.#watch(meeting));
      }
    }
  }

  dispose(): void {
    this.setMeetings([]);
  }

  #watch(meeting: Meeting.Meeting): () => void {
    const since = this.#now();
    let disposed = false;
    let unsubscribe: (() => void) | undefined;
    const subscribe = async () => {
      const db = Obj.getDatabase(meeting);
      if (!db) {
        return;
      }
      const transcript = await meeting.transcript.load();
      const feed = await transcript.feed.load();
      if (disposed) {
        return;
      }
      const result = db.query(Query.select(Filter.type(Message.Message)).from(feed));
      unsubscribe = result.subscribe(
        () => {
          for (const message of AgentReply.select(result.results, { since, seen: this.#seen })) {
            this.#seen.add(message.id);
            this.#onReply(meeting, message);
          }
        },
        { fire: true },
      );
    };
    void subscribe().catch((error) => log.catch(error));
    return () => {
      disposed = true;
      unsubscribe?.();
    };
  }
}
