//
// Copyright 2026 DXOS.org
//

import React, { useEffect, useMemo, useRef, useState } from 'react';

import { type Matrix } from '@dxos/qa';
import * as Button from '@dxos/react-ui/Button';
import { Flex } from '@dxos/react-ui/Layout';
import * as Listbox from '@dxos/react-ui/Listbox';
import { useTranslation } from '@dxos/react-ui/Theme';

import { type Measure, type ResultNode, findNode, flattenTree, infoOf, trendOf } from '#model';

import { QaNamespace } from '../../namespace.ts';
import { NodeIcon, NodeName } from '../NodeLabel/index.ts';
import { Sparkline } from '../Sparkline/index.ts';
import { StatusMark } from '../StatusMark/index.ts';
import { seriesOf } from './series.ts';

const SCORE_DOMAIN = [0, 1] as const;
const INDENT_REM = 0.875;

/** Groups start open and tests closed, except along the way to the node shown. */
const expandedIds = (
  nodes: readonly ResultNode[],
  currentId: string | undefined,
  overrides: Readonly<Record<string, boolean>>,
): Set<string> => {
  const ids = new Set<string>();
  const visit = (node: ResultNode) => {
    const isOnPath = currentId !== undefined && findNode([node], currentId) !== undefined;
    if (overrides[node.id] ?? (node.type === 'group' || isOnPath)) {
      ids.add(node.id);
    }
    node.children.forEach(visit);
  };
  nodes.forEach(visit);
  return ids;
};

export type TrendTreeProps = {
  tree: readonly ResultNode[];
  metrics: Matrix['metrics'];
  measure: Measure;
  measureLabel: string;
  currentId?: string;
  onCurrentChange: (id: string) => void;
};

/** Every group, test and stage with its trend, to choose what the charts show. */
export const TrendTree = ({ tree, metrics, measure, measureLabel, currentId, onCurrentChange }: TrendTreeProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const [overrides, setOverrides] = useState<Readonly<Record<string, boolean>>>({});
  const info = infoOf(measure, metrics);
  const expanded = useMemo(() => expandedIds(tree, currentId, overrides), [tree, currentId, overrides]);
  const rows = useMemo(
    () =>
      flattenTree(tree, expanded).map((row) => ({
        ...row,
        item: { value: row.node.id, label: row.node.name },
        values: seriesOf(row.node, measure),
      })),
    [tree, expanded, measure],
  );

  // The charts can open on a test that the list has below its fold.
  const currentRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Not returned: browsers give back a promise, which React would call as a cleanup.
    void currentRef.current?.scrollIntoView({ block: 'nearest' });
  }, [currentId]);

  return (
    <Listbox.Root
      size='sm'
      items={rows.map(({ item }) => item)}
      columns='minmax(0, 1fr) min-content'
      value={currentId === undefined ? [] : [currentId]}
      onValueChange={([id]) => id !== undefined && onCurrentChange(id)}
      classNames='h-full'
    >
      <Listbox.Viewport>
        <Listbox.Content aria-label={t('trends.tree.label')}>
          {rows.map(({ node, depth, item, values }) => {
            const latest = node.cells.findLast((cell) => cell !== null)?.status;
            const isExpanded = expanded.has(node.id);
            return (
              <Listbox.Item key={node.id} item={item} ref={node.id === currentId ? currentRef : undefined}>
                <Flex
                  gap='xs'
                  align='center'
                  classNames='min-w-0'
                  style={{ paddingInlineStart: `${depth * INDENT_REM}rem` }}
                >
                  {node.children.length > 0 ? (
                    <Button.Root
                      variant='ghost'
                      size='xs'
                      iconOnly
                      showTooltip={false}
                      icon={isExpanded ? 'ph--caret-down--regular' : 'ph--caret-right--regular'}
                      label={t(isExpanded ? 'trends.collapse.label' : 'trends.expand.label')}
                      aria-expanded={isExpanded}
                      onClick={() => setOverrides((current) => ({ ...current, [node.id]: !isExpanded }))}
                    />
                  ) : (
                    <span className='w-5 shrink-0' />
                  )}
                  <NodeIcon node={node} />
                  <Listbox.ItemText tone={node.type === 'stage' ? 'muted' : 'default'} title={node.packageName}>
                    <NodeName node={node} />
                  </Listbox.ItemText>
                  {(latest === 'failed' || latest === 'flaky') && <StatusMark status={latest} size='xs' />}
                </Flex>
                {values.some((value) => value !== undefined) ? (
                  <span className='pe-1'>
                    <Sparkline
                      values={values}
                      info={info}
                      direction={trendOf(values, info).direction}
                      domain={info.unit === 'ratio' ? SCORE_DOMAIN : undefined}
                      width={64}
                      height={18}
                      label={t('trends.sparkline.label', { name: node.name, measure: measureLabel })}
                    />
                  </span>
                ) : (
                  <span />
                )}
              </Listbox.Item>
            );
          })}
        </Listbox.Content>
      </Listbox.Viewport>
    </Listbox.Root>
  );
};

TrendTree.displayName = 'TrendTree';
