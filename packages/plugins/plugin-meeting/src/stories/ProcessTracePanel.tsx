//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Duration from 'effect/Duration';
import * as Atom from 'effect/reactivity/Atom';
import React, { useEffect, useMemo, useState } from 'react';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Hooks from '@dxos/app-framework/Hooks';
import { type Space } from '@dxos/client/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { type ProcessEnvironment, TracePanel, parseProcessEnvironments, useExecutionGraph } from '@dxos/react-ui-trace';

/** How often the panel re-reads the space's processes on EDGE, which the process tree learns of only when listed. */
const REFRESH_INTERVAL = Duration.seconds(2);

const atomEmpty = Atom.make(() => [] as const);

/**
 * The space's processes and trace, local and on EDGE: the participant process, its state and alarms, and the trace
 * EDGE writes to the space's trace feed, so the story shows where the transcript is being made.
 */
export const ProcessTracePanel = ({ space }: { space: Space }) => {
  const manager = Hooks.useCapability(Capabilities.ProcessManager);
  useEffect(() => {
    const refresh = () => void manager.list({ space: space.id }).pipe(EffectEx.runAndForwardErrors);
    refresh();
    const interval = setInterval(refresh, Duration.toMillis(REFRESH_INTERVAL));
    return () => clearInterval(interval);
  }, [manager, space]);

  const processesAtom = useMemo(
    () => manager?.processTreeAtom.pipe(Atom.debounce(Duration.millis(500))) ?? atomEmpty,
    [manager],
  );
  const processes = useAtomValue(processesAtom);
  const [selected, setSelected] = useState<string[]>([]);
  const [environments, setEnvironments] = useState<readonly ProcessEnvironment[]>(() =>
    parseProcessEnvironments(undefined),
  );
  const graph = useExecutionGraph(space, manager?.processTreeAtom, { selectedPids: selected });

  return (
    <TracePanel
      processes={processes}
      graph={graph}
      environments={environments}
      onEnvironmentsChange={setEnvironments}
      selected={selected}
      onSelectedChange={setSelected}
    />
  );
};
