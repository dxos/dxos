//
// Copyright 2025 DXOS.org
//

import { RegistryContext } from '@effect/atom-react/RegistryContext';
import * as Match from 'effect/Match';
import * as Option from 'effect/Option';
import React, { useCallback, useContext, useMemo, useRef } from 'react';

import * as Process from '@dxos/compute/Process';
import { useNow } from '@dxos/react-hooks';
import { Tree, type TreeNode, type TreeSelectEvent, createStaticTreeModel } from '@dxos/react-ui-list';
import * as Button from '@dxos/react-ui/Button';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Icon from '@dxos/react-ui/Icon';
import { type Label } from '@dxos/react-ui/Theme';
import * as Tooltip from '@dxos/react-ui/Tooltip';
import * as Util from '@dxos/react-ui/Util';
import { Unit } from '@dxos/util';

import { translationKey } from '../../translations.ts';
import {
  type ProcessOrigin,
  type ProcessRun,
  type RunSummary,
  getProcessOrigin,
  getTracedProcessInfo,
  summarizeRun,
} from './traced-processes.ts';

const DEFAULT_DEPTH = 1;
/** Nested subprocess rows (level > 1) only surface still-active processes. */
const NESTED_ACTIVE_STATES = new Set<Process.State>([
  Process.State.RUNNING,
  Process.State.HYBERNATING,
  Process.State.TERMINATING,
]);

/** An object the tree files processes under, drawn as the navigator draws it. */
export type ProcessGroup = {
  /** Unique among the groups at its level. */
  id: string;
  label: Label;
  icon?: string;
  iconHue?: string;
};

export type ProcessDescription = {
  /** Replaces the process's name (e.g. the script it runs). */
  label?: Label;
  /** What the process is, drawn in the row's icon cell; its status then moves to the row's end. */
  icon?: string;
  iconHue?: string;
  /** The objects a root process is filed under, outermost first; ignored for a child, which stays with its parent. */
  groups?: readonly ProcessGroup[];
};

export type ProcessTreeProps = {
  // TODO(burdon): Atom.
  processes: readonly Process.Process[];
  /**
   * Maximum nesting depth from the root (1 = top-level processes only).
   *
   * @default 1
   */
  depth?: number;
  /**
   * How to draw a process and where to file it; a process it does not describe keeps its own name, at the top level.
   *
   * Must be referentially stable — `ProcessTree` is memoized on its props.
   */
  describe?: (process: Process.Process) => ProcessDescription | undefined;
  /**
   * Invocations of runs that span several, by pid (see `runsFromTrace`). A run's root invocations are drawn as
   * one collapsed row with the invocations beneath it.
   *
   * Must be referentially stable — `ProcessTree` is memoized on its props.
   */
  runs?: ReadonlyMap<string, ProcessRun>;
  /** Pids drawn as selected; the tree is controlled, so a click reports through `onSelectedChange`. */
  selected?: readonly string[];
  /** The selection after a click: the clicked pid alone, or toggled among the others on a meta-click. */
  onSelectedChange?: (selected: string[]) => void;
  onProcessTerminate?: (process: Process.Process) => void;
};

/** Node of the pruned process forest handed to the tree model. */
type ProcessNode = {
  id: string;
  /** Absent on the synthetic root, which anchors the top-level processes and is never rendered. */
  process?: Process.Process;
  /** A run of several invocations, which are its children. */
  run?: RunNode;
  /** An object with the processes filed under it, which are its descendants. */
  group?: GroupNode;
  description?: ProcessDescription;
  children: ProcessNode[];
};

type GroupNode = ProcessGroup & {
  /** The root processes beneath it, at any depth. */
  pids: string[];
  active: boolean;
};

type RunNode = RunSummary & {
  /** The first invocation, which names the run and says where it ran. */
  first: Process.Process;
  pids: string[];
};

/** Synthetic root; the tree renders its children, never the root itself. */
const ROOT_ID = 'processes';

const NO_SELECTION: readonly string[] = [];

const NO_RUNS: ReadonlyMap<string, ProcessRun> = new Map();

/**
 * The agent's running processes as a tree, one row per process with its status glyph and metrics
 * in trailing columns. The forest is rebuilt on every metrics tick, so open state lives outside the
 * model and is re-seeded — a collapse must survive the next tick. Renders through `Tree`.
 */
export const ProcessTree = React.memo(
  Util.composable<HTMLDivElement, ProcessTreeProps>(
    (
      {
        processes,
        depth = DEFAULT_DEPTH,
        describe,
        runs = NO_RUNS,
        selected = NO_SELECTION,
        onSelectedChange,
        onProcessTerminate,
        ...props
      },
      forwardedRef,
    ) => {
      // Open state lives outside the model: `processes` carries live metrics, so the forest (and with
      // it the model) is rebuilt on every tick, and a collapse held only inside the model would be
      // undone by the next one.
      const openRef = useRef(new Map<string, boolean>());
      const registry = useContext(RegistryContext);
      const root = useMemo(
        () => buildProcessForest(processes, depth, runs, describe),
        [processes, depth, runs, describe],
      );

      const model = useMemo(
        () =>
          createStaticTreeModel<ProcessNode>(root, {
            getChildren: (node) => node.children,
            getProps: (node) => {
              const { label, icon, iconHue } = node.group ?? node.description ?? {};
              const process = node.process ?? node.run?.first;
              return { label: label ?? process?.params.name ?? node.id, icon, iconHue };
            },
            // Expanded by default, matching the flattened view this replaced; a run's invocations stay folded.
            isOpen: (node, path) => openRef.current.get(path.join('/')) ?? node.run === undefined,
            isCurrent: (node) =>
              node.process !== undefined
                ? selected.includes(node.process.pid)
                : pidsOf(node).length > 0 && pidsOf(node).every((pid) => selected.includes(pid)),
          }),
        [root, selected],
      );

      // The ref survives model rebuilds; the atom is what the controlled tree actually reads, so a
      // toggle has to land in both.
      const handleOpenChange = useCallback(
        ({ path, open }: { path: string[]; open: boolean }) => {
          openRef.current.set(path.join('/'), open);
          const atom = model.stateAtom(path);
          registry.set(atom, { ...registry.get(atom), open });
        },
        [model, registry],
      );

      const handleSelect = useCallback(
        ({ item, current, meta }: TreeSelectEvent<ProcessNode>) => {
          // Picking a run or a group picks every process in it.
          const pids = [...pidsOf(item)];
          if (pids.length === 0) {
            return;
          }
          const others = selected.filter((candidate) => !pids.includes(candidate));
          onSelectedChange?.(!meta ? pids : current ? [...others, ...pids] : others);
        },
        [selected, onSelectedChange],
      );

      const renderRow = useCallback(
        (node: TreeNode<ProcessNode>) => <ProcessRow node={node} onProcessTerminate={onProcessTerminate} />,
        [onProcessTerminate],
      );

      return (
        <div {...Util.composableProps(props, { classNames: 'flex flex-col min-h-0' })} ref={forwardedRef}>
          <Tree.Root
            id={ROOT_ID}
            model={model}
            virtual='fixed'
            size='md'
            selectionMode='multiple'
            columns={COLUMNS}
            onOpenChange={handleOpenChange}
            onSelect={handleSelect}
          >
            <Tree.Content>{renderRow}</Tree.Content>
          </Tree.Root>
        </div>
      );
    },
  ),
);

/** The pids a row stands for. */
const pidsOf = (node: ProcessNode): readonly string[] =>
  node.process ? [node.process.pid.toString()] : (node.run?.pids ?? node.group?.pids ?? NO_SELECTION);

/** Disclosure, icon, label, then the origin marker, the elapsed time, the status and the terminate control. */
const COLUMNS =
  'var(--dx-half-block-size) var(--dx-block-size) minmax(0, 1fr) min-content min-content min-content var(--dx-block-size)';

type ProcessRowProps = {
  node: TreeNode<ProcessNode>;
  onProcessTerminate?: (process: Process.Process) => void;
};

/**
 * One process: its status glyph (animated, coloured and tooltipped per state), where it runs when that is
 * not this client, its elapsed time and terminate control.
 */
const ProcessRow = ({ node, onProcessTerminate }: ProcessRowProps) => {
  const group = node.item?.group;
  if (group) {
    return <GroupRow node={node} group={group} />;
  }
  const run = node.item?.run;
  if (run) {
    return <RunRow node={node} run={run} />;
  }
  const process = node.item?.process;
  const traced = process && getTracedProcessInfo(process);
  const origin = process && getProcessOrigin(process);
  const status = process && <StatusIcon state={process.state} lost={traced?.lost ?? false} />;
  const icon = node.item?.description?.icon;
  return (
    <Tree.Item node={node}>
      <Tree.ItemIndicator />
      {icon ? <Tree.ItemIcon /> : <Tree.ItemIcon>{status}</Tree.ItemIcon>}
      <Tree.ItemText />
      <span>{origin && <OriginMarker origin={origin} />}</span>
      <span className='text-end ps-1 text-xs text-fg-muted tabular-nums whitespace-nowrap'>
        {process && (
          <ProcessDuration
            state={process.state}
            startedAt={process.startedAt}
            wallTime={process.metrics.wallTime}
            lost={traced?.lost ?? false}
          />
        )}
      </span>
      <span className='flex items-center ps-1'>{icon && status}</span>
      <span>
        {/* A traced process has no live handle here to terminate. */}
        {process && !traced && onProcessTerminate && process.state !== Process.State.TERMINATED && (
          <Button.Root
            icon='ph--x--regular'
            iconOnly
            size='sm'
            variant='ghost'
            label='Actions'
            onClick={(event) => {
              event.stopPropagation();
              onProcessTerminate(process);
            }}
          />
        )}
      </span>
    </Tree.Item>
  );
};

/** A run of several invocations: its state and time span across them, with the invocations folded beneath. */
const RunRow = ({ node, run }: { node: TreeNode<ProcessNode>; run: RunNode }) => {
  const origin = getProcessOrigin(run.first);
  const status = <StatusIcon state={run.state} lost={false} />;
  const icon = node.item?.description?.icon;
  return (
    <Tree.Item node={node}>
      <Tree.ItemIndicator />
      {icon ? <Tree.ItemIcon /> : <Tree.ItemIcon>{status}</Tree.ItemIcon>}
      <Tree.ItemText />
      <span>{origin && <OriginMarker origin={origin} />}</span>
      <span className='text-end ps-1 text-xs text-fg-muted tabular-nums whitespace-nowrap'>
        <ProcessDuration
          state={run.state}
          startedAt={run.startedAt}
          wallTime={(run.completedAt ?? run.startedAt) - run.startedAt}
          lost={false}
        />
      </span>
      <span className='flex items-center ps-1'>{icon && status}</span>
      <span />
    </Tree.Item>
  );
};

/** An object row: no status of its own, so a collapsed one shows that something beneath it runs. */
const GroupRow = ({ node, group }: { node: TreeNode<ProcessNode>; group: GroupNode }) => (
  <Tree.Item node={node}>
    <Tree.ItemIndicator />
    <Tree.ItemIcon />
    <Tree.ItemText />
    <span />
    <span />
    <span className='flex items-center ps-1'>
      {group.active && !node.open && <StatusIcon state={Process.State.RUNNING} lost={false} />}
    </span>
    <span />
  </Tree.Item>
);

type ProcessDurationProps = Pick<Process.Process, 'state' | 'startedAt'> & { wallTime: number; lost: boolean };

/**
 * How long the process has run: counting up each second while RUNNING, its wall time once it has ended, and
 * for a lost one how long it ran before it went silent.
 */
const ProcessDuration = ({ state, startedAt, wallTime, lost }: ProcessDurationProps) => {
  const running = state === Process.State.RUNNING;
  const now = useNow(running);
  if (running) {
    // Whole seconds: a value that ticks once a second would show a fraction it never updates.
    const elapsed = Math.max(0, now - startedAt);
    return <>{elapsed < 60_000 ? `${Math.floor(elapsed / 1_000)}s` : Unit.Duration(elapsed).toString()}</>;
  }
  if (lost || state === Process.State.FAILED || state === Process.State.SUCCEEDED) {
    return <>{Unit.Duration(wallTime).toString()}</>;
  }
  return null;
};

/** Marks a process that does not run in this client: one on EDGE, or one known only from the trace. */
const OriginMarker = ({ origin }: { origin: ProcessOrigin }) => {
  const { t } = Hooks.useTranslation(translationKey);
  const remote = origin.kind === 'remote';
  return (
    <Tooltip.Trigger
      content={
        origin.kind === 'traced'
          ? t('process-traced.label')
          : origin.runtimeName !== undefined
            ? t('process-remote.label', { runtime: origin.runtimeName })
            : t('process-edge.label')
      }
    >
      <Icon.Icon
        size='sm'
        classNames='text-fg-muted'
        icon={remote ? 'ph--cloud--regular' : 'ph--clock-counter-clockwise--regular'}
        data-testid={remote ? 'process-tree.remote' : 'process-tree.traced'}
      />
    </Tooltip.Trigger>
  );
};

const StatusIcon = ({ state, lost }: { state: Process.State; lost: boolean }) => {
  const { t } = Hooks.useTranslation(translationKey);
  return (
    <Tooltip.Trigger content={lost ? t('process-lost.label') : state.toString()}>
      <Icon.Icon
        size='md'
        spin={state === Process.State.RUNNING}
        valence={state === Process.State.FAILED ? 'error' : state === Process.State.SUCCEEDED ? 'success' : undefined}
        icon={Match.value(state).pipe(
          Match.when(Process.State.RUNNING, () => 'ph--spinner-gap--regular'),
          Match.when(Process.State.SUCCEEDED, () => 'ph--check-circle--regular'),
          Match.when(Process.State.FAILED, () => 'ph--warning--regular'),
          Match.when(Process.State.HYBERNATING, () => 'ph--spinner--regular'),
          Match.when(Process.State.IDLE, () => 'ph--moon-stars--regular'),
          Match.when(Process.State.TERMINATING, () => 'ph--x-circle--regular'),
          Match.when(Process.State.TERMINATED, () => 'ph--x-circle--regular'),
          Match.orElse(() => 'ph--spinner-gap--regular'),
        )}
      />
    </Tooltip.Trigger>
  );
};

const sortProcesses = (processes: readonly Process.Process[]): Process.Process[] => {
  return [
    ...processes.filter((process) => [Process.State.RUNNING, Process.State.HYBERNATING].includes(process.state)),
    ...processes.filter((process) => [Process.State.IDLE].includes(process.state)).slice(0, 3),
    ...processes.filter((process) =>
      [Process.State.SUCCEEDED, Process.State.FAILED, Process.State.TERMINATED].includes(process.state),
    ),
  ].sort((left, right) => {
    const leftCompletedAt = Option.getOrElse(left.completedAt, () => Infinity);
    const rightCompletedAt = Option.getOrElse(right.completedAt, () => Infinity);
    return rightCompletedAt - leftCompletedAt;
  });
};

const sortNestedActive = (processes: readonly Process.Process[]): Process.Process[] =>
  processes
    .filter((process) => NESTED_ACTIVE_STATES.has(process.state))
    .sort((left, right) => {
      const priority = (state: Process.State) =>
        state === Process.State.RUNNING ? 0 : state === Process.State.HYBERNATING ? 1 : 2;
      return priority(left.state) - priority(right.state);
    });

/**
 * Builds the process forest, pruned to `maxDepth` from each root. Nested levels surface only still-
 * active processes, so a deep tree stays readable while completed work collapses out of view.
 */
export const buildProcessForest = (
  processes: readonly Process.Process[],
  maxDepth: number,
  runs: ReadonlyMap<string, ProcessRun>,
  describe: ProcessTreeProps['describe'],
): ProcessNode => {
  const pidSet = new Set(processes.map((process) => String(process.pid)));
  const childrenByParent = new Map<string, Process.Process[]>();
  const roots: Process.Process[] = [];

  for (const process of processes) {
    const parent = process.parentPid;
    if (parent === null || !pidSet.has(String(parent))) {
      roots.push(process);
      continue;
    }
    const key = String(parent);
    const siblings = childrenByParent.get(key) ?? [];
    siblings.push(process);
    childrenByParent.set(key, siblings);
  }

  const visit = (process: Process.Process, level: number): ProcessNode => {
    const children = level >= maxDepth ? [] : sortNestedActive(childrenByParent.get(String(process.pid)) ?? []);
    return {
      id: String(process.pid),
      process,
      description: describe?.(process),
      children: children.map((child) => visit(child, level + 1)),
    };
  };

  // A run's root invocations collapse into one node, placed where its newest invocation sorts.
  const runRoots = new Map<string, Process.Process[]>();
  for (const process of roots) {
    const run = runs.get(process.pid);
    if (run) {
      runRoots.set(run.runId, [...(runRoots.get(run.runId) ?? []), process]);
    }
  }
  const root: ProcessNode = { id: ROOT_ID, children: [] };
  const placed = new Set<string>();
  for (const process of sortProcesses(roots)) {
    const runId = runs.get(process.pid)?.runId;
    const invocations = runId !== undefined ? runRoots.get(runId) : undefined;
    if (runId === undefined || invocations === undefined || invocations.length < 2) {
      fileNode(root, visit(process, 1));
      continue;
    }
    if (placed.has(runId)) {
      continue;
    }
    placed.add(runId);
    const ordered = [...invocations].sort((left, right) => left.startedAt - right.startedAt);
    fileNode(root, {
      id: `run:${runId}`,
      description: describe?.(ordered[0]),
      run: { ...summarizeRun(ordered, runs), first: ordered[0], pids: ordered.map((invocation) => invocation.pid) },
      children: ordered.map((invocation) => visit(invocation, 1)),
    });
  }

  return root;
};

/** Adds a root process's node under its groups, each made where its first (most recent) process sorts. */
const fileNode = (root: ProcessNode, node: ProcessNode): void => {
  const pids = pidsOf(node);
  const state = node.process?.state ?? node.run?.state;
  // An idle session waits for its next prompt, so its group has nothing in progress.
  const active = state !== undefined && state !== Process.State.IDLE && !Process.isExited(state);
  let parent = root;
  for (const group of node.description?.groups ?? []) {
    // Prefixed by the parent, since the tree model resolves a node by id alone; encoded, since an id may hold a slash.
    const id = `${parent.id}/${encodeURIComponent(group.id)}`;
    let child = parent.children.find((candidate) => candidate.id === id);
    if (child?.group === undefined) {
      child = { id, group: { ...group, pids: [], active: false }, children: [] };
      parent.children.push(child);
    }
    child.group?.pids.push(...pids);
    if (child.group && active) {
      child.group.active = true;
    }
    parent = child;
  }
  parent.children.push(node);
};
