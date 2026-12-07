//
// Copyright 2026 DXOS.org
//

import React from 'react';

import type * as Routine from '@dxos/compute/Routine';
import { type Database, Obj } from '@dxos/echo';
import * as Panel from '@dxos/react-ui/Panel';

import { PipelinePanel } from '#components';

import { usePipeline } from './usePipeline.ts';

export type RoutinePipelineCompanionProps = {
  role?: string;
  subject: Routine.Routine;
};

/** Companion of a pipeline routine: the stages of its newest run, source at the top and sink at the bottom. */
export const RoutinePipelineCompanion = ({ role, subject }: RoutinePipelineCompanionProps) => {
  const db = Obj.getDatabase(subject);
  if (!db) {
    return null;
  }

  return (
    <Panel.Root role={role}>
      <Panel.Body>
        <RoutinePipeline db={db} routine={subject} />
      </Panel.Body>
    </Panel.Root>
  );
};

const RoutinePipeline = ({ db, routine }: { db: Database.Database; routine: Routine.Routine }) => (
  <PipelinePanel {...usePipeline(db, routine)} />
);
