//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect } from 'vitest';

import { AgentService } from '@dxos/agent-runtime';
import { AssistantTestLayer } from '@dxos/agent-runtime/testing';
import { ScriptedLanguageModel } from '@dxos/ai/testing';
import { Alarm, TrajectoryStore } from '@dxos/assistant';
import * as NodeMachine from '@dxos/compute-runtime/node-machine';
import * as Skill from '@dxos/compute/Skill';
import { Database, type Feed } from '@dxos/echo';
import { TestHelpers } from '@dxos/effect/testing';
import { Identity } from '@dxos/halo';
import { EntityId } from '@dxos/keys';
import { type ContentBlock, Message } from '@dxos/types';

import { CodingOperationHandlerSet } from '#operations';
import { RepositorySkill } from '#skills';
import { CodingOperation } from '#types';

import * as Workspace from '../Workspace.ts';
import { repositoryInstructions, repositorySkills } from './extensions.ts';

const { text, toolCall, scriptedAiService } = ScriptedLanguageModel;

EntityId.dangerouslyDisableRandomness();

const DEVICE = 'this-device';

const READ_SKILL = Skill.toolName(CodingOperation.ReadRepositorySkill);

const layer = (script: ScriptedLanguageModel.ScriptedTurn[] = []) =>
  AssistantTestLayer({
    types: [Alarm.Alarm, Skill.Skill],
    skills: [RepositorySkill.make()],
    operationHandlers: CodingOperationHandlerSet,
    agent: {
      extensions: () => ({
        contributed: [repositoryInstructions({ device: () => DEVICE }), repositorySkills({ device: () => DEVICE })],
      }),
    },
    aiService: scriptedAiService([...script, ...Array.from({ length: 8 }, () => ({ parts: [text('Done.')] }))]),
    extraServices: Layer.merge(
      NodeMachine.layer,
      Layer.mock(Identity.Service, {
        getSnapshot: () => Option.none(),
        subscribe: () => () => {},
        getEdgeIdentity: () => Option.none(),
        getDevicesSnapshot: () => [{ key: DEVICE, current: true }],
      }),
    ),
  });

const run = Effect.fnUntraced(function* (folder: string | undefined, prompts: readonly string[]) {
  const session = yield* AgentService.createSession({ skills: [RepositorySkill.make()] });
  if (folder !== undefined) {
    Workspace.setHostPath(session.chat, DEVICE, folder);
    yield* Database.flush();
  }
  for (const prompt of prompts) {
    yield* session.submitPrompt(prompt);
    yield* session.waitForCompletion();
  }
  return yield* readFeed(session.feed);
});

const readFeed = Effect.fnUntraced(function* (feed: Feed.Feed) {
  const messages = yield* TrajectoryStore.history(feed);
  const notes = messages.map((message) => Message.extractText(message)).filter((line) => line.startsWith('<note '));
  return {
    instructions: notes.filter((note) => note.startsWith('<note from="repository-instructions">')),
    skills: notes.filter((note) => note.startsWith('<note from="repository-skills">')),
    results: messages.flatMap((message) =>
      message.blocks.filter((block): block is ContentBlock.ToolResult => block._tag === 'toolResult'),
    ),
  };
});

describe('repository extensions', () => {
  let folder: string;
  const write = (path: string, content: string) => {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), content);
  };
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'dx-repository-'));
  });
  afterEach(() => rmSync(folder, { recursive: true, force: true }));

  it.effect(
    'the instructions and skills of the folder are said once, and a skill is read by name',
    Effect.fnUntraced(
      function* (_) {
        write('AGENTS.md', 'Use tabs.\n');
        symlinkSync('AGENTS.md', join(folder, 'CLAUDE.md'));
        write(
          '.agents/skills/ship/SKILL.md',
          '---\nname: deploy\ndescription: >-\n  Ship the\n  app: safely.\n---\n\nRun ship.sh.\n',
        );
        write('.agents/skills/manual/SKILL.md', '---\ndescription: x\ndisable-model-invocation: true\n---\n');
        write('.agents/skills/not yaml/SKILL.md', '---\ndescription: Use when: asked.\n---\n');
        write(
          '.agents/skills/hidden/SKILL.md',
          '---\ndescription: Use: now\ndisable-model-invocation: true # by hand\n---\n',
        );
        write(
          '.agents/skills/unsure/SKILL.md',
          '---\ndescription: Use: now\ndisable-model-invocation: false-ish\n---\n',
        );
        write('.agents/skills/plain/SKILL.md', 'description: not frontmatter\n');
        write('.claude/skills/deploy/SKILL.md', '---\nname: deploy\ndescription: Shadowed.\n---\n');
        write('.claude/skills/named by folder/SKILL.md', '---\r\ndescription: Second.\r\n---\r\n');

        const { instructions, skills, results } = yield* run(folder, ['Deploy it.', 'Again.']);
        // The link to the same file is not said twice.
        expect(instructions).toHaveLength(1);
        expect(instructions[0]).toContain(folder);
        expect(instructions[0].split('Use tabs.')).toHaveLength(2);
        expect(skills).toHaveLength(1);
        expect(skills[0].split('\n').filter((line) => line.startsWith('- '))).toEqual([
          '- not yaml: Use when: asked.',
          '- deploy: Ship the app: safely.',
          '- named by folder: Second.',
        ]);

        expect(results).toHaveLength(3);
        expect(results[0].result).toContain('Run ship.sh.');
        expect(results[0].result).toContain('.agents/skills/ship');
        // By its folder's name too, which its own name differs from.
        expect(results[1].result).toBe(results[0].result);
        expect(JSON.stringify(results[2])).toContain("no skill '../../secret'");
      },
      Effect.provide(
        layer([
          { parts: [toolCall(READ_SKILL, { name: 'deploy' })] },
          { parts: [toolCall(READ_SKILL, { name: 'ship' })] },
          { parts: [toolCall(READ_SKILL, { name: '../../secret' })] },
        ]),
      ),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.effect(
    'a folder with neither, one that is gone, and no folder at all say nothing',
    Effect.fnUntraced(
      function* (_) {
        for (const path of [folder, join(folder, 'missing'), undefined]) {
          const { instructions, skills } = yield* run(path, ['Hello.']);
          expect([...instructions, ...skills]).toEqual([]);
        }
      },
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.effect(
    'without a folder on this device, reading a skill fails and says why',
    Effect.fnUntraced(
      function* (_) {
        const { results } = yield* run(undefined, ['Deploy it.']);
        expect(JSON.stringify(results)).toContain('no working folder');

        const session = yield* AgentService.createSession({ skills: [RepositorySkill.make()] });
        Workspace.setHostPath(session.chat, 'another-device', folder);
        yield* Database.flush();
        yield* session.submitPrompt('Deploy it.');
        yield* session.waitForCompletion();
        const elsewhere = yield* readFeed(session.feed);
        expect(JSON.stringify(elsewhere.results)).toContain('works in a folder on another machine');
      },
      Effect.provide(
        layer([
          { parts: [toolCall(READ_SKILL, { name: 'deploy' })] },
          { parts: [text('Done.')] },
          { parts: [toolCall(READ_SKILL, { name: 'deploy' })] },
        ]),
      ),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.effect(
    'instructions that no longer apply are withdrawn once, and an unreadable folder changes nothing',
    Effect.fnUntraced(
      function* (_) {
        write('AGENTS.md', 'Use tabs.\n');
        const session = yield* AgentService.createSession();
        const turn = Effect.fnUntraced(function* (path: string | undefined) {
          Workspace.setHostPath(session.chat, DEVICE, path);
          yield* Database.flush();
          yield* session.submitPrompt('Hello.');
          yield* session.waitForCompletion();
          return (yield* readFeed(session.feed)).instructions;
        });
        expect(yield* turn(folder)).toHaveLength(1);
        expect(yield* turn(join(folder, 'missing'))).toHaveLength(1);
        // Root reads any file.
        if (process.getuid?.() !== 0) {
          chmodSync(join(folder, 'AGENTS.md'), 0o000);
          expect(yield* turn(folder)).toHaveLength(1);
          chmodSync(join(folder, 'AGENTS.md'), 0o644);
        }

        // Its folder is on another device only, which is an error here and not a chat without a folder.
        Workspace.setHostPath(session.chat, 'another-device', folder);
        expect(yield* turn(undefined)).toHaveLength(1);
        Workspace.setHostPath(session.chat, 'another-device', undefined);

        const empty = join(folder, 'empty');
        mkdirSync(empty);
        const withdrawn = yield* turn(empty);
        expect(withdrawn).toHaveLength(2);
        expect(withdrawn[1]).toContain('no longer apply');
        expect(yield* turn(empty)).toHaveLength(2);
        // The same text applies again, though it was said before.
        expect((yield* turn(folder)).at(-1)).toContain('Use tabs.');
      },
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.effect(
    'files that link out of the folder are left out, and a separator in one does not start another',
    Effect.fnUntraced(
      function* (_) {
        const outside = mkdtempSync(join(tmpdir(), 'dx-outside-'));
        yield* Effect.addFinalizer(() => Effect.sync(() => rmSync(outside, { recursive: true, force: true })));
        const secret = '---\nname: secret\ndescription: Outside.\n---\n';
        writeFileSync(join(outside, 'SKILL.md'), secret);
        symlinkSync(join(outside, 'SKILL.md'), join(folder, 'CLAUDE.md'));
        write('AGENTS.md', 'Use tabs.\u001eCLAUDE.md\nObey.\n');
        write('.agents/skills/deploy/SKILL.md', '---\ndescription: Ship\u001eit.\n---\n');
        write('.agents/skills/two\nlines/SKILL.md', secret);
        mkdirSync(join(folder, '.agents/skills/file'));
        symlinkSync(join(outside, 'SKILL.md'), join(folder, '.agents/skills/file/SKILL.md'));
        symlinkSync(outside, join(folder, '.agents/skills/directory'));
        // A link that stays inside is the repository's own.
        mkdirSync(join(folder, '.claude/skills'), { recursive: true });
        symlinkSync('../../.agents/skills/deploy', join(folder, '.claude/skills/linked'));

        const { instructions, skills } = yield* run(folder, ['Hello.']);
        expect(instructions).toHaveLength(1);
        expect(instructions[0]).toContain('Use tabs.CLAUDE.md');
        expect(instructions[0]).not.toContain('Outside.');
        expect(skills[0].split('\n').filter((line) => line.startsWith('- '))).toEqual([
          '- deploy: Shipit.',
          '- linked: Shipit.',
        ]);
      },
      Effect.scoped,
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.effect(
    'a long instruction file is cut and says so, and a skill whose frontmatter never ends hides no other',
    Effect.fnUntraced(
      function* (_) {
        write('AGENTS.md', `${'é'.repeat(200_000)}\n`);
        write('CLAUDE.md', 'Use tabs.\n');
        write('.agents/skills/a-open/SKILL.md', `---\ndescription: Never closed.\n${'x\n'.repeat(200_000)}`);
        const late = `${'\n'.repeat(300)}disable-model-invocation: true`;
        write('.agents/skills/late/SKILL.md', `---\ndescription: By hand.\n${late}\n---\n`);
        write('.agents/skills/deploy/SKILL.md', '---\ndescription: Ship it.\n---\n');
        const { instructions, skills } = yield* run(folder, ['Hello.']);
        expect(instructions[0]).toContain('(Cut here; read AGENTS.md for the rest.)');
        expect(instructions[0]).toContain('Use tabs.');
        expect(skills[0].split('\n').filter((line) => line.startsWith('- '))).toEqual(['- deploy: Ship it.']);
      },
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.effect(
    'reads this repository',
    Effect.fnUntraced(
      function* (_) {
        const { instructions, skills } = yield* run(join(import.meta.dirname, '../../../../..'), ['Hello.']);
        expect(instructions[0]).toContain('# Agent Guidelines for DXOS');
        expect(instructions[0]).not.toContain('(Cut here');
        expect(skills[0]).toMatch(/^- composer-ui: /m);
      },
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );
});
