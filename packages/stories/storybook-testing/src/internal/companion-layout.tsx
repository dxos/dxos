//
// Copyright 2026 DXOS.org
//

import React, { useEffect, useMemo, useState } from 'react';

import * as Surface from '@dxos/app-framework/Surface';
import * as AppGraph from '@dxos/app-graph/AppGraph';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as GraphPath from '@dxos/app-toolkit/GraphPath';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import { type Obj } from '@dxos/echo';
import * as Companion from '@dxos/plugin-deck/Companion';
import * as DeckHooks from '@dxos/plugin-deck/Hooks';
import { Attention, useAttentionAttributes } from '@dxos/react-ui-attention';
import type * as Util from '@dxos/react-ui/Util';
import { mx } from '@dxos/ui-theme';

export type CompanionLayoutProps = Util.ThemedClassName<{
  /** The object whose article fills the main column. */
  subject: Obj.Unknown;
  /** Its app-graph node, which its companions hang from; the object's own path by default. */
  attendableId?: string;
  /** The companions to show, by variant; every one the object has by default. */
  variants?: readonly string[];
}>;

/**
 * An object's article in a main column, with its companions beside it, as a plank and its companion are in Composer.
 * The companions are the ones plugins contribute to the app graph, so they come and go as they do in the app; the main
 * column takes the full width while there are none.
 *
 * A story using it adds plugin-deck's translations to its parameters.
 */
export const CompanionLayout = ({
  classNames,
  subject,
  attendableId = GraphPath.getObjectPathFromObject(subject),
  variants,
}: CompanionLayoutProps) => {
  const { graph } = ToolkitHooks.useAppGraph();
  useEffect(() => {
    AppGraph.expandPath(graph, attendableId);
  }, [graph, attendableId]);

  const available = DeckHooks.useCompanions(attendableId);
  const companions = useMemo(
    () => available?.filter(({ id }) => !variants || variants.includes(Attention.getLinkedVariant(id))) ?? [],
    [available, variants],
  );

  // A chosen companion may leave the graph, and the first one left takes its place.
  const [chosen, setChosen] = useState<string>();
  const value = companions.some(({ id }) => id === chosen) ? chosen : undefined;

  // The columns share one attention, as a plank and its companion do, so the open tab reads as active.
  const attentionAttrs = useAttentionAttributes(attendableId);
  const data = useMemo(() => ({ subject, attendableId }), [subject, attendableId]);

  return (
    <div
      {...attentionAttrs}
      className={mx('dx-fill grid', companions.length > 0 && 'grid-cols-[minmax(0,2fr)_minmax(0,1fr)]', classNames)}
    >
      <Surface.Surface type={AppSurface.Article} data={data} limit={1} />
      {companions.length > 0 && (
        <Companion.Root
          classNames='border-l border-separator'
          companions={companions}
          value={value}
          onValueChange={setChosen}
          attendableId={attendableId}
          companionTo={subject}
        />
      )}
    </div>
  );
};
