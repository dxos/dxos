//
// Copyright 2026 DXOS.org
//

import * as Option from 'effect/Option';

import { Annotation, Type } from '@dxos/echo';
import { type Fact } from '@dxos/echo-memory';
import { type FactGraph } from '@dxos/pipeline-rdf';
import { type TreeNode } from '@dxos/react-ui-graph';
import { Event, Organization, Person } from '@dxos/types';
import { type ChromaticPalette, type Hue, type MessageValence, type NeutralPalette, hues } from '@dxos/ui-types';

export type GroupBy = 'subject' | 'source';

export type Group = {
  /** What the group's facts share: the entity they are about, or the source they were read from. */
  key: string;
  /** Its heading. */
  subject: string;
  facts: Fact.Fact[];
  conflicted: boolean;
  conflictedIds: Set<string>;
};

/** Group facts by subject entity and flag predicate-level conflicts within each group. */
export type GroupOptions = {
  by?: GroupBy;
  /** Heading of a source's group; its speaker and date by default. */
  sourceLabel?: (source: string) => string | undefined;
};

export const groupFacts = (
  facts: Fact.Fact[],
  filter: string,
  { by = 'subject', sourceLabel }: GroupOptions = {},
): Group[] => {
  const needle = filter.trim().toLowerCase();
  const filtered = needle
    ? facts.filter((fact) => {
        const { subject, predicate, object } = fact.assertion;
        return [formatTerm(subject), predicate, formatTerm(object)].some((value) =>
          value.toLowerCase().includes(needle),
        );
      })
    : facts;

  // Conflicts are between facts about one entity, whichever group shows them.
  const conflicting = findConflicts(filtered);

  // Group by the entity slug (so `DXOS`/`dxos` collapse) but remember a display label for the header.
  const groups = new Map<string, Fact.Fact[]>();
  const labelByKey = new Map<string, string>();
  for (const fact of filtered) {
    const key = by === 'source' ? fact.attribution.source : termKey(fact.assertion.subject);
    const list = groups.get(key) ?? [];
    list.push(fact);
    groups.set(key, list);
    if (!labelByKey.has(key)) {
      labelByKey.set(
        key,
        by === 'source'
          ? (sourceLabel?.(key) ??
              [fact.attribution.agent, formatDate(fact.attribution.generatedAtTime)].filter(Boolean).join(' · '))
          : formatTerm(fact.assertion.subject),
      );
    }
  }

  const entries = [...groups.entries()];
  if (by === 'source') {
    // Newest first, as what was just said is what a reader looks for.
    entries.sort(([, [left]], [, [right]]) =>
      right.attribution.generatedAtTime.localeCompare(left.attribution.generatedAtTime),
    );
  }
  return entries.map(([key, facts]) => {
    const conflictedIds = new Set(facts.flatMap(({ id }) => (conflicting.has(id) ? [id] : [])));
    return { key, subject: labelByKey.get(key) ?? key, facts, conflicted: conflictedIds.size > 0, conflictedIds };
  });
};

/** Facts that give one entity's relation different values. */
const findConflicts = (facts: readonly Fact.Fact[]): Set<string> => {
  const byRelation = new Map<string, Fact.Fact[]>();
  for (const fact of facts) {
    const key = JSON.stringify([termKey(fact.assertion.subject), fact.assertion.predicate]);
    const list = byRelation.get(key);
    if (list) {
      list.push(fact);
    } else {
      byRelation.set(key, [fact]);
    }
  }
  return new Set(
    [...byRelation.values()]
      .filter((list) => new Set(list.map(({ assertion }) => termKey(assertion.object))).size > 1)
      .flatMap((list) => list.map(({ id }) => id)),
  );
};

/** The join/grouping key: the entity slug (or literal). Casing variants collapse to one key. */
export const termKey = (term: Fact.Term): string => (term.kind === 'entity' ? term.entity : term.literal);

/** Display form: the preserved surface label, else a prettified slug; literals render verbatim. */
export const formatTerm = (term: Fact.Term): string =>
  term.kind === 'entity' ? (term.label ?? humanize(term.entity)) : term.literal;

/**
 * Convert a {@link FactGraph} into a rooted {@link TreeNode} hierarchy for the tidy-tree renderer.
 * A fact graph is a general (cyclic) graph; the tidy tree needs a hierarchy, so this takes the BFS
 * spanning tree from `rootId` over the undirected edges (each node appears once). Returns `undefined`
 * if the root isn't in the graph.
 */
export const graphToTreeNode = (graph: FactGraph, rootId: string): TreeNode | undefined => {
  const nodeById = new Map(graph.nodes.map((node) => [node.id, node]));
  if (!nodeById.has(rootId)) {
    return undefined;
  }
  const adjacency = new Map<string, string[]>();
  const link = (from: string, to: string) => {
    const list = adjacency.get(from) ?? [];
    list.push(to);
    adjacency.set(from, list);
  };
  for (const edge of graph.edges) {
    link(edge.source, edge.target);
    link(edge.target, edge.source);
  }

  const visited = new Set<string>([rootId]);
  const build = (id: string): TreeNode => {
    const children: TreeNode[] = [];
    for (const neighbour of adjacency.get(id) ?? []) {
      if (!visited.has(neighbour)) {
        visited.add(neighbour);
        children.push(build(neighbour));
      }
    }
    return { id, label: nodeById.get(id)?.label ?? id, ...(children.length > 0 ? { children } : {}) };
  };
  return build(rootId);
};

const ICON_HUES: readonly Hue[] = ['neutral', ...hues];

export type EntityIcon = { readonly icon: string; readonly hue?: Hue };

/** The icon that a type's objects have elsewhere, such as in the navigation tree. */
const typeIcon = (type: Type.AnyEntity): EntityIcon | undefined =>
  Annotation.IconAnnotation.get(Type.getSchema(type)).pipe(
    Option.map(({ icon, hue }) => ({ icon, hue: ICON_HUES.find((known) => known === hue) })),
    Option.getOrUndefined,
  );

/** Icons of the kinds of entity worth telling apart at a glance; a concept or a thing gets none, and a place has no type. */
export const ENTITY_ICONS: Readonly<Partial<Record<Fact.EntityKind, EntityIcon>>> = {
  person: typeIcon(Person.Person),
  org: typeIcon(Organization.Organization),
  place: { icon: 'ph--map-pin--regular' },
  event: typeIcon(Event.Event),
};

/** Render ids like `q3-board-meeting` as `Q3 Board Meeting`. */
export const humanize = (value: string): string =>
  value.replace(/[-_]/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());

export const formatDate = (iso: string): string => iso.slice(0, 10);

/** Map FactBank factuality to a real react-ui palette member. */
export const factualityColor = (
  factuality: Fact.FactualityValue,
): NeutralPalette | ChromaticPalette | MessageValence => {
  switch (factuality) {
    case 'CT+':
      return 'emerald';
    case 'PR+':
      return 'amber';
    case 'PS+':
      return 'sky';
    case 'CT-':
    case 'PR-':
    case 'PS-':
      return 'red';
    case 'CTu':
    case 'Uu':
    default:
      return 'neutral';
  }
};
