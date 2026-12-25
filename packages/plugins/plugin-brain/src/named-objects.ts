//
// Copyright 2026 DXOS.org
//

import { type Fact } from '@dxos/echo-memory';
import { type Contact } from '@dxos/pipeline-conversation';
import { type NamedObject } from '@dxos/ui-editor';

/**
 * The contacts that `facts` are about. A name that two of them go by is left out, since the text does not say which of
 * them it means.
 */
export const namedObjects = (facts: readonly Fact.Fact[], contacts: readonly Contact[]): readonly NamedObject[] => {
  const about = new Set<string>(
    facts.flatMap(({ assertion: { subject, object } }) =>
      [subject, object].flatMap((term) => (term.kind === 'entity' ? [term.entity] : [])),
    ),
  );
  const found = contacts
    .filter(({ id }) => about.has(id))
    // A fixed order, as contacts are read in any.
    .sort((left, right) => left.uri.localeCompare(right.uri));
  const isShared = (name: string, contact: Contact) =>
    found.some((other) => other !== contact && other.names.includes(name));
  return found.map((contact) => ({
    uri: contact.uri,
    names: contact.names.filter((name) => !isShared(name, contact)),
  }));
};
