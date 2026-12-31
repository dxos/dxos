//
// Copyright 2026 DXOS.org
//

import React, { type ReactNode, useMemo, useState } from 'react';

import type * as AppGraphNode from '@dxos/app-graph/AppGraphNode';
import * as Companion from '@dxos/plugin-deck/Companion';
import { RootAttentionProvider, ViewStateProvider, useAttentionAttributes } from '@dxos/react-ui-attention';
import { Attention } from '@dxos/react-ui-attention/types';
import { PlankLayout } from '@dxos/react-ui-explorer/testing';

export type CompanionPlankProps = {
  /** The id the article and its companions keep their place under. */
  attendableId: string;
  /** The companions the plugin gives the article's node. */
  companions: AppGraphNode.NodeArg<string>[];
  /** The object the article shows, which the companions of an object are on; none beside a node of a space. */
  subject?: unknown;
  /** The variant of the companion that is shown first. */
  initial: string;
  /** The article. */
  children: ReactNode;
};

/**
 * An article in a plank and, beside it, the pane the deck shows a plank's companions in. It is drawn inside
 * {@link PlankProviders}.
 */
export const CompanionPlank = ({ attendableId, companions, subject, initial, children }: CompanionPlankProps) => {
  // The deck makes a plank and its companion one attended thing, which is what marks the companion's tab.
  const attention = useAttentionAttributes(attendableId);
  const nodes = useMemo<AppGraphNode.Node[]>(
    () => companions.map(({ id, type, data, properties = {} }) => ({ id, type, data, properties })),
    [companions],
  );
  const [chosen, setChosen] = useState(Attention.linkedSegment(initial));
  // The companion that was chosen may be one the article has since taken away.
  const shown = nodes.some(({ id }) => id === chosen) ? chosen : nodes[0]?.id;

  return (
    <PlankLayout
      {...attention}
      companion={
        <Companion.Root
          companions={nodes}
          value={shown}
          onValueChange={setChosen}
          attendableId={attendableId}
          companionTo={subject}
        />
      }
    >
      {children}
    </PlankLayout>
  );
};

/** What a story lacks of the app, whose root follows the focus and keeps each viewer's place. */
export const PlankProviders = ({ children }: { children: ReactNode }) => (
  <RootAttentionProvider>
    <ViewStateProvider>{children}</ViewStateProvider>
  </RootAttentionProvider>
);
