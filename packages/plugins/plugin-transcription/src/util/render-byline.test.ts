//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { generateName } from '@dxos/display-name';
import { Message } from '@dxos/types';

import { renderByline } from './render-byline.ts';

const DID = 'did:halo:BTEST';
const IDENTITY_KEY = '0444db334ad50102212e42d4ec4323cf';

const makeLine = (sender: Message.Message['sender']) =>
  Message.make({ sender, blocks: [{ _tag: 'transcript', text: 'Hello.', started: '2026-01-01T00:00:00Z' }] });

describe('renderByline', () => {
  test('names a member by the display name they chose', ({ expect }) => {
    const render = renderByline([{ did: DID, identityKey: IDENTITY_KEY, displayName: 'Ada' }]);
    expect(render(makeLine({ identityDid: DID }), 0)[0]).toBe('###### Ada');
  });

  test('gives a member without a display name a generated one, not their DID', ({ expect }) => {
    const render = renderByline([{ did: DID, identityKey: IDENTITY_KEY }]);
    expect(render(makeLine({ identityDid: DID }), 0)[0]).toBe(`###### ${generateName(IDENTITY_KEY)}`);
  });

  test('a line sent with no DID keeps its own name beside a member that has none', ({ expect }) => {
    const render = renderByline([{ displayName: 'Ada' }]);
    expect(render(makeLine({ name: 'Omar' }), 0)[0]).toBe('###### Omar');
  });
});
