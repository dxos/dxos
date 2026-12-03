//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Option from 'effect/Option';
import * as Atom from 'effect/reactivity/Atom';
import { useEffect, useMemo } from 'react';

import { Annotation, Feed, Obj } from '@dxos/echo';
import { FeedReadAnnotation, feedHeadCursorAtom, markFeedRead } from '@dxos/schema';

const NO_HEAD = Atom.make(Feed.START);
const NO_READ = Atom.make(Option.none<Feed.Cursor>());

/** While mounted, keeps the feed read up to its newest item, for the whole space. */
export const useMarkFeedRead = (feed: Feed.Feed | undefined): void => {
  // A transient chat's feed is not stored yet, so it has nothing to read.
  const stored = feed && Obj.getDatabase(feed) ? feed : undefined;
  const head = useAtomValue(useMemo(() => (stored ? feedHeadCursorAtom(stored) : NO_HEAD), [stored]));
  // Re-checked when the marker changes too, so a merge that moved it back is caught up.
  const read = useAtomValue(useMemo(() => (stored ? Annotation.atom(stored, FeedReadAnnotation) : NO_READ), [stored]));
  useEffect(() => {
    if (stored) {
      markFeedRead(stored, head);
    }
  }, [stored, head, read]);
};
