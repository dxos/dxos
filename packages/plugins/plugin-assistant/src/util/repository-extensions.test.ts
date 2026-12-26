//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect } from 'vitest';

import { AgentService } from '@dxos/agent-runtime';
import { AssistantTestLayer } from '@dxos/agent-runtime/testing';
import { ScriptedLanguageModel } from '@dxos/ai/testing';
import { Alarm, TrajectoryStore } from '@dxos/assistant';
import * as NodeMachine from '@dxos/compute-runtime/node-machine';
import * as Workspace from '@dxos/compute/Workspace';
import { Database, type Feed } from '@dxos/echo';
import { TestHelpers } from '@dxos/effect/testing';
import { EntityId } from '@dxos/keys';
import { type ContentBlock, Message } from '@dxos/types';

import { REPO_SKILL, repositoryInstructions, repositorySkills } from './repository-extensions.ts';

const { text, toolCall, scriptedAiService } = ScriptedLanguageModel;

EntityId.dangerouslyDisableRandomness();

const DEVICE = 'this-device';

const layer = (script: ScriptedLanguageModel.ScriptedTurn[] = []) =>
  AssistantTestLayer({
    types: [Alarm.Alarm],
    agent: {
      extensions: () => ({ contributed: [repositoryInstructions, repositorySkills] }),
      device: () => DEVICE,
    },
    aiService: scriptedAiService([...script, ...Array.from({ length: 8 }, () => ({ parts: [text('Done.')] }))]),
    extraServices: NodeMachine.layer,
  });

const run = Effect.fnUntraced(function* (folder: string | undefined, prompts: readonly string[]) {
  const session = yield* AgentService.createSession();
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
          '.agents/skills/deploy/SKILL.md',
          '---\nname: deploy\ndescription: >-\n  Ship the\n  app: safely.\n---\n\nRun ship.sh.\n',
        );
        write('.agents/skills/manual/SKILL.md', '---\ndescription: x\ndisable-model-invocation: true\n---\n');
        write('.agents/skills/not yaml/SKILL.md', '---\ndescription: Use when: asked.\n---\n');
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
          '- deploy: Ship the app: safely.',
          '- not yaml: Use when: asked.',
          '- named by folder: Second.',
        ]);

        expect(results).toHaveLength(2);
        expect(results[0].result).toContain('Run ship.sh.');
        expect(results[0].result).toContain('.agents/skills/deploy');
        expect(results[1].result).toContain("no skill '../../secret'");
      },
      Effect.provide(
        layer([
          { parts: [toolCall(REPO_SKILL, { name: 'deploy' })] },
          { parts: [toolCall(REPO_SKILL, { name: '../../secret' })] },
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
