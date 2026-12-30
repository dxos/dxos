//
// Copyright 2026 DXOS.org
//

import { useAtomRefresh, useAtomValue } from '@effect/atom-react/Hooks';
import * as Option from 'effect/Option';
import * as AsyncResult from 'effect/reactivity/AsyncResult';
import type * as Atom from 'effect/reactivity/Atom';
import React, { type ReactNode } from 'react';

import * as Banner from '@dxos/react-ui/Banner';
import * as Button from '@dxos/react-ui/Button';
import * as Layout from '@dxos/react-ui/Layout';
import { useTranslation } from '@dxos/react-ui/Theme';

import { QaNamespace } from '../../namespace.ts';
import { DashboardLoading } from './DashboardLoading.tsx';
import { Updated } from './Updated.tsx';

/** What was last read, also while it is read again and after that failed. */
export const lastRead = <A, E>(result: AsyncResult.AsyncResult<A, E>): AsyncResult.Success<A, E> | undefined =>
  AsyncResult.isSuccess(result)
    ? result
    : AsyncResult.isFailure(result)
      ? Option.getOrUndefined(result.previousSuccess)
      : undefined;

export type ReadingProps<A, E> = {
  atom: Atom.Atom<AsyncResult.AsyncResult<A, E>>;
  /** Heads the reason when there is nothing to show. */
  title: string;
  describe: (error: E) => string;
  /** With how old it is, and the button to read it again, for the end of a toolbar. */
  children: (value: A, actions: ReactNode) => ReactNode;
};

/** Shows what a query of the service answered, that it is on its way, or why there is no answer. */
export const Reading = <A, E>({ atom, title, describe, children }: ReadingProps<A, E>) => {
  const { t } = useTranslation(QaNamespace.key);
  const result = useAtomValue(atom);
  const refresh = useAtomRefresh(atom);
  const problem = AsyncResult.matchWithError(result, {
    onInitial: () => undefined,
    onError: describe,
    onDefect: (defect) => String(defect),
    onSuccess: () => undefined,
  });
  const read = lastRead(result);

  if (read) {
    return children(
      read.value,
      <Updated at={read.timestamp} refreshing={result.waiting} problem={problem} onRefresh={refresh} />,
    );
  }
  return problem === undefined ? (
    <DashboardLoading />
  ) : (
    <Layout.Flex column grow align='start' gap='sm' classNames='min-w-0 p-2'>
      <Banner.Root valence='error'>
        <Banner.Title>{title}</Banner.Title>
        <Banner.Body>{problem}</Banner.Body>
      </Banner.Root>
      <Button.Root
        icon='ph--arrow-clockwise--regular'
        spin={result.waiting}
        disabled={result.waiting}
        label={t('dashboard.retry.label')}
        classNames='ms-2 self-start'
        onClick={refresh}
      />
    </Layout.Flex>
  );
};

Reading.displayName = 'Reading';
