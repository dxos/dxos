//
// Copyright 2026 DXOS.org
//

import { Fact } from '@dxos/echo-memory';
import { Facts, type Support } from '@dxos/pipeline-support';

import { type GeneralFact } from '../fixtures/index.ts';

const ID_PREFIX = 'general:';

export const generalFactId = (key: string): string => `${ID_PREFIX}${key}`;

/** A general fact as Knowledge stores it. `agentLabel` names the rule and section, which a citation shows. */
export const toFact = (entry: GeneralFact, date: string): Fact.Fact =>
  Fact.make({
    id: generalFactId(entry.key),
    assertion: {
      subject: { kind: 'entity', entity: Facts.slug(entry.subject), label: entry.subject },
      predicate: entry.predicate,
      object: { kind: 'entity', entity: Facts.slug(entry.object), label: entry.object },
      quote: entry.text,
    },
    factuality: { value: 'CT+', polarity: '+', confidence: 1 },
    attribution: {
      agent: Facts.slug(entry.subject),
      agentLabel: entry.source,
      source: `rule:${Facts.slug(entry.source)}`,
      generatedAtTime: date,
    },
    recordedAt: date,
    extractor: { id: 'org.dxos.stories.agent.isolation', model: 'recorded', version: '1' },
    sourceHash: entry.key,
  });

const passageOf = (fact: Fact.Fact, title: string, heading: string): Support.Passage => ({
  document: fact.attribution.source,
  title,
  heading,
  text: fact.assertion.quote ?? Fact.termText(fact.assertion.object),
});

const byId = (first: Fact.Fact, second: Fact.Fact): number => first.id.localeCompare(second.id);

/** General facts as passages, ordered by id: memory answers in no fixed order and ties go to the first. */
export const generalPassages = (facts: readonly Fact.Fact[]): Support.Passage[] =>
  [...facts].sort(byId).map((fact) => {
    const [title, ...heading] = (fact.attribution.agentLabel ?? '').split(', ');
    return passageOf(fact, title, heading.join(', '));
  });

/** What a client's earlier messages stated, as passages. */
export const statementPassages = (facts: readonly Fact.Fact[]): Support.Passage[] =>
  [...facts]
    .sort(byId)
    .map((fact) =>
      passageOf(
        fact,
        `Email from ${fact.attribution.agentLabel ?? 'the client'}`,
        fact.attribution.generatedAtTime.slice(0, 10),
      ),
    );
