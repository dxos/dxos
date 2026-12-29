//
// Copyright 2026 DXOS.org
//

import * as Atom from 'effect/reactivity/Atom';

import { Legacy } from '@dxos/assistant';
import * as Reducer from '@dxos/compute/Reducer';
import * as Trajectory from '@dxos/compute/Trajectory';
import { Feed, Obj } from '@dxos/echo';

import { trajectoryItemsAtom } from './feed-trajectory.ts';
import { type TrajectoryView, makeTrajectoryView } from './trajectory-view.ts';

/** Everything a session's feed says about it, for a reader that inspects the session rather than chats in it. */
export type SessionTrajectory = {
  /** Every event in local order, with records written before trajectories existed converted to events. */
  readonly events: Atom.Atom<readonly Trajectory.Event[]>;
  /** What the agent decides its next step from. */
  readonly session: Atom.Atom<Reducer.SessionState>;
  /** The threads, and what was written in each. */
  readonly thread: Atom.Atom<Reducer.ThreadView>;
  /** What the chat renders. */
  readonly view: Atom.Atom<TrajectoryView>;
};

/** Folds the feed's items from the start. It keeps no checkpoints, so unlike the chat's own view it writes nothing. */
export const makeSessionTrajectory = (items: Atom.Atom<readonly Obj.Unknown[]>): SessionTrajectory => {
  const events = Atom.make((get) => Legacy.toEvents(get(items).filter(isTrajectoryItem)));
  return {
    events,
    session: Atom.make((get) => Reducer.run(Reducer.session, get(events)).state),
    thread: Atom.make((get) => Reducer.run(Reducer.thread, get(events)).state),
    view: makeTrajectoryView(items),
  };
};

/** The {@link SessionTrajectory} of a feed, live; `undefined` while the feed is not stored. */
export const readSessionTrajectory = (feed: Feed.Feed): SessionTrajectory | undefined => {
  const db = Obj.getDatabase(feed);
  const feedUri = Feed.getFeedUri(feed);
  return db && feedUri ? makeSessionTrajectory(trajectoryItemsAtom(db, feedUri)) : undefined;
};

const isTrajectoryItem = (item: Obj.Unknown): item is Trajectory.Event | Legacy.Record =>
  Legacy.isRecord(item) || Obj.instanceOf(Trajectory.Event, item);
