//
// Copyright 2026 DXOS.org
//

import * as AiError from 'effect/ai/AiError';
import type * as LanguageModel from 'effect/ai/LanguageModel';
import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as Layer from 'effect/Layer';
import * as Stream from 'effect/Stream';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import { EVAL_TOOL_NAME } from '@dxos/agent-code-mode';
import { ScriptedLanguageModel } from '@dxos/ai/testing';
import * as EffectEx from '@dxos/effect/EffectEx';

import * as Store from '../Store.ts';
import * as Agent from './Agent.ts';
import * as CodeIndex from './CodeIndex.ts';
import * as CodeIndexSkill from './CodeIndexSkill.ts';
import * as Log from './Log.ts';
import * as Models from './Models.ts';

const { text, toolCall } = ScriptedLanguageModel;

/** Every request the model was sent, so a test can read what the assistant was told. */
type Requests = ScriptedLanguageModel.ScriptedRequest[];

/** A scripted model that records each request it answers. */
const scripted = (turns: readonly ScriptedLanguageModel.ScriptedTurn[]) => {
  const requests: Requests = [];
  const layer = ScriptedLanguageModel.layer((request, index) => {
    requests.push(request);
    return turns[Math.min(index, turns.length - 1)];
  });
  return { layer, requests };
};

const evalCall = (code: string, id: string) => toolCall(EVAL_TOOL_NAME, { code }, id);

/**
 * These run Composer's real code-mode turn over the real log, store and services; only the model is
 * scripted, since what is under test is what the turn does with its replies.
 */
describe('Agent', () => {
  let dir: string;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'code-index-agent-'));
  });

  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const stackServices = (model: Layer.Layer<LanguageModel.LanguageModel>) => {
    const store = Store.layer(dir);
    return Layer.mergeAll(store, Log.layer(dir), model, CodeIndex.indexLayer.pipe(Layer.provide(store)));
  };

  const stack = (model: Layer.Layer<LanguageModel.LanguageModel>) =>
    Agent.layer.pipe(Layer.provideMerge(stackServices(model)));

  const run = (projectId: string, model: Layer.Layer<LanguageModel.LanguageModel>, prompt = 'show me the layers') =>
    EffectEx.runPromise(
      Effect.gen(function* () {
        const agent = yield* Agent.Agent;
        const log = yield* Log.Log;
        yield* log.createProject({ id: projectId }).pipe(Effect.ignore);
        const outcome = yield* agent.turn({ projectId, text: prompt }).pipe(Effect.result);
        const events = (yield* log.read(projectId)).map((entry) => entry.event);
        const stored = yield* log.getValue(projectId, 'answer');
        return { outcome, events, stored };
      }).pipe(Effect.provide(stack(model)), Effect.scoped),
    );

  test('the model is told about the services and the code index skill', async () => {
    const model = scripted([{ parts: [text('Nothing to show.')] }]);
    const { outcome } = await run('prompt', model.layer);

    expect(outcome._tag).toBe('Success');
    const [request] = model.requests;
    expect(request.tools).toEqual([EVAL_TOOL_NAME]);
    expect(request.system).toContain('const Rdf: Service<');
    expect(request.system).toContain(CodeIndexSkill.KEY);
    // The skill is bound, so the prompt names it with its description.
    expect(request.system).toContain('Search and query this repository');
  });

  test("the model's code reaches the services with `yield*`, and its display reaches the canvas", async () => {
    const code = [
      'const rdf = yield* CodeIndex.Rdf;',
      'const storage = yield* CodeIndex.Storage;',
      'const display = yield* CodeIndex.Display;',
      "const found = yield* rdf.ask('ASK { ?s ?p ?o }');",
      "yield* storage.set('answer', { found });",
      "yield* display.markdown('# Layers', 'Answer');",
      "yield* print('stored', found);",
    ].join('\n');
    const model = scripted([
      { parts: [text('Let me look.'), evalCall(code, 'call-1')] },
      { parts: [text('Shown on the canvas.')] },
    ]);
    const { outcome, events, stored } = await run('services', model.layer);

    expect(outcome._tag).toBe('Success');
    expect(JSON.parse(stored ?? 'null')).toEqual({ found: false });
    expect(events.map((event) => event._tag)).toEqual([
      'UserMessage',
      'AssistantMessage',
      'ToolCall',
      'Presented',
      'ToolResult',
      'AssistantMessage',
      'TurnEnded',
    ]);
    const call = events.find((event) => event._tag === 'ToolCall');
    expect(call?._tag === 'ToolCall' && call.code).toBe(code);
    const presented = events.find((event) => event._tag === 'Presented');
    expect(presented).toMatchObject({ kind: 'markdown', title: 'Answer', content: '# Layers', callId: 'call-1' });
    const result = events.find((event) => event._tag === 'ToolResult');
    expect(result).toMatchObject({ callId: 'call-1', ok: true });
    expect(result?._tag === 'ToolResult' && result.output).toContain('stored false');
  });

  test("the model's code reads the code index skill and its resources", async () => {
    const code = [
      `yield* print(yield* read('${CodeIndexSkill.KEY}'));`,
      `yield* print(yield* read('${CodeIndexSkill.KEY}', 'diagrams.md'));`,
    ].join('\n');
    const model = scripted([{ parts: [evalCall(code, 'docs')] }, { parts: [text('Read them.')] }]);
    const { events } = await run('docs', model.layer);

    const result = events.find((event) => event._tag === 'ToolResult');
    expect(result).toMatchObject({ callId: 'docs', ok: true });
    const output = result?._tag === 'ToolResult' ? result.output : '';
    expect(output).toContain('THE RULE THAT MATTERS');
    expect(output).toContain('`node <id> ["Label"]');
  });

  test('a failing service call fails the code, and the model is told why', async () => {
    const model = scripted([
      {
        parts: [evalCall("const display = yield* CodeIndex.Display;\nyield* display.diagram('not a diagram {');", 'c')],
      },
      { parts: [text('That diagram did not read.')] },
    ]);
    const { outcome, events } = await run('fails-code', model.layer);

    expect(outcome._tag).toBe('Success');
    const result = events.find((event) => event._tag === 'ToolResult');
    expect(result).toMatchObject({ callId: 'c', ok: false });
    expect(events.some((event) => event._tag === 'Presented')).toBe(false);
  });

  test('a reply with inline code links settles as one message', async () => {
    const reply =
      'Defined in <reference ref="sym:x">Obj</reference>, beside <reference ref="mod:y">Obj.ts</reference>.';
    const { events } = await run('links', scripted([{ parts: [text(reply)] }]).layer);

    expect(events.filter((event) => event._tag === 'AssistantMessage')).toMatchObject([{ text: reply }]);
    expect(events.some((event) => event._tag === 'AssistantDelta')).toBe(false);
  });

  test('a turn that names a model the chooser offers runs on that model', async () => {
    const defaultModel = scripted([{ parts: [text('From the default.')] }]);
    const picked = scripted([{ parts: [text('From the pick.')] }]);
    const chooser = Layer.succeed(Models.Chooser, {
      default: 'sonnet',
      choices: [],
      languageModel: (name) => (name === 'haiku' ? picked.layer : undefined),
    });
    const events = await EffectEx.runPromise(
      Effect.gen(function* () {
        const agent = yield* Agent.Agent;
        const log = yield* Log.Log;
        yield* log.createProject({ id: 'picks' });
        yield* agent.turn({ projectId: 'picks', text: 'which model?', model: 'haiku' });
        return (yield* log.read('picks')).map((entry) => entry.event);
      }).pipe(
        Effect.provide(Agent.layer.pipe(Layer.provide(chooser), Layer.provideMerge(stackServices(defaultModel.layer)))),
        Effect.scoped,
      ),
    );

    expect(picked.requests).toHaveLength(1);
    expect(defaultModel.requests).toHaveLength(0);
    expect(events.find((event) => event._tag === 'AssistantMessage')).toMatchObject({ text: 'From the pick.' });
    expect(events.find((event) => event._tag === 'UserMessage')).toMatchObject({ model: 'haiku' });
  });

  test('a model failure fails the turn, with the reason recorded', async () => {
    const model = scripted([
      {
        fail: new AiError.AiError({
          module: 'test',
          method: 'streamText',
          reason: new AiError.UnknownError({ description: 'HTTP 500: model not found' }),
        }),
      },
    ]);
    const { outcome, events } = await run('model-fails', model.layer);

    expect(outcome._tag).toBe('Failure');
    expect(events.at(0)?._tag).toBe('UserMessage');
    expect(events.at(-1)?._tag).toBe('TurnFailed');
  });

  test('a project resumed in a new process carries its earlier prose into the prompt', async () => {
    await run('resumes', scripted([{ parts: [text('The answer is forty-two.')] }]).layer, 'what is the answer?');
    const second = scripted([{ parts: [text('Still forty-two.')] }]);
    const { events } = await run('resumes', second.layer, 'and now?');

    expect(second.requests[0].text).toContain('what is the answer?');
    expect(second.requests[0].text).toContain('The answer is forty-two.');
    expect(events.filter((event) => event._tag === 'UserMessage')).toHaveLength(2);
  });

  test('prose streams to the log as deltas before it settles', async () => {
    const model = scripted([{ parts: [text('A streamed answer in several words.')] }]);
    const live = await EffectEx.runPromise(
      Effect.gen(function* () {
        const agent = yield* Agent.Agent;
        const log = yield* Log.Log;
        yield* log.createProject({ id: 'streams' });
        const tail = yield* log.stream('streams').pipe(
          Stream.takeUntil((entry) => entry.event._tag === 'TurnEnded'),
          Stream.runCollect,
          Effect.forkScoped,
        );
        yield* agent.turn({ projectId: 'streams', text: 'stream it' });
        return (yield* Fiber.join(tail)).map((entry) => entry.event);
      }).pipe(Effect.provide(stack(model.layer)), Effect.scoped),
    );

    const deltas = live.flatMap((event) => (event._tag === 'AssistantDelta' ? [event.delta] : []));
    expect(deltas.join('')).toBe('A streamed answer in several words.');
    expect(live.some((event) => event._tag === 'AssistantMessage')).toBe(true);
  });
});
