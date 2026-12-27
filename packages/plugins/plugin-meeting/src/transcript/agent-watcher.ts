//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Agent from '@dxos/compute/Agent';
import * as Trajectory from '@dxos/compute/Trajectory';
import { Database, Feed, Filter, Obj, Query } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { log } from '@dxos/log';
import { Transcript } from '@dxos/types';

import { type Meeting } from '#types';

import * as MeetingSession from '../process/MeetingSession.ts';
import * as AgentActivity from './AgentActivity.ts';

export type AgentWatcherOptions = {
  /** Called once per turn handed to the agent of a watched meeting while it is watched: the agent started working. */
  onWorking?: (meeting: Meeting.Meeting, prompt: Trajectory.Event) => void;
  /** Called once per reply the agent writes to a watched meeting while it is watched. */
  onReply?: (meeting: Meeting.Meeting, reply: AgentActivity.Reply) => void;
  /**
   * Called once with the agent's replies in a watched meeting that were never announced, oldest first, so a meeting
   * watched again can settle the turns answered while it was not; nothing is announced from them.
   */
  onMissedReplies?: (meeting: Meeting.Meeting, replies: readonly AgentActivity.Reply[]) => void;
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
  readonly #onMissedReplies: AgentWatcherOptions['onMissedReplies'];
  readonly #now: () => number;
  /** The watched meetings by id, each with the disposer of its subscriptions. */
  readonly #watched = new Map<string, () => void>();
  /** Kept across meetings, so a meeting watched again never announces an item twice. */
  readonly #seen = new Set<string>();

  constructor({ onWorking, onReply, onMissedReplies, now = Date.now }: AgentWatcherOptions) {
    this.#onWorking = onWorking;
    this.#onReply = onReply;
    this.#onMissedReplies = onMissedReplies;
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
        const result = db.query(Query.select(Filter.type(Transcript.TranscriptEntry)).from(feed));
        return result.subscribe(
          () => {
            const replies = AgentActivity.toReplies(
              transcript,
              result.results.map(({ content }) => content),
            );
            const announced = AgentActivity.selectReplies(replies, options);
            const fresh = new Set(announced.map(({ id }) => id));
            // The missed replies are older than the announced ones and settle first, so replies apply in the order
            // written; each is marked seen, so it settles a turn once.
            const missed = AgentActivity.selectReplies(replies, { since: -Infinity, seen: this.#seen }).filter(
              ({ id }) => !fresh.has(id),
            );
            missed.forEach(({ id }) => this.#seen.add(id));
            if (missed.length > 0) {
              this.#onMissedReplies?.(meeting, missed);
            }
            for (const reply of announced) {
              this.#seen.add(reply.id);
              this.#onReply?.(meeting, reply);
            }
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
          // An agent's session first, since the participant process routes turns to the space's agent when it has
          // one; then the oldest, as the process picks it when two devices each made one.
          const sorted = sessions.results.toSorted((left, right) => left.id.localeCompare(right.id));
          const session = sorted.find((candidate) => Agent.isAgentSession(candidate)) ?? sorted.at(0);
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
