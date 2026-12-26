//
// Copyright 2026 DXOS.org
//

import { Fact } from '@dxos/echo-memory';
import { type KnownEntity } from '@dxos/pipeline-rdf';

/** What a name can be; other subjects and objects are phrases rather than names. */
const NAMED = ['person', 'org', 'place', 'event'] as const;
export type NamedKind = (typeof NAMED)[number];

const kindOf = (type: Fact.EntityKind | undefined): NamedKind | undefined => NAMED.find((kind) => kind === type);

export type NamedEntity = {
  readonly id: string;
  readonly label: string;
  readonly kind: NamedKind;
  /** Whether it is one of the space's contacts rather than a name only the text gives. */
  readonly linked: boolean;
  readonly facts: number;
};

/** The name a term is; undefined for a phrase. */
const nameOf = (term: Fact.Term): Omit<NamedEntity, 'facts'> | undefined => {
  const kind = term.kind === 'entity' ? kindOf(term.type) : undefined;
  if (term.kind !== 'entity' || !kind) {
    return undefined;
  }
  const label = term.label ?? term.entity;
  const linked = /^(?:echo|did):/.test(term.entity);
  // An unlinked name has a key of its own in every message, so its label is what its mentions share.
  return { id: linked ? term.entity : `${kind}:${label.toLowerCase()}`, label, kind, linked };
};

/** Whether the fact is about the name. */
export const isAbout = ({ assertion }: Fact.Fact, { id, label }: Pick<NamedEntity, 'id' | 'label'>): boolean =>
  [assertion.subject, assertion.object].some(
    (term) =>
      nameOf(term)?.id === id ||
      // The model does not always say what kind of thing a name is.
      (term.kind === 'entity' && !nameOf(term) && (term.label ?? term.entity).toLowerCase() === label.toLowerCase()),
  );

/**
 * The people, organizations, places and events that `facts` are about or a document mentions, and the `contacts` found
 * in the text itself, by kind and then the most mentioned first.
 */
export const namedEntities = (facts: readonly Fact.Fact[], contacts: readonly KnownEntity[] = []): NamedEntity[] => {
  const found = new Map<string, NamedEntity>();
  for (const { iri, label, type } of contacts) {
    const kind = kindOf(type);
    if (kind) {
      found.set(iri, { id: iri, label, kind, linked: true, facts: 0 });
    }
  }
  const listed = new Set(listedFacts(facts));
  for (const fact of facts) {
    // A name that is both subject and object is still in one fact.
    const counted = new Set<string>();
    for (const term of [fact.assertion.subject, fact.assertion.object]) {
      const name = nameOf(term);
      if (name && !counted.has(name.id)) {
        counted.add(name.id);
        const known = found.get(name.id);
        found.set(name.id, { ...name, ...known, facts: (known?.facts ?? 0) + (listed.has(fact) ? 1 : 0) });
      }
    }
  }
  return [...found.values()].sort(
    (left, right) => NAMED.indexOf(left.kind) - NAMED.indexOf(right.kind) || right.facts - left.facts,
  );
};

/** The facts to list: without mentions, and once where two devices read the same text. */
export const listedFacts = (facts: readonly Fact.Fact[]): Fact.Fact[] => [
  ...new Map(
    facts
      .filter((fact) => !Fact.isMention(fact))
      .map((fact) => {
        const { subject, predicate, object } = fact.assertion;
        const { polarity } = fact.factuality;
        return [JSON.stringify([fact.attribution.source, subject, predicate, object, polarity]), fact] as const;
      }),
  ).values(),
];
