//
// Copyright 2026 DXOS.org
//

import { renderHook } from '@testing-library/react';
import { describe, test, vi } from 'vitest';

import { Obj, Ref } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import { EFK, SpaceId } from '@dxos/keys';
import { Person } from '@dxos/types';

import { useActorContact } from './useActorContact.ts';

vi.mock('@dxos/echo-react', () => ({ useQuery: vi.fn(() => []) }));

describe('useActorContact', () => {
  const email = 'alice@example.com';
  const address = EFK.make({ spaceId: SpaceId.random(), mount: 'crm', id: 'people/12' });
  const makeContact = () => Obj.make(Person.Person, { fullName: 'Alice', emails: [{ value: email }] });
  const makeRow = () => Obj.fromJSON(Obj.toJSON(makeContact()), { uri: address });

  test('a contact found by email is named by its address, a row of a mounted source included', async ({ expect }) => {
    const contact = makeContact();
    vi.mocked(useQuery).mockReturnValue([contact]);
    expect(renderHook(() => useActorContact(undefined, { email })).result.current).toBe(Obj.getURI(contact));

    vi.mocked(useQuery).mockReturnValue([await makeRow()]);
    expect(renderHook(() => useActorContact(undefined, { email })).result.current).toBe(address);
  });

  test('a linked contact that is a row of a mounted source is named by its address', async ({ expect }) => {
    vi.mocked(useQuery).mockReturnValue([]);
    const actor = { email, contact: Ref.fromURI(address) };
    expect(renderHook(() => useActorContact(undefined, actor)).result.current).toBe(address);
  });
});
