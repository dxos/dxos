//
// Copyright 2026 DXOS.org
//

import React, { type MouseEvent, type RefCallback, forwardRef } from 'react';

import * as Card from '@dxos/react-ui/Card';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Icon from '@dxos/react-ui/Icon';
import * as Layout from '@dxos/react-ui/Layout';
import { type ThemedClassName } from '@dxos/ui-types';

import { translationKey } from '#translations';

import { type ObjectNavigatorEdgeGroup, type ObjectNavigatorNode } from '../../model/index.ts';
import { DEFAULT_NODE_ICON, DIM_TRANSITION, DIMMED, HOVER_BORDER } from './NodeCard.tsx';

export type ListCardProps = ThemedClassName<{
  group: ObjectNavigatorEdgeGroup;
  /** Resolved rows, in the group's order; ids the source cannot resolve are left out. */
  nodes: readonly ObjectNavigatorNode[];
  /** Rows chosen in this column. */
  selected?: readonly string[];
  /** Objects matching the current search; the rest are greyed out. Unset when nothing is being searched. */
  highlight?: ReadonlySet<string>;
  onSelect?: (nodeId: string, event: { additive: boolean }) => void;
  /** Receives the header, where the card's own inbound and outbound ports sit. */
  headerRef?: RefCallback<HTMLElement>;
  /** Receives each selected row, the only rows with ports, so links on the trail attach at the chosen row. */
  rowRef?: (nodeId: string) => RefCallback<HTMLElement>;
}>;

/**
 * A set of neighbors joined by one array property or one relation type, drawn like the other cards: a header naming
 * the neighbors' type, then a section titled by the property or relation over one row per neighbor.
 * Rows repeat the type's icon only when the set mixes types.
 */
export const ListCard = forwardRef<HTMLDivElement, ListCardProps>(
  ({ classNames, group, nodes, selected, highlight, onSelect, headerRef, rowRef, ...props }, forwardedRef) => {
    const { t } = Hooks.useTranslation(translationKey);
    const [first] = nodes;
    const uniform = first !== undefined && nodes.every((node) => node.typename === first.typename);
    const dimmed = !!highlight && !nodes.some((node) => highlight.has(node.id));

    return (
      <Card.Root
        {...props}
        classNames={[HOVER_BORDER, DIM_TRANSITION, dimmed && DIMMED, classNames]}
        grid
        data-testid='object-navigator.list'
        ref={forwardedRef}
      >
        <Card.Header ref={headerRef}>
          <Layout.Block>
            <Icon.Icon icon={(uniform && first.icon) || DEFAULT_NODE_ICON} hue={uniform ? first.hue : undefined} />
          </Layout.Block>
          <Card.Title truncate>{(uniform && first.typename) || t('objects.label')}</Card.Title>
          <Layout.Block>
            <Card.Text variant='muted'>{nodes.length}</Card.Text>
          </Layout.Block>
        </Card.Header>
        <Card.Section title={group.label}>
          {nodes.map((node) => (
            <Card.Row
              key={node.id}
              leading={uniform ? undefined : <Icon.Icon icon={node.icon ?? DEFAULT_NODE_ICON} hue={node.hue} />}
              current={selected?.includes(node.id)}
              // A dimmed card already greys its rows; dimming them again would compound the opacity.
              classNames={[DIM_TRANSITION, !dimmed && highlight && !highlight.has(node.id) && DIMMED]}
              onClick={
                onSelect
                  ? (event: MouseEvent) => onSelect(node.id, { additive: event.shiftKey || event.metaKey })
                  : undefined
              }
              data-node-id={node.id}
              ref={selected?.includes(node.id) ? rowRef?.(node.id) : undefined}
            >
              <Card.Text truncate>{node.label}</Card.Text>
            </Card.Row>
          ))}
        </Card.Section>
      </Card.Root>
    );
  },
);

ListCard.displayName = 'ListCard';
