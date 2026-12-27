//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { describe, test } from 'vitest';

import * as SampleSpace from '@dxos/app-toolkit/SampleSpace';
import { buildArchive } from '@dxos/app-toolkit/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import * as ArchitectureSpace from '@dxos/plugin-debug/ArchitectureSpace';

import { AGENT_NAME } from '../script.ts';
import { CALL_ANSWER, DISCORD, DISCORD_QUESTION, EMAIL, MAILBOX_NAME, MEETING_NAME, ROUTINE_NAME } from './script.ts';
import { DOCS_SKILLS, Support } from './seed.ts';

type Archived = Record<string, unknown> & { '@type'?: string; 'name'?: string };

/** The objects of a type, named without its `dxn:org.dxos.type.` prefix and version. */
const typed = (objects: readonly Archived[], typename: string) =>
  objects.filter((object) => object['@type']?.startsWith(`dxn:org.dxos.type.${typename}:`));

describe('DXOS Support template', () => {
  test('adds Kai, its three channels and the documents it answers from', { timeout: 120_000 }, async ({ expect }) => {
    const base = ArchitectureSpace.make();
    const definition = SampleSpace.make({
      space: base.space,
      reference: base.reference,
      partials: { ...base.partials, support: Support },
      build: (partials) =>
        Effect.gen(function* () {
          const result = yield* base.build(partials);
          yield* partials.support({ docs: Object.values(result.architecture.docs) });
        }),
    });
    const { json } = await EffectEx.runPromise(buildArchive(definition));
    const archive: { objects: Archived[]; feeds?: { messages?: unknown[] }[] } = JSON.parse(json);
    const { objects } = archive;

    const agents = typed(objects, 'agent');
    expect(agents.map(({ name }) => name)).toEqual([AGENT_NAME]);
    expect(agents[0].enabled).toBe(true);
    const instructions = typed(objects, 'instructions');
    const kai = instructions.find(({ name }) => name === AGENT_NAME);
    for (const key of DOCS_SKILLS) {
      expect(JSON.stringify(kai?.skills)).toContain(key);
    }

    expect(typed(objects, 'mailbox').map(({ name }) => name)).toEqual([MAILBOX_NAME]);
    // The story delivers the email: a seeded one would fire the routine before anyone looks.
    expect((archive.feeds ?? []).flatMap((feed) => feed.messages ?? [])).toEqual([]);
    expect(typed(objects, 'routine').map(({ name }) => name)).toContain(ROUTINE_NAME);

    expect(JSON.stringify(typed(objects, 'discord.channel'))).toContain(DISCORD.channelId);
    expect(typed(objects, 'meeting').map(({ name }) => name)).toEqual([MEETING_NAME]);

    const documents = typed(objects, 'document').map(({ name }) => name);
    for (const name of [EMAIL.doc, DISCORD_QUESTION.doc, CALL_ANSWER.doc]) {
      expect(documents).toContain(name);
    }
  });
});
