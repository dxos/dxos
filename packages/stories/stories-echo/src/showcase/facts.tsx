//
// Copyright 2026 DXOS.org
//

import React, { useMemo, useState } from 'react';

import { Fact } from '@dxos/echo-memory';
import { FactViewer } from '@dxos/react-ui-rdf';

import { REFERENCE_DATE } from './fixture.ts';
import { type Company, useShowcase } from './ShowcaseProvider.tsx';

// Noon in UTC, as the viewer shows the date of the ISO string, which local midnight can put a day back.
const RECORDED = new Date(
  Date.UTC(REFERENCE_DATE.getFullYear(), REFERENCE_DATE.getMonth(), REFERENCE_DATE.getDate(), 12),
).toISOString();

/** What is known about a company, each fact as if read from its record. */
const createFacts = ({ id, name, statusTitle, people, meeting }: Company): Fact.Fact[] => {
  const company: Fact.EncodedTerm = { kind: 'entity', entity: id, label: name, type: 'org' };
  const assertions: { predicate: string; object: Fact.EncodedTerm }[] = [
    { predicate: 'has status', object: { kind: 'literal', literal: statusTitle } },
    { predicate: 'meets on', object: { kind: 'literal', literal: meeting.start.toLocaleDateString('en-US') } },
    // A predicate for each, as the viewer reads two values of one predicate as a conflict.
    ...people.map((person, index) => ({
      predicate: index === 0 ? 'main contact' : `contact ${index + 1}`,
      object: { kind: 'entity', entity: person.id, label: person.name, type: 'person' } as const,
    })),
  ];
  return Fact.makeMany(
    assertions.map(({ predicate, object }, index) => ({
      id: `${id}-${index}`,
      assertion: { subject: company, predicate, object },
      factuality: { value: 'CT+', polarity: '+' },
      attribution: { source: 'Showcase', generatedAtTime: RECORDED },
      recordedAt: RECORDED,
      extractor: { id: 'showcase', model: 'none', version: '1' },
      sourceHash: id,
    })),
  );
};

/** `FactViewer` from `react-ui-rdf`: the facts about each company, grouped under its name. */
export const FactListView = () => {
  const { companies, selected, onSelect } = useShowcase();
  const facts = useMemo(() => companies.flatMap(createFacts), [companies]);
  const [picked, setPicked] = useState<string>();
  // A company selected elsewhere shows as its first fact, as a list of facts has no row for the company itself.
  const own = facts.filter(({ sourceHash }) => sourceHash === selected);
  const current = own.find(({ id }) => id === picked) ?? own[0];
  return (
    <FactViewer.Root
      facts={facts}
      selected={current?.id ?? null}
      onSelect={(fact) => {
        setPicked(fact.id);
        onSelect(fact.sourceHash);
      }}
    >
      <FactViewer.Toolbar views={false} />
      <FactViewer.List />
    </FactViewer.Root>
  );
};
