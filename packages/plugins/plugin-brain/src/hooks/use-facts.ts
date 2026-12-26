//
// Copyright 2026 DXOS.org
//

import { useEffect, useState } from 'react';

import { type Client } from '@dxos/client';
import { type Fact } from '@dxos/echo-memory';
import { type SpaceId } from '@dxos/keys';

import { subscribeFacts } from '../space-facts.ts';

/** The facts of a space's memory, or only those of one `conversation`, live; undefined until they are read. */
export const useFacts = (
  client: Client,
  spaceId: SpaceId | undefined,
  conversation?: string,
): Fact.Fact[] | undefined => {
  const [facts, setFacts] = useState<Fact.Fact[]>();
  useEffect(() => {
    setFacts(undefined);
    if (spaceId === undefined) {
      return;
    }
    return subscribeFacts(client, { spaceId, conversation }, (next) => setFacts([...next]));
  }, [client, spaceId, conversation]);

  return facts;
};
