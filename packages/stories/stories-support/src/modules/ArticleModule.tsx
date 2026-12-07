//
// Copyright 2026 DXOS.org
//

import React, { useMemo } from 'react';

import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as Routine from '@dxos/compute/Routine';
import * as Script from '@dxos/compute/Script';
import { Filter, type Type } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import * as Panel from '@dxos/react-ui/Panel';
import * as Status from '@dxos/react-ui/Status';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import { useSupport } from './SupportContext.tsx';

type FirstArticleProps = {
  type: Type.AnyObj;
  title: string;
  empty: string;
  testId: string;
  /** A companion of the object to show in place of its article, by the companion's variant. */
  companion?: string;
};

/**
 * The article of the space's first object of a type, for an object the story does not seed: a layout cell binds an
 * object that exists when the story starts, and this one is made later, by the agent.
 */
const FirstArticle = ({ type, title, empty, testId, companion }: FirstArticleProps) => {
  const db = useSupport()?.space.db;
  const [object] = useQuery(db, Filter.type(type));
  const data = useMemo(
    () =>
      object &&
      (companion
        ? { subject: companion, companionTo: object, attendableId: object.id }
        : { subject: object, attendableId: object.id }),
    [object, companion],
  );
  if (!data) {
    return (
      <Panel.Root data-testid={testId}>
        <Panel.Header>
          <Toolbar.Root>
            <Toolbar.Text>{title}</Toolbar.Text>
          </Toolbar.Root>
        </Panel.Header>
        <Panel.Body>
          <Status.Empty>{empty}</Status.Empty>
        </Panel.Body>
      </Panel.Root>
    );
  }
  return <Surface.Surface type={AppSurface.Article} data={data} limit={1} />;
};

/** The space's routine, as its own article shows it; for a pipeline that ends with its state and totals. */
export const RoutineArticleModule = () => (
  <FirstArticle
    type={Routine.Routine}
    title='Pipeline'
    empty='No pipeline yet. Ask the assistant for one.'
    testId='support.routine'
  />
);

/** The stages of the space's pipeline, as the routine's pipeline companion shows them. */
export const RoutinePipelineModule = () => (
  <FirstArticle
    type={Routine.Routine}
    title='Stages'
    empty='No pipeline yet. Ask the assistant for one.'
    testId='support.routine.pipeline'
    companion='pipeline'
  />
);

/** The space's script, in the script editor. */
export const ScriptArticleModule = () => (
  <FirstArticle
    type={Script.Script}
    title='Script'
    empty='No script yet. The assistant writes one for the pipeline.'
    testId='support.script'
  />
);
