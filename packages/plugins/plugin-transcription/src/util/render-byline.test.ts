//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { generateName } from '@dxos/display-name';
import { type Transcript } from '@dxos/types';

import { renderByline } from './render-byline.ts';

const DID = 'did:halo:BTEST';
const IDENTITY_KEY = '0444db334ad50102212e42d4ec4323cf';

const makeLine = (speaker?: Transcript.Speaker): Transcript.Line => ({
  _tag: 'utterance',
  id: 'u1',
  final: true,
  text: 'Hello.',
  start: 0,
  speaker,
  entities: [],
});

describe('renderByline', () => {
  test('names a member by the display name they chose', ({ expect }) => {
    const render = renderByline([{ did: DID, identityKey: IDENTITY_KEY, displayName: 'Ada' }]);
    expect(render(makeLine({ id: DID, actor: { identityDid: DID } }))[0]).toBe('###### Ada');
  });

  test('gives a member without a display name a generated one, not their DID', ({ expect }) => {
    const render = renderByline([{ did: DID, identityKey: IDENTITY_KEY }]);
    expect(render(makeLine({ id: DID, actor: { identityDid: DID } }))[0]).toBe(`###### ${generateName(IDENTITY_KEY)}`);
  });

  test('a line sent with no DID keeps its own name beside a member that has none', ({ expect }) => {
    const render = renderByline([{ displayName: 'Ada' }]);
    expect(render(makeLine({ id: 'omar', actor: { name: 'Omar' } }))[0]).toBe('###### Omar');
  });
  test('a voice nobody named is shown by its label, and one the source did not tell apart as a speaker', ({
    expect,
  }) => {
    const render = renderByline([]);
    expect(render(makeLine({ id: '0' }))[0]).toBe('###### Speaker 0');
    expect(render(makeLine())[0]).toBe('###### Speaker');
  });
});
