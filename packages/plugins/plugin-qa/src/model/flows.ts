//
// Copyright 2026 DXOS.org
//

import { type Matrix, type MatrixRow, automationKey, entryKey } from '@dxos/qa';

/** An executable `test` of a `.mdl` spec, as `deus qa index` writes it. */
export type Flow = {
  /** `<spec id>#<test id>`. */
  id: string;
  /** Its id in the spec, such as `QA-3`. */
  test: string;
  title: string;
  /** The npm package the spec is of. */
  package: string;
  /** The spec, relative to the repository root. */
  file: string;
  /** The tests that run it, each `<package>:<file>#<full test title>`. */
  automated: readonly string[];
};

/** A flow by its tests as they last ran; `manual` is one that no test automates. */
export type FlowState = 'passing' | 'failing' | 'notRun' | 'manual';

/** The rows of each flow: of the tests its spec names, and of those that name the flow themselves, as a demo does. */
export const testsByFlow = (rows: readonly MatrixRow[], flows: readonly Flow[]): Map<string, MatrixRow[]> => {
  const byTitle = new Map<string, string[]>();
  for (const { id, automated } of flows) {
    for (const key of automated.map(entryKey)) {
      byTitle.set(key, [...(byTitle.get(key) ?? []), id]);
    }
  }
  const named = new Map(rows.flatMap(({ testId, flows }) => (flows ? [[testId, flows]] : [])));
  const result = new Map<string, MatrixRow[]>();
  for (const row of rows) {
    const ids = new Set([
      ...(byTitle.get(automationKey(row.path)) ?? []),
      ...(named.get(row.testId) ?? []),
    ]);
    for (const id of ids) {
      const own = result.get(id) ?? [];
      own.push(row);
      result.set(id, own);
    }
  }
  return result;
};

/** The state of every flow. A demo shows a flow and checks nothing, so it does not count. */
export const flowStates = ({ rows }: Pick<Matrix, 'rows'>, flows: readonly Flow[]): Map<string, FlowState> => {
  const tests = testsByFlow(rows, flows);
  return new Map(
    flows.map((flow): [string, FlowState] => {
      const latest = (tests.get(flow.id) ?? [])
        .filter(({ kind, stage }) => kind !== 'demo' && stage === undefined)
        .flatMap(({ cells }) => cells.findLast((cell) => cell !== null) ?? [])
        .filter(({ status }) => status !== 'skipped');
      if (latest.length === 0) {
        return [flow.id, flow.automated.length === 0 ? 'manual' : 'notRun'];
      }
      return [flow.id, latest.some(({ status }) => status === 'failed') ? 'failing' : 'passing'];
    }),
  );
};
