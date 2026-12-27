//
// Copyright 2026 DXOS.org
//

import React from 'react';

import { type TestKind } from '@dxos/qa';
import * as Icon from '@dxos/react-ui/Icon';
import { useTranslation } from '@dxos/react-ui/Theme';

import { type FlowState, type ResultNode } from '#model';

import { QaNamespace } from '../../namespace.ts';

export const KIND_ICON: Record<TestKind, string> = {
  unit: 'ph--function--regular',
  browser: 'ph--browser--regular',
  storybook: 'ph--book-open--regular',
  e2e: 'ph--path--regular',
  perf: 'ph--gauge--regular',
  demo: 'ph--video-camera--regular',
};

const Mark = ({ icon, label }: { icon: string; label: string }) => (
  <span role='img' aria-label={label} title={label} className='inline-flex shrink-0 text-fg-subtle'>
    <Icon.Icon icon={icon} size='xs' />
  </span>
);

/** The kind of a test, which its place in the tree does not say. */
export const KindIcon = ({ kind }: { kind: TestKind }) => {
  const { t } = useTranslation(QaNamespace.key);
  return <Mark icon={KIND_ICON[kind]} label={t(`kind.${kind}.label`)} />;
};

KindIcon.displayName = 'KindIcon';

/** What a row is: a package, a suite, a test of some kind, or a stage. */
export const NodeIcon = ({ node: { type, packageName, flow, row } }: { node: ResultNode }) => {
  const { t } = useTranslation(QaNamespace.key);
  switch (type) {
    case 'group':
      return flow ? (
        <Mark icon='ph--flow-arrow--regular' label={t('node.flow.label')} />
      ) : packageName ? (
        <Mark icon='ph--package--regular' label={t('node.package.label')} />
      ) : (
        <Mark icon='ph--folder-simple--regular' label={t('node.suite.label')} />
      );
    case 'test':
      return row ? <KindIcon kind={row.kind} /> : null;
    case 'stage':
      return <Mark icon='ph--arrow-elbow-down-right--regular' label={t('node.stage.label')} />;
  }
};

NodeIcon.displayName = 'NodeIcon';

/** A node's name, with a flow's id in its spec before it, and a test's variant where the name alone would not tell it from the row beside it. */
export const NodeName = ({ node: { name, flow, variant, hasVariants } }: { node: ResultNode }) => (
  <>
    {flow && <span className='pe-1.5 font-mono text-xs font-normal text-fg-muted'>{flow.test}</span>}
    {name}
    {hasVariants && variant && <span className='font-normal text-fg-muted'> · {variant}</span>}
  </>
);

NodeName.displayName = 'NodeName';

/** Whether nothing says how a flow does: no test runs it, or those that do have not run. */
export const isUntested = (state: FlowState | undefined): boolean => state === 'manual' || state === 'notRun';

/** Why a flow has no status, in a word. */
export const FlowStateLabel = ({ state }: { state?: FlowState }) => {
  const { t } = useTranslation(QaNamespace.key);
  return isUntested(state) ? (
    <span className='shrink-0 text-xs whitespace-nowrap text-fg-muted'>{t(`flow-state.${state}.short.label`)}</span>
  ) : null;
};

FlowStateLabel.displayName = 'FlowStateLabel';
