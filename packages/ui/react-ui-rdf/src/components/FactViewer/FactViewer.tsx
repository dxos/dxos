//
// Copyright 2026 DXOS.org
//

import React, { type ReactNode, createContext, forwardRef, useContext, useMemo, useRef, useState } from 'react';

import { type Fact } from '@dxos/echo-memory';
import { buildFactGraph, factSourceFromFacts } from '@dxos/pipeline-rdf';
import { Tree } from '@dxos/react-ui-graph';
import { Listbox } from '@dxos/react-ui-list';
import * as Button from '@dxos/react-ui/Button';
import * as Field from '@dxos/react-ui/Field';
import * as Icon from '@dxos/react-ui/Icon';
import * as Input from '@dxos/react-ui/Input';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Status from '@dxos/react-ui/Status';
import * as Tag from '@dxos/react-ui/Tag';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import type * as Util from '@dxos/react-ui/Util';
import { mx } from '@dxos/ui-theme';

import { formatRawFact } from '../../model/index.ts';
import {
  ENTITY_ICONS,
  type Group,
  type GroupBy,
  factualityColor,
  formatDate,
  formatTerm,
  graphToTreeNode,
  groupFacts,
  termKey,
} from '../../types.ts';
import { TurtleSnippet } from '../TurtleSnippet/index.ts';
import { VirtualList } from '../VirtualList/index.ts';
import { factViewerTheme } from './FactViewer.theme.ts';

const styles = factViewerTheme.styles();

type View = 'list' | 'graph';

//
// Context
//

type FactViewerContextValue = {
  facts: Fact.Fact[];
  context?: string;
  predicate?: string;
  groups: Group[];
  graph: ReturnType<typeof graphToTreeNode> | undefined;
  filter: string;
  setFilter: (value: string) => void;
  view: View;
  setView: (view: View) => void;
  /** Whether each fact row also shows the fact as stored, in TriG. */
  turtle: boolean;
  setTurtle: (turtle: boolean) => void;
  groupBy: GroupBy;
  sourceLabel?: (source: string) => string | undefined;
  selected?: string | null;
  onSelect?: (fact: Fact.Fact) => void;
};

const FactViewerContext = createContext<FactViewerContextValue | null>(null);

const useFactViewerContext = (consumer: string): FactViewerContextValue => {
  const context = useContext(FactViewerContext);
  if (!context) {
    throw new Error(`FactViewer.${consumer} must be rendered within FactViewer.Root`);
  }
  return context;
};

//
// Root
//

type FactViewerRootProps = Util.ThemedClassName<{
  facts: Fact.Fact[];
  /** Context entity id; scopes the list and roots the graph. */
  context?: string;
  /** Predicate filter; when set, only facts with this predicate are shown. */
  predicate?: string;
  /** Lists facts by the entity they are about (default), or by the source they were read from, newest first. */
  groupBy?: GroupBy;
  /** What to call a source: the heading of its group, or part of what a fact is attributed to. */
  sourceLabel?: (source: string) => string | undefined;
  /** Id of the selected fact, or null for none; when omitted each group tracks its own. */
  selected?: string | null;
  /** Called with a fact the user picks. */
  onSelect?: (fact: Fact.Fact) => void;
  /** Custom composition; when omitted the default toolbar + list/graph body is rendered. */
  children?: ReactNode;
}>;

/**
 * Viewer for extracted semantic facts with two views: a grouped **list** (by subject entity, with
 * conflicts highlighted) and a **graph** (tidy tree rooted at the context entity). A `context` entity
 * scopes the list and roots the graph; a `predicate` further filters the list. Pure/presentational.
 *
 * Renders a default toolbar + body when given no children; pass children to compose the parts
 * (`FactViewer.Toolbar`, `FactViewer.List`, `FactViewer.Graph`) directly.
 */
const FactViewerRoot = forwardRef<HTMLDivElement, FactViewerRootProps>(
  (
    { classNames, facts, context, predicate, groupBy = 'subject', sourceLabel, selected, onSelect, children },
    forwardedRef,
  ) => {
    const [filter, setFilter] = useState('');
    const [view, setView] = useState<View>('list');
    const [turtle, setTurtle] = useState(false);
    const scoped = useMemo(
      () =>
        facts.filter(
          (fact) =>
            (context == null ||
              termKey(fact.assertion.subject) === context ||
              termKey(fact.assertion.object) === context) &&
            (predicate == null || fact.assertion.predicate === predicate),
        ),
      [facts, context, predicate],
    );
    const groups = useMemo(
      () => groupFacts(scoped, filter, { by: groupBy, sourceLabel }),
      [scoped, filter, groupBy, sourceLabel],
    );
    const graph = useMemo(
      () =>
        context == null ? undefined : graphToTreeNode(buildFactGraph(context, factSourceFromFacts(facts)), context),
      [facts, context],
    );

    const value = useMemo<FactViewerContextValue>(
      () => ({
        facts,
        context,
        predicate,
        groups,
        graph,
        filter,
        setFilter,
        view,
        setView,
        turtle,
        setTurtle,
        groupBy,
        sourceLabel,
        selected,
        onSelect,
      }),
      [facts, context, predicate, groups, graph, filter, view, turtle, groupBy, sourceLabel, selected, onSelect],
    );

    return (
      <FactViewerContext.Provider value={value}>
        <Panel.Root classNames={classNames} ref={forwardedRef}>
          {children ?? (
            <>
              <FactViewerToolbar />
              {view === 'list' ? <FactViewerList /> : <FactViewerGraph />}
            </>
          )}
        </Panel.Root>
      </FactViewerContext.Provider>
    );
  },
);

FactViewerRoot.displayName = 'FactViewer.Root';

//
// Toolbar
//

type FactViewerToolbarProps = Util.ThemedClassName<{
  /** Offers the graph, which needs a `context` entity to root it; off when only the list is composed. */
  views?: boolean;
}>;

const FactViewerToolbar = ({ classNames, views = true }: FactViewerToolbarProps) => {
  const { filter, setFilter, view, setView, turtle, setTurtle } = useFactViewerContext('Toolbar');
  return (
    <Panel.Header>
      <Toolbar.Root classNames={classNames}>
        <Field.Root>
          <Field.Label srOnly>Filter facts</Field.Label>
          <Input.Root
            placeholder='Filter by entity or predicate…'
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          />
        </Field.Root>
        <div className={styles.toolbarSpacer()} />
        <Button.Root
          icon='ph--brackets-curly--regular'
          iconOnly
          label={turtle ? 'Hide source' : 'Show source'}
          variant={turtle ? 'primary' : 'default'}
          disabled={view !== 'list'}
          aria-pressed={turtle}
          data-testid='fact-viewer-turtle'
          onClick={() => setTurtle(!turtle)}
        />
        {views && (
          <>
            <Button.Root
              icon='ph--list--regular'
              iconOnly
              label='List view'
              variant={view === 'list' ? 'primary' : 'default'}
              onClick={() => setView('list')}
            />
            <Button.Root
              icon='ph--graph--regular'
              iconOnly
              label='Graph view'
              variant={view === 'graph' ? 'primary' : 'default'}
              onClick={() => setView('graph')}
            />
          </>
        )}
      </Toolbar.Root>
    </Panel.Header>
  );
};

FactViewerToolbar.displayName = 'FactViewer.Toolbar';

//
// List
//

type FactViewerListProps = Util.ThemedClassName<{
  /** Shown above the groups, and scrolled with them. */
  children?: ReactNode;
}>;

/** A subject group's height before it is measured: its header and a few fact rows. */
const ESTIMATED_GROUP_HEIGHT = 200;

/** Space between groups, and above the first and below the last, in px. */
const GROUP_GAP = 8;

const FactViewerList = ({ classNames, children }: FactViewerListProps) => {
  const { groups } = useFactViewerContext('List');
  // A row like the groups, so that the virtualizer knows how far down they start.
  const lead = children ? 1 : 0;
  const [viewport, setViewport] = useState<HTMLDivElement | null>(null);
  return (
    <Panel.Body asChild>
      <ScrollArea.Root classNames={classNames}>
        <ScrollArea.Viewport classNames={styles.listViewport()} ref={setViewport}>
          {groups.length === 0 ? (
            <>
              {children}
              <Status.Empty>No facts.</Status.Empty>
            </>
          ) : (
            // Groups have no fixed height (a quote, a TriG snippet), so each is measured as it scrolls into view.
            <VirtualList
              count={groups.length + lead}
              getKey={(index) => (index < lead ? 'lead' : `group:${groups[index - lead].key}`)}
              renderItem={(index) => (index < lead ? children : <FactViewerGroup group={groups[index - lead]} />)}
              scrollElement={viewport}
              estimateSize={ESTIMATED_GROUP_HEIGHT}
              gap={GROUP_GAP}
              padding={GROUP_GAP}
            />
          )}
        </ScrollArea.Viewport>
      </ScrollArea.Root>
    </Panel.Body>
  );
};

FactViewerList.displayName = 'FactViewer.List';

//
// Graph
//

type FactViewerGraphProps = Util.ThemedClassName<{}>;

const FactViewerGraph = ({ classNames }: FactViewerGraphProps) => {
  const { graph } = useFactViewerContext('Graph');
  return (
    <Panel.Body classNames={mx(styles.graphContent(), classNames)}>
      {graph ? (
        <Tree data={graph} variant='tidy' margin={80} classNames={styles.graphTree()} />
      ) : (
        <Status.Empty icon='ph--graph--regular'>Select an entity to root the graph.</Status.Empty>
      )}
    </Panel.Body>
  );
};

FactViewerGraph.displayName = 'FactViewer.Graph';

//
// Group
//

type FactViewerGroupProps = Util.ThemedClassName<{ group: Group }>;

const FactViewerGroup = forwardRef<HTMLDivElement, FactViewerGroupProps>(({ classNames, group }, forwardedRef) => {
  const { selected, onSelect } = useContext(FactViewerContext) ?? {};
  const selectedRef = useRef<string>(undefined);
  const handleSelect = (id: string | undefined) => {
    selectedRef.current = id;
    const fact = group.facts.find((fact) => fact.id === id);
    if (fact) {
      onSelect?.(fact);
    }
  };
  return (
    <div data-testid='fact-viewer-group' className={styles.group({ class: mx(classNames) })} ref={forwardedRef}>
      <div className={styles.groupHeader()}>
        <h3>{group.subject}</h3>
        {group.conflicted && (
          <Tag.Tag hue='warning'>
            <span className={styles.groupConflict()}>
              <Icon.Icon icon='ph--warning--regular' size='xs' />
              conflict
            </span>
          </Tag.Tag>
        )}
      </div>
      {/* Bare content, so the list's one ScrollArea scrolls every group and each keeps its natural height. */}
      <Listbox.Root
        items={group.facts.map((fact) => ({ value: fact.id, label: fact.assertion.predicate }))}
        // Every group is given the id, so a pick in one clears the others; an id that is no fact's selects none.
        {...(selected !== undefined && { value: selected ?? '' })}
        // A second click on a fact asks for it again, as its message may have been closed or scrolled away since.
        {...(onSelect
          ? { onValueChange: handleSelect, onDeselect: () => handleSelect(selected ?? selectedRef.current) }
          : {})}
      >
        <Listbox.Content aria-label={group.subject} classNames={styles.groupRows()}>
          {group.facts.map((fact) => (
            <FactViewerRow key={fact.id} fact={fact} conflicting={group.conflictedIds.has(fact.id)} />
          ))}
        </Listbox.Content>
      </Listbox.Root>
    </div>
  );
});

FactViewerGroup.displayName = 'FactViewer.Group';

//
// Term
//

type FactViewerTermProps = Util.ThemedClassName<{ term: Fact.Term }>;

/** The icon of a term that is a phrase or of a kind nobody told. */
const UNKNOWN_ICON = { icon: 'ph--circle-dashed--regular', tone: 'subtle' } as const;

/** A subject or object, with an icon for the sort of thing it is. */
const FactViewerTerm = ({ classNames, term }: FactViewerTermProps) => {
  const kind = term.kind === 'entity' ? term.type : undefined;
  const icon = (kind && ENTITY_ICONS[kind]) ?? UNKNOWN_ICON;
  const label = formatTerm(term);
  return (
    <span className={styles.term({ class: mx(classNames) })} title={label} data-entity-kind={kind}>
      <span className={styles.termIcon()}>
        <Icon.Icon {...icon} size='xs' />
      </span>
      <span className={styles.termLabel()}>{label}</span>
    </span>
  );
};

FactViewerTerm.displayName = 'FactViewer.Term';

//
// Row
//

type FactViewerRowProps = Util.ThemedClassName<{ fact: Fact.Fact; conflicting?: boolean }>;

const FactViewerRow = forwardRef<HTMLDivElement, FactViewerRowProps>(
  ({ classNames, fact, conflicting }, forwardedRef) => {
    const { assertion, factuality, attribution } = fact;
    // A row can render outside a Root (composed by hand), where it has no Turtle toggle.
    const { turtle = false, groupBy = 'subject', sourceLabel } = useContext(FactViewerContext) ?? {};
    const source = useMemo(() => (turtle ? formatRawFact(fact) : undefined), [turtle, fact]);
    // An object's address tells a reader nothing.
    const origin =
      sourceLabel?.(attribution.source) ?? (/^echo:/.test(attribution.source) ? undefined : attribution.source);
    return (
      <Listbox.Item id={fact.id} classNames={styles.row({ conflicting, class: mx(classNames) })} ref={forwardedRef}>
        {assertion.quote && <div className={styles.rowQuote()}>"{assertion.quote}"</div>}

        <div className={styles.rowGrid()}>
          <div className={styles.rowTriple()}>
            <FactViewerTerm term={assertion.subject} />
            <span className={styles.cellDivider()} />
            <span className={styles.cell({ class: 'text-fg-muted' })} title={assertion.predicate}>
              {assertion.predicate}
            </span>
            <span className={styles.cellDivider()} />
            <FactViewerTerm term={assertion.object} />
          </div>

          <div className={styles.rowMeta()}>
            {factuality.confidence != null && (
              <span className={styles.rowConfidence()}>{Math.round(factuality.confidence * 100)}%</span>
            )}
            <Tag.Tag hue={factualityColor(factuality.value)}>{factuality.value}</Tag.Tag>
          </div>
        </div>

        {groupBy !== 'source' && (
          <div className={styles.rowAttribution()}>
            {[attribution.agent, origin, formatDate(attribution.generatedAtTime)].filter(Boolean).join(' · ')}
          </div>
        )}

        {source && (
          <TurtleSnippet data-testid='fact-viewer-turtle-snippet' className={styles.rowTurtle()} source={source} />
        )}
      </Listbox.Item>
    );
  },
);

FactViewerRow.displayName = 'FactViewer.Row';

//
// FactViewer
//

export const FactViewer = {
  Root: FactViewerRoot,
  Toolbar: FactViewerToolbar,
  List: FactViewerList,
  Graph: FactViewerGraph,
  Group: FactViewerGroup,
  Row: FactViewerRow,
};

export type {
  FactViewerGraphProps,
  FactViewerGroupProps,
  FactViewerListProps,
  FactViewerRootProps,
  FactViewerRowProps,
  FactViewerToolbarProps,
};
