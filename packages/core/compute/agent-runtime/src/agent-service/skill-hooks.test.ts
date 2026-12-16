//
// Copyright 2026 DXOS.org
//

import { beforeEach, describe, expect, it } from '@effect/vitest';
import * as AiError from 'effect/ai/AiError';
import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as Schema from 'effect/Schema';
import * as TestClock from 'effect/testing/TestClock';

import { ScriptedLanguageModel } from '@dxos/ai/testing';
import { TrajectoryStore } from '@dxos/assistant';
import { SpaceProperties } from '@dxos/client-protocol';
import { ProcessManager } from '@dxos/compute-runtime';
import * as Hook from '@dxos/compute/Hook';
import * as Instructions from '@dxos/compute/Instructions';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Process from '@dxos/compute/Process';
import * as Skill from '@dxos/compute/Skill';
import { Database, Feed, Obj } from '@dxos/echo';
import { TestHelpers } from '@dxos/effect/testing';
import { DXN, EntityId } from '@dxos/keys';
import { Message } from '@dxos/types';

import { AssistantTestLayer } from '../testing/index.ts';
import * as AgentService from './AgentService.ts';
import { type DelegationStrategy } from './delegation-strategy.ts';
import { FAILED_REQUEST_HOOK_TIMEOUT, SESSION_PROCESS_KEY } from './session-process.ts';

EntityId.dangerouslyDisableRandomness();

const InlineHook = Operation.make({
  meta: { key: DXN.make('com.example.operation.inlineHook'), name: 'Inline hook' },
  input: Schema.Struct({}),
  output: Schema.Void,
});

const BackgroundHook = Operation.make({
  meta: { key: DXN.make('com.example.operation.backgroundHook'), name: 'Background hook' },
  input: Schema.Struct({}),
  output: Schema.Void,
});

const QuickHook = Operation.make({
  meta: { key: DXN.make('com.example.operation.quickHook'), name: 'Quick hook' },
  input: Schema.Struct({}),
  output: Schema.Void,
});

const FailingHook = Operation.make({
  meta: { key: DXN.make('com.example.operation.failingHook'), name: 'Failing hook' },
  input: Schema.Struct({}),
  output: Schema.Void,
});

const EveryAgentHook = Operation.make({
  meta: { key: DXN.make('com.example.operation.everyAgentHook'), name: 'Every-agent hook' },
  input: Schema.Struct({}),
  output: Schema.Void,
});

const FollowUpHook = Operation.make({
  meta: { key: DXN.make('com.example.operation.followUpHook'), name: 'Follow-up hook' },
  input: Schema.Struct({}),
  output: Hook.Output,
});

const FailedRequestHook = Operation.make({
  meta: { key: DXN.make('com.example.operation.failedRequestHook'), name: 'Failed-request hook' },
  input: Schema.Struct({}),
  output: Schema.Void,
});

const StalledHook = Operation.make({
  meta: { key: DXN.make('com.example.operation.stalledHook'), name: 'Stalled hook' },
  input: Schema.Struct({}),
  output: Schema.Void,
});

const FOLLOW_UP = 'Check your work once more.';

/**
 * Hook invocations in the order they started and finished, the gate the background hook holds on, and the signal the
 * stalled hook gives when it starts.
 */
type HookLog = {
  events: string[];
  release: () => void;
  released: Promise<void>;
  stall: () => void;
  stalled: Promise<void>;
};

const makeHookLog = (): HookLog => {
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  let stall = () => {};
  const stalled = new Promise<void>((resolve) => {
    stall = resolve;
  });
  return { events: [], release, released, stall, stalled };
};

let hookLog = makeHookLog();

const handlers = OperationHandlerSet.make(
  InlineHook.pipe(Operation.withHandler(() => Effect.sync(() => void hookLog.events.push('inline')))),
  BackgroundHook.pipe(
    Operation.withHandler(() =>
      Effect.gen(function* () {
        hookLog.events.push('background:start');
        yield* Effect.promise(() => hookLog.released);
        hookLog.events.push('background:end');
      }),
    ),
  ),
  FailingHook.pipe(Operation.withHandler(() => Effect.die(new Error('hook failed')))),
  QuickHook.pipe(Operation.withHandler(() => Effect.sync(() => void hookLog.events.push('quick')))),
  EveryAgentHook.pipe(Operation.withHandler(() => Effect.sync(() => void hookLog.events.push('every-agent')))),
  FailedRequestHook.pipe(Operation.withHandler(() => Effect.sync(() => void hookLog.events.push('failed-request')))),
  // Never finishes, as a send to a channel that stopped answering; records being stopped.
  StalledHook.pipe(
    Operation.withHandler(() =>
      Effect.sync(() => {
        hookLog.events.push('stalled');
        hookLog.stall();
      }).pipe(
        Effect.andThen(Effect.never),
        Effect.onInterrupt(() => Effect.sync(() => void hookLog.events.push('stalled:stopped'))),
      ),
    ),
  ),
  // Asks for one more turn, then lets the request end.
  FollowUpHook.pipe(
    Operation.withHandler(() =>
      Effect.sync(() => {
        hookLog.events.push('follow-up');
        return hookLog.events.filter((event) => event === 'follow-up').length === 1 ? { followUp: FOLLOW_UP } : {};
      }),
    ),
  ),
);

const HookSkill = Skill.make({ key: 'com.example.skill.hooks', name: 'Hooks' });
const FailingHookSkill = Skill.make({ key: 'com.example.skill.failingHooks', name: 'Failing hooks' });
// Its hook finishes at once, so its exit can race the agent registering it.
const QuickHookSkill = Skill.make({ key: 'com.example.skill.quickHooks', name: 'Quick hooks' });
const FollowUpSkill = Skill.make({ key: 'com.example.skill.followUp', name: 'Follow-up' });
const FailedRequestSkill = Skill.make({ key: 'com.example.skill.failedRequest', name: 'Failed request' });
const StalledFailureSkill = Skill.make({ key: 'com.example.skill.stalledFailure', name: 'Stalled failure' });

// Every hook here names a skill, so the plugin's hooks are on by default.
const SKILL_HOOKS = 'com.example.plugin.skillHooks';
// Its hook runs for every agent, so the plugin's hooks are off until a setting turns them on.
const EVERY_AGENT = 'com.example.plugin.everyAgent';

const hook = (skill: Skill.Skill, operation: Operation.Definition.Any, async = false): Hook.Declaration => ({
  key: `${String(operation.meta.key)}.hook`,
  event: 'end-request',
  skill: Skill.getKey(skill),
  operation,
  async,
});

const HOOKS = [
  ...Hook.forPlugin(SKILL_HOOKS, [
    hook(HookSkill, InlineHook),
    hook(HookSkill, BackgroundHook, true),
    hook(FailingHookSkill, FailingHook, true),
    hook(QuickHookSkill, QuickHook, true),
    hook(FollowUpSkill, FollowUpHook),
    { ...hook(FailedRequestSkill, InlineHook), key: 'com.example.hook.inlineOnFailedRequest' },
    { ...hook(FailedRequestSkill, FailedRequestHook), event: 'failed-request' },
    { ...hook(StalledFailureSkill, StalledHook), event: 'failed-request' },
    { ...hook(StalledFailureSkill, FailedRequestHook), key: 'com.example.hook.afterStalled', event: 'failed-request' },
  ]),
  ...Hook.forPlugin(EVERY_AGENT, [
    { key: 'com.example.hook.everyAgent', event: 'end-request', operation: EveryAgentHook },
  ]),
];

const TestLayer = AssistantTestLayer({
  operationHandlers: handlers,
  types: [Skill.Skill, Feed.Feed, Message.Message, Instructions.Instructions, SpaceProperties],
  skills: [HookSkill, FailingHookSkill, QuickHookSkill, FollowUpSkill],
  aiService: ScriptedLanguageModel.scriptedAiService(() => ({ parts: [ScriptedLanguageModel.text('Done.')] })),
  agent: { hooks: () => HOOKS },
});

/** The agent process serving the session's chat. */
const agentProcess = Effect.fnUntraced(function* (session: { chat: Obj.Unknown }) {
  const processManager = yield* ProcessManager.ProcessManagerService;
  const [handle] = yield* processManager.list({ target: Obj.getURI(session.chat), key: SESSION_PROCESS_KEY });
  return handle;
});

/** Runs one request with `QuickHookSkill` bound and waits for its process, background hooks included, to finish. */
const runQuickRequest = Effect.fnUntraced(function* (instructions?: Instructions.Instructions) {
  const session = yield* AgentService.createSession({ skills: [QuickHookSkill], instructions });
  yield* session.submitPrompt('Hello.');
  yield* session.waitForCompletion();
  const handle = yield* agentProcess(session);
  yield* Effect.promise(async () => {
    await expect.poll(() => handle.status.state, { timeout: 5_000 }).toBe(Process.State.SUCCEEDED);
  });
});

describe('end-request hooks', () => {
  beforeEach(() => {
    hookLog = makeHookLog();
  });

  it.effect(
    'a background hook does not hold up the request, and the process awaits it before finishing',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* AgentService.createSession({ skills: [HookSkill] });
        yield* session.submitPrompt('Hello.');
        yield* session.waitForCompletion();

        // The request settled while the background hook is still blocked; the inline hook ran first.
        expect(hookLog.events).toEqual(['inline', 'background:start']);
        const handle = yield* agentProcess(session);
        expect(handle.status.state).not.toBe(Process.State.SUCCEEDED);

        hookLog.release();
        yield* Effect.promise(async () => {
          await expect.poll(() => handle.status.state, { timeout: 5_000 }).toBe(Process.State.SUCCEEDED);
        });
        expect(hookLog.events).toEqual(['inline', 'background:start', 'background:end']);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'a background hook still running when the next request ends runs once more after it, never twice at once',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* AgentService.createSession({ skills: [HookSkill] });
        yield* session.submitPrompt('Hello.');
        yield* session.waitForCompletion();
        expect(hookLog.events).toEqual(['inline', 'background:start']);

        // The next prompt's turn runs while the first request's background hook is still blocked.
        yield* session.submitPrompt('Again.');
        yield* session.waitForCompletion();
        expect(hookLog.events).toEqual(['inline', 'background:start', 'inline']);

        // Released, the running copy ends and the run the second request is owed starts after it.
        hookLog.release();
        const handle = yield* agentProcess(session);
        yield* Effect.promise(async () => {
          await expect.poll(() => handle.status.state, { timeout: 5_000 }).toBe(Process.State.SUCCEEDED);
        });
        expect(hookLog.events).toEqual([
          'inline',
          'background:start',
          'inline',
          'background:end',
          'background:start',
          'background:end',
        ]);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    "a hook's follow-up is queued as the next prompt and continues the request",
    Effect.fnUntraced(
      function* (_) {
        const session = yield* AgentService.createSession({ skills: [FollowUpSkill] });
        yield* session.submitPrompt('Hello.');
        yield* session.waitForCompletion();

        // The follow-up ran a second turn, whose end fired the hook again; that one asked for nothing.
        expect(hookLog.events).toEqual(['follow-up', 'follow-up']);
        const messages = yield* TrajectoryStore.messages(session.feed);
        const count = (text: string) => messages.filter((message) => Message.extractText(message) === text).length;
        expect(count(FOLLOW_UP)).toBe(count('Hello.'));
        const followUp = messages.find((message) => Message.extractText(message) === FOLLOW_UP);
        expect(followUp?.blocks[0]).toMatchObject({ disposition: 'synthetic' });
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'a background hook that finishes at once still lets the process finish',
    Effect.fnUntraced(
      function* (_) {
        yield* runQuickRequest();
        // Only this skill's hook fired: the others are scoped to skills the session did not bind, and the
        // every-agent hook's plugin is off with no setting.
        expect(hookLog.events).toEqual(['quick']);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'a failing background hook still lets the process finish',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* AgentService.createSession({ skills: [FailingHookSkill] });
        yield* session.submitPrompt('Hello.');
        yield* session.waitForCompletion();

        const handle = yield* agentProcess(session);
        yield* Effect.promise(async () => {
          await expect.poll(() => handle.status.state, { timeout: 5_000 }).toBe(Process.State.SUCCEEDED);
        });
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'the space turns plugins on and off, and the instructions override it plugin by plugin',
    Effect.fnUntraced(
      function* (_) {
        const properties = yield* Database.add(Obj.make(SpaceProperties, {}));
        Hook.setEnabled(properties, SKILL_HOOKS, false);
        Hook.setEnabled(properties, EVERY_AGENT, true);
        yield* runQuickRequest();
        expect(hookLog.events).toEqual(['every-agent']);

        hookLog = makeHookLog();
        const instructions = yield* Database.add(Instructions.make({}));
        Hook.setEnabled(instructions, SKILL_HOOKS, true);
        Hook.setEnabled(instructions, EVERY_AGENT, false);
        yield* runQuickRequest(instructions);
        expect(hookLog.events).toEqual(['quick']);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );
});

/** A layer whose model fails every call, so each turn fails. */
const failingModelLayer = (skills: Skill.Skill[], delegationStrategy?: DelegationStrategy) =>
  AssistantTestLayer({
    operationHandlers: handlers,
    types: [Skill.Skill, Feed.Feed, Message.Message, Instructions.Instructions, SpaceProperties],
    skills,
    aiService: ScriptedLanguageModel.scriptedAiService(() => ({
      fail: new AiError.AiError({
        module: 'test',
        method: 'generateText',
        reason: new AiError.UnknownError({ description: 'The model is down.' }),
      }),
    })),
    agent: { hooks: () => HOOKS, delegationStrategy },
  });

describe('failed-request hooks', () => {
  beforeEach(() => {
    hookLog = makeHookLog();
  });

  it.effect(
    'a failed-request hook that never finishes is stopped at its deadline, and the request still fails',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* AgentService.createSession({ skills: [StalledFailureSkill] });
        yield* session.submitPrompt('Hello.');
        yield* Effect.promise(() => hookLog.stalled);
        const handle = yield* agentProcess(session);
        const exit = yield* Process.awaitOutput(handle).pipe(Effect.exit, Effect.forkChild);
        yield* TestClock.adjust(FAILED_REQUEST_HOOK_TIMEOUT);

        yield* Fiber.join(exit);
        expect(handle.status.state).toBe(Process.State.FAILED);
        // Stopped, so a send that would have finished late cannot post after the person asked again.
        expect(hookLog.events).toEqual(['stalled', 'stalled:stopped', 'failed-request']);
      },
      Effect.provide(failingModelLayer([StalledFailureSkill])),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'a strategy that dies on the failed turn does not keep the failed-request hooks from running',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* AgentService.createSession({ skills: [FailedRequestSkill] });
        yield* session.submitPrompt('Hello.');
        yield* session.waitForCompletion().pipe(Effect.exit);

        const handle = yield* agentProcess(session);
        yield* Process.awaitOutput(handle).pipe(Effect.exit);
        expect(handle.status.state).toBe(Process.State.FAILED);
        expect(hookLog.events).toEqual(['failed-request']);
      },
      Effect.provide(
        failingModelLayer([FailedRequestSkill], {
          reconcile: () => Effect.succeed([]),
          onComplete: () => Effect.void,
          onTurnFailed: () => Effect.die(new Error('The strategy failed.')),
        }),
      ),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'a turn that fails runs the failed-request hooks instead of the end-request hooks',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* AgentService.createSession({ skills: [FailedRequestSkill] });
        yield* session.submitPrompt('Hello.');
        yield* session.waitForCompletion().pipe(Effect.exit);

        const handle = yield* agentProcess(session);
        yield* Process.awaitOutput(handle).pipe(Effect.exit);
        expect(handle.status.state).toBe(Process.State.FAILED);
        expect(hookLog.events).toEqual(['failed-request']);
      },
      Effect.provide(failingModelLayer([FailedRequestSkill])),
      TestHelpers.provideTestContext,
    ),
  );
});
