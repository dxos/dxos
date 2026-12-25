//
// Copyright 2026 DXOS.org
//

import { useAtom } from '@effect/atom-react/Hooks';
import * as Cause from 'effect/Cause';
import * as AsyncResult from 'effect/reactivity/AsyncResult';
import React, { type ReactNode, useMemo } from 'react';

import type * as Service from '@dxos/compute/Service';
import * as ServiceStub from '@dxos/compute/ServiceStub';
import { QaService } from '@dxos/qa';
import { useTranslation } from '@dxos/react-ui/Theme';

import { type Flow } from '#model';

import { QaNamespace } from '../../namespace.ts';
import { CommitsProvider } from '../Commits/index.ts';
import { Demos } from '../Demos/index.ts';
import { savedDemosLayout } from '../Demos/layout.ts';
import { type DemoPage, queriesOf } from '../queries.ts';
import { Reading } from './Reading.tsx';

export type DemosDashboardProps = { client: QaService.Reader; flows: readonly Flow[] };

const Loaded = ({
  client,
  flows,
  pages,
  actions,
}: DemosDashboardProps & { pages: readonly DemoPage[]; actions: ReactNode }) => {
  const [{ layout }, save] = useAtom(savedDemosLayout);
  const [result, readOlder] = useAtom(queriesOf(client).demos);
  const [chosenId, setChosenId] = useAtom(queriesOf(client).chosenDemo);
  const demos = useMemo(() => pages.flatMap(({ demos }) => demos), [pages]);
  const runs = useMemo(() => demos.map(({ run }) => run), [demos]);
  return (
    <CommitsProvider client={client} runs={runs}>
      <Demos
        demos={demos}
        flows={flows}
        layout={layout}
        onLayoutChange={(layout) => save({ layout })}
        chosenId={chosenId}
        onChosenChange={setChosenId}
        // A read that failed has ended, and only a refresh begins another.
        onOlder={pages.at(-1)?.hasOlder && !AsyncResult.isFailure(result) ? () => readOlder() : undefined}
        loading={result.waiting}
        actions={actions}
      />
    </CommitsProvider>
  );
};

/** The recorded demos, read apart from the results, since they need none of them. */
export const DemosDashboard = ({ client, flows }: DemosDashboardProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const describe = (error: Service.Failure | Cause.NoSuchElementError) => {
    if (Cause.isNoSuchElementError(error)) {
      return t('demos.empty.message');
    }
    const { cause } = error;
    return cause instanceof ServiceStub.ResponseError && cause.context.code === 'member-not-found'
      ? t('demos.unsupported.message')
      : QaService.describeFailure(error);
  };
  return (
    <Reading atom={queriesOf(client).demos} title={t('demos.error.title')} describe={describe}>
      {({ items }, actions) => <Loaded client={client} flows={flows} pages={items} actions={actions} />}
    </Reading>
  );
};

DemosDashboard.displayName = 'DemosDashboard';
