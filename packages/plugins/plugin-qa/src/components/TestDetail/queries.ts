//
// Copyright 2026 DXOS.org
//

import * as Atom from 'effect/reactivity/Atom';

import { QaService } from '@dxos/qa';

/** Artifact links are signed and expire, so a run read long ago is read again. */
const RUN_TTL = '5 minutes';

/** Every read this directory makes of the service, each as an atom that a view can refresh. */
export const makeQueries = (client: QaService.Reader) => ({
  matrix: Atom.make(client.getMatrix({})),
  history: Atom.family((testId: string) => Atom.make(client.getHistory({ testId }))),
  run: Atom.family((runId: string) => Atom.make(client.getRun({ runId })).pipe(Atom.setIdleTTL(RUN_TTL))),
});
