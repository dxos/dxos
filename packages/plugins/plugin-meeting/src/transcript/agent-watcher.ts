//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Agent from '@dxos/compute/Agent';
import * as Trajectory from '@dxos/compute/Trajectory';
import { Database, Feed, Filter, Obj, Query } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { log } from '@dxos/log';
import { Message } from '@dxos/types';

import { type Meeting } from '#types';

import * as MeetingSession from '../process/MeetingSession.ts';
import * as AgentActivity from './AgentActivity.ts';

export type AgentWatcherOptions = {
  /** Called once per turn handed to the agent of a watched meeting while it is watched: the agent started working. */
  onWorking?: (meeting: Meeting.Meeting, prompt: Trajectory.Event) => void;
  /** Called once per reply the agent writes to a watched meeting while it is watched. */
  onReply?: (meeting: Meeting.Meeting, message: Message.Message) => void;
  /**
   * Called with every reply the agent wrote to a watched meeting, old or new, each time its transcript changes, so a
   * meeting watched again can settle the turns answered while it was not; nothing is announced from it.
   */
  onReplies?: (meeting: Meeting.Meeting, messages: readonly Message.Message[]) => void;
  /** The clock an item's age is measured against; a test sets it. */
  now?: () => number;
};

/**
 * Announces what the agent does in the meetings it is told to watch, by reading ECHO: the turn is taken and the reply
 * written wherever the agent's session runs (this device or EDGE), and both reach this device only as feed items. A
 * turn is the prompt queued in the meeting's agent session feed; a reply is a line of the meeting's transcript feed.
 */
export class AgentWatcher {
  readonly #onWorking: AgentWatcherOptions['onWorking'];
  readonly #onReply: AgentWatcherOptions['onReply'];
  readonly #onReplies: AgentWatcherOptions['onReplies'];
  readonly #now: () => number;
  /** The watched meetings by id, each with the disposer of its subscriptions. */
  readonly #watched = new Map<string, () => void>();
  /** Kept across meetings, so a meeting watched again never announces an item twice. */
  readonly #seen = new Set<string>();

  constructor({ onWorking, onReply, onReplies, now = Date.now }: AgentWatcherOptions) {
    this.#onWorking = onWorking;
    this.#onReply = onReply;
    this.#onReplies = onReplies;
    this.#now = now;
  }

  /** Watches exactly `meetings`: one no longer listed is dropped, and a new one announces only what happens from now on. */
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
    const db = Obj.getDatabase(meeting);
    if (!db) {
      return () => {};
    }
    const options = { since: this.#now(), seen: this.#seen };
    const disposers: (() => void)[] = [];
    let disposed = false;
    /** Runs `subscribe` unless the watch ended while its feed was loading, and keeps what it returns for the end. */
    const attach = (subscribe: () => () => void) => {
      if (!disposed) {
        disposers.push(subscribe());
      }
    };

    const watchReplies = async () => {
      const transcript = await meeting.transcript.load();
      const feed = await transcript.feed.load();
      attach(() => {
        const result = db.query(Query.select(Filter.type(Message.Message)).from(feed));
        return result.subscribe(
          () => {
            for (const message of AgentActivity.selectReplies(result.results, options)) {
              this.#seen.add(message.id);
              this.#onReply?.(meeting, message);
            }
            // After the announced replies have settled their own turns, so one is not taken for an older reply's.
            this.#onReplies?.(meeting, result.results.filter(AgentActivity.isAgentReply));
          },
          { fire: true },
        );
      });
    };

    /** The session whose feed is followed; it is made on the meeting's first hand-off, so usually after the watch began. */
    let followed: string | undefined;
    let unfollow: (() => void) | undefined;
    const watchSession = async (session: Agent.Session) => {
      const feed = await session.feed.load();
      // Every branch: the session's feed is not indexed, and a prompt sent into a thread is queued on that thread's.
      const result = await EffectEx.runAndForwardErrors(
        Feed.walk(feed, Filter.type(Trajectory.Event), { branch: 'all' }).pipe(Effect.provide(Database.layer(db))),
      );
      // Another session was chosen, or the watch ended, while this one's feed loaded.
      if (disposed || followed !== session.id || unfollow) {
        return;
      }
      unfollow = result.subscribe(
        () => {
          for (const prompt of AgentActivity.selectHandOffs(result.results, options)) {
            this.#seen.add(prompt.id);
            this.#onWorking?.(meeting, prompt);
          }
        },
        { fire: true },
      );
    };
    const sessions = db.query(
      Query.select(Filter.foreignKeys(Agent.Session, [{ source: MeetingSession.SESSION_KEY_SOURCE, id: meeting.id }])),
    );
    disposers.push(
      sessions.subscribe(
        () => {
          // The oldest, as the participant process picks it when two devices each made one.
          const session = sessions.results.toSorted((left, right) => left.id.localeCompare(right.id)).at(0);
          if (session?.id === followed) {
            return;
          }
          // The hand-offs go to whichever session is the oldest now, so a session that replaces it is followed instead.
          followed = session?.id;
          unfollow?.();
          unfollow = undefined;
          if (session) {
            void watchSession(session).catch((error) => log.catch(error));
          }
        },
        { fire: true },
      ),
    );

    void watchReplies().catch((error) => log.catch(error));
    return () => {
      disposed = true;
      unfollow?.();
      disposers.forEach((dispose) => dispose());
    };
  }
}
