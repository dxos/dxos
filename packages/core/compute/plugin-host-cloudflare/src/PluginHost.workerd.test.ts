//
// Copyright 2026 DXOS.org
//

import { next as A } from '@automerge/automerge';
import { generateAutomergeUrl, parseAutomergeUrl } from '@automerge/automerge-repo';
import { create } from '@bufbuild/protobuf';
import * as DateTime from 'effect/DateTime';
import * as Effect from 'effect/Effect';
import * as HttpServerRequest from 'effect/http/HttpServerRequest';
import * as HttpServerResponse from 'effect/http/HttpServerResponse';
import * as Layer from 'effect/Layer';
import * as RpcSerialization from 'effect/rpc/RpcSerialization';
import * as RpcServer from 'effect/rpc/RpcServer';
import * as Schema from 'effect/Schema';
import type * as Scope from 'effect/Scope';
import { describe, test } from 'vitest';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as Agent from '@dxos/compute/Agent';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Process from '@dxos/compute/Process';
import { Fibonacci, Reply, ReplyHandler } from '@dxos/compute/testing';
import { Annotation, Type } from '@dxos/echo';
import { TestSchema } from '@dxos/echo/testing';
import * as HostProcessManager from '@dxos/edge-compute/host-process-manager';
import * as EffectEx from '@dxos/effect/EffectEx';
import { invariant } from '@dxos/invariant';
import { DXN, EntityId, PublicKey, SpaceId, URI } from '@dxos/keys';
import {
  type EdgeFunctionEnv,
  ErrorCodec,
  PluginProtocol,
  type ProcessProtocol,
  type WorkingSetService,
} from '@dxos/protocols';
import { QueryResponseSchema } from '@dxos/protocols/buf/dxos/echo/query_pb';

import * as PluginHost from './PluginHost.ts';
import {
  Adopt,
  ALARM_AT,
  CallEcho,
  CurrentSessionOrNone,
  Delegate,
  EchoProcess,
  EchoRpcs,
  Fails,
  Followup,
  Greet,
  Greeter,
  GREETER_WIRE_KEY,
  Hidden,
  Inspect,
  InspectEvent,
  MakeSession,
  Nest,
  NestProbe,
  OtherSkill,
  RecordThenDelegate,
  ResolveRegistry,
  RestrictSession,
  SPAWN_TARGET,
  SpawnWork,
  TEST_PLUGIN_KEY,
  TestFailure,
  TestPlugin,
  TestSkill,
  UseAgent,
  WorkProcess,
} from './testing/index.ts';

const SPACE_ID = 'B2N35FBQKXIOTC5XEOCRVORIYQZHM2IBM';

describe('PluginHost', () => {
  test('describes what the plugin contributes', async ({ expect }) => {
    const catalog = await makeHost().describe();

    expect(catalog.failures).toEqual([]);
    expect(catalog.plugin).toEqual({ key: TEST_PLUGIN_KEY, name: 'Host test' });
    expect(catalog.types.map(({ typename }) => typename)).toEqual([Type.getTypename(TestSchema.Person)]);
    expect(catalog.types[0].jsonSchema).toMatchObject({ type: 'object' });
    expect(catalog.skills).toMatchObject([{ key: TestSkill.key, name: 'Host test', mcpPrompt: true }]);
    expect(catalog.skills[0].tools.length).toBe(1);
    // The skill manager lets an agent enable only a skill that says it may; without the flag a bundled skill is unusable
    // by an agent that starts with the skill manager alone.
    expect(catalog.skills[0].agentCanEnable).toBe(true);
    const operations = JSON.stringify(catalog.operations);
    expect(operations).toContain(String(Reply.meta.key));
  });

  // EDGE runs a bundle's hooks only from its catalog: a hook left out of it never fires once operation-service stops
  // serving the plugin.
  test("lists the plugin's hooks on the operations it serves", async ({ expect }) => {
    const { hooks } = await makeHost().describe();
    expect(hooks).toEqual([
      {
        key: 'org.dxos.hook.hostTest.reply',
        plugin: TEST_PLUGIN_KEY,
        event: 'end-request',
        skill: TestSkill.key,
        operation: String(Reply.meta.key),
        async: true,
      },
    ]);
  });

  // EDGE speaks to a bundle at the version of the host it was published with (EDGE-PLUGINS F-6.9).
  test('reports the protocol version it speaks', async ({ expect }) => {
    expect((await makeHost().describe()).protocolVersion).toBe(PluginProtocol.PROTOCOL_VERSION);
  });

  test('invokes an operation of the primary plugin by key', async ({ expect }) => {
    const host = makeHost();
    expect(await host.invoke({ operationKey: String(Reply.meta.key), input: { hello: 'world' } }, {})).toEqual({
      ok: true,
      output: { hello: 'world' },
    });
    // EDGE names an operation by its bare key.
    expect(await host.invoke({ operationKey: 'com.example.operation.reply', input: 'bare' }, {})).toEqual({
      ok: true,
      output: 'bare',
    });
    // An operation the plugin does not contribute is not found.
    expect(await host.invoke({ operationKey: String(Fibonacci.meta.key), input: {} }, {})).toMatchObject({
      ok: false,
      error: { code: 'operation-not-found' },
    });
  });

  test('activates once per host and reuses it across calls', async ({ expect }) => {
    let made = 0;
    const host = PluginHost.make(() => {
      made++;
      return { primary: TestPlugin() };
    });
    await Promise.all([
      host.invoke({ operationKey: String(Reply.meta.key), input: 1 }, {}),
      host.invoke({ operationKey: String(Reply.meta.key), input: 2 }, {}),
    ]);
    await host.describe();
    expect(made).toBe(1);
  });

  // A tool error reads the same whichever routing ran the operation (operation-service rethrows `ErrorCodec`'s form).
  test("returns the handler's error encoded as operation-service sends it", async ({ expect }) => {
    const result = await makeHost().invoke({ operationKey: String(Fails.meta.key), input: {} }, {});
    expect(result.ok).toBe(false);
    const expected = ErrorCodec.encode(new TestFailure({ context: { uri: 'echo:///missing' } }));
    const encoded = result.ok ? undefined : result.error.encoded;
    expect(encoded && ErrorCodec.decode(encoded).message).toBe(ErrorCodec.decode(expected).message);
    expect(encoded?.name).toBe('TestFailure');
  });

  test('returns failures as data: an unknown operation and an invalid or unserved space', async ({ expect }) => {
    const host = makeHost();
    expect(await host.invoke({ operationKey: 'com.example.operation.missing' }, {})).toMatchObject({
      ok: false,
      error: { code: 'operation-not-found', name: 'OperationNotFoundError' },
    });
    expect(await host.invoke({ operationKey: String(Reply.meta.key), spaceId: 'nope' }, {})).toMatchObject({
      ok: false,
      error: { code: 'invalid-request', message: expect.stringContaining('nope') },
    });
    // A space needs the data bindings, which this host was not given.
    expect(await host.invoke({ operationKey: String(Reply.meta.key), spaceId: SPACE_ID }, {})).toMatchObject({
      ok: false,
      error: { code: 'invalid-request' },
    });
  });

  // The request context operation-service gives a handler (EDGE-PLUGINS F-5.6).
  describe('request context', () => {
    test("forwards the handler's trace events to the sink, between start and end envelopes", async ({ expect }) => {
      const { messages, sink } = collectingSink();
      const result = await makeHost().invoke(
        { operationKey: String(Inspect.meta.key), input: {} },
        {},
        {
          traceSink: sink,
          parentPid: 'parent',
        },
      );
      expect(result).toMatchObject({ ok: true });
      const types = messages.flatMap((message) => message.events.map((event) => event.type));
      expect(types).toEqual(['operation.start', InspectEvent.key, 'operation.end']);
      expect(messages[0].meta).toMatchObject({ parentPid: 'parent' });
    });

    test('a caller-minted pid owns the envelopes', async ({ expect }) => {
      const { messages, sink } = collectingSink();
      await makeHost().invoke(
        { operationKey: String(Inspect.meta.key), input: {} },
        {},
        { traceSink: sink, pid: 'minted' },
      );
      expect(messages).toHaveLength(1);
      expect(messages[0].meta).toMatchObject({ pid: 'minted' });
    });

    // Cancellation is cooperative: the handler sees its signal abort and returns what it did.
    test("aborts the handler's cancellation signal when the caller cancels", async ({ expect }) => {
      const result = await makeHost().invoke(
        { operationKey: String(Inspect.meta.key), input: { waitForCancel: true } },
        {},
        { cancellation: { waitForCancel: () => new Promise((resolve) => setTimeout(resolve, 10)) } },
      );
      expect(result).toMatchObject({ ok: true, output: { cancelled: true } });
    });

    test('pins the ids the handler mints to the seed', async ({ expect }) => {
      const host = makeHost();
      const invoke = () =>
        host.invoke(
          { operationKey: String(Inspect.meta.key), input: {} },
          {},
          { idSeed: { time: 1_700_000_000_000, seed: 7 } },
        );
      const [first, second] = [await invoke(), await invoke()];
      expect(first).toMatchObject({ ok: true });
      expect(first).toEqual(second);
    });

    // The invoked handler gets every service of the invocation; an operation it runs in process gets only what it
    // declares, as any host runs it.
    test('an in-process nested operation gets a fresh context of what it declares', async ({ expect }) => {
      const result = await makeHost().invoke({ operationKey: String(NestProbe.meta.key), input: {} }, {}, {});
      expect(result).toMatchObject({
        ok: true,
        output: {
          outer: { capabilities: true, trace: true, operations: true, cancellation: true, registry: true },
          // What a handler reaches without declaring it stays: `Operation.Service` and compute's optional reads.
          inner: { capabilities: false, trace: false, operations: true, cancellation: true, registry: true },
        },
      });
    });

    // operation-service derives a nested invocation's seed from the parent's stream, and the parent continues on it.
    test('an in-process nested operation draws its ids as operation-service does', async ({ expect }) => {
      const host = makeHost();
      const idSeed = { time: 1_700_000_000_000, seed: 7 };
      const nested = await host.invoke({ operationKey: String(Nest.meta.key), input: {} }, {}, { idSeed });

      // The parent mints its pid, then draws the child's seed; the child mints its pid, then the id it returns.
      EntityId.dangerouslySetSeed(idSeed.time, idSeed.seed);
      EntityId.random();
      const childSeed = { time: idSeed.time, seed: fnv1a(EntityId.random()) };
      EntityId.dangerouslySetSeed(childSeed.time, childSeed.seed);
      const [, inner, after] = [EntityId.random(), EntityId.random(), EntityId.random()];
      expect(nested).toEqual({ ok: true, output: { inner, after } });
    });

    test('a conversation needs a space, whose database holds it', async ({ expect }) => {
      expect(
        await makeHost().invoke(
          { operationKey: String(Inspect.meta.key), input: {} },
          {},
          {
            conversation: 'echo://B2N35FBQKXIOTC5XEOCRVORIYQZHM2IBM/01KABCDEFGHJKMNPQRSTVWXYZ0',
          },
        ),
      ).toMatchObject({
        ok: false,
        error: { code: 'invalid-request', message: expect.stringContaining('conversation') },
      });
    });
  });

  // The bundle runs no process: an operation gets `Agent.Service` only from the session EDGE passes, and every verb
  // is served there (EDGE spec `org.dxos.edge.agent-service-bridge`).
  describe('agent service', () => {
    test(
      'every verb an operation calls is served by the session EDGE passes',
      { timeout: 20_000 },
      async ({ expect }) => {
        const { host, env, spaceId, uri } = await sessionInSpace();
        const receiver = `echo://${spaceId}/01KRECEIVERSESSION000000000`;
        const info = {
          ...processInfo(spaceId, SESSION_PID, 'session'),
          params: {
            name: null,
            annotations: Annotation.buildDictionary((dictionary) => {
              Annotation.setDictionary(dictionary, Process.TargetAnnotation, URI.make(uri));
              Annotation.setDictionary(dictionary, Process.HarnessHostAnnotation, true);
            }),
          },
        };
        const fake = makeAgentSession(
          {
            currentSession: async () => uri,
            submitPrompt: async () => null,
            delegate: async () => ({ session: receiver }),
          },
          { list: async () => [info], status: async () => info },
        );
        const result = await host.invoke(
          { operationKey: String(UseAgent.meta.key), spaceId, input: { text: 'Reply in the thread.' } },
          env,
          { conversation: uri, agent: fake.session, services: fake.services },
        );
        expect(result).toEqual({ ok: true, output: { session: uri, delegated: receiver, thread: null } });
        const current = [
          ['currentSession', []],
          ['currentAgent', []],
          ['currentThread', []],
        ];
        expect(fake.calls).toMatchObject([
          ...current,
          ['submitPrompt', [uri, [{ _tag: 'text', text: 'Reply in the thread.' }], {}]],
          // The alarm goes to the session's live process, found in EDGE's process list (EDGE spec D-26).
          ...current,
          ['process.list', [{}]],
          ['process.status', [{ spaceId, pid: SESSION_PID }]],
          ['process.status', [{ spaceId, pid: SESSION_PID }]],
          ['setAlarm', [new Date(ALARM_AT).getTime(), 'Reply in the thread.']],
          ...current,
          ['currentSession', []],
          ['delegate', [{ target: { kind: 'session' }, purpose: 'Reply in the thread.' }]],
          ...current,
        ]);
      },
    );

    test('a session is not opened with a restriction EDGE would drop', { timeout: 20_000 }, async ({ expect }) => {
      const { host, env, spaceId, uri } = await sessionInSpace();
      const fake = makeAgentSession({ currentSession: async () => uri, open: async () => null });
      expect(
        await host.invoke({ operationKey: String(RestrictSession.meta.key), spaceId, input: {} }, env, {
          conversation: uri,
          agent: fake.session,
        }),
      ).toEqual({ ok: true, output: { refused: true } });
      expect(fake.calls.map(([verb]) => verb)).not.toContain('open');
    });

    test("the session's own failure keeps its type across the boundary", { timeout: 20_000 }, async ({ expect }) => {
      const { host, env, spaceId, uri } = await sessionInSpace();
      const fake = makeAgentSession({
        currentSession: async () => {
          throw new Agent.NoCurrentSessionError();
        },
      });
      expect(
        await host.invoke({ operationKey: String(CurrentSessionOrNone.meta.key), spaceId, input: {} }, env, {
          conversation: uri,
          agent: fake.session,
        }),
      ).toEqual({ ok: true, output: { session: null } });
    });

    test("a spawned process is driven through EDGE's process manager", { timeout: 20_000 }, async ({ expect }) => {
      const { host, env, spaceId, uri } = await sessionInSpace();
      const info = processInfo(spaceId, '01KSPAWNEDPROCESS0000000000', WorkProcess.key);
      const fake = makeAgentSession(
        { currentSession: async () => uri },
        {
          spawn: async () => info,
          status: async () => ({ ...info, state: 'TERMINATED', completedAt: 2 }),
          terminate: async () => null,
        },
      );
      const result = await host.invoke({ operationKey: String(SpawnWork.meta.key), spaceId, input: {} }, env, {
        conversation: uri,
        agent: fake.session,
        services: fake.services,
      });
      expect(result).toEqual({ ok: true, output: { pid: info.pid, state: 'TERMINATED' } });
      const processCalls = fake.calls.filter(([name]) => name.startsWith('process.'));
      // The host stamps the caller's session over the target the spawn named, as EDGE's spawn verb did.
      expect(processCalls[0]).toMatchObject([
        'process.spawn',
        [{ key: WorkProcess.key, annotations: { 'org.dxos.process.target': uri } }],
      ]);
      expect(processCalls.slice(1).filter(([name]) => name !== 'process.list')).toEqual([
        ['process.terminate', [{ spaceId, pid: info.pid }, null]],
        ['process.status', [{ spaceId, pid: info.pid }]],
      ]);
      expect(SPAWN_TARGET).not.toBe(uri);
    });

    test(
      "a spawned process's RPC goes to its host through EDGE's process manager",
      { timeout: 20_000 },
      async ({ expect }) => {
        const { host, env, spaceId, uri } = await sessionInSpace();
        const info = processInfo(spaceId, '01KECHOPROCESS0000000000000', EchoProcess.key);
        const served: unknown[] = [];
        const fake = makeAgentSession(
          { currentSession: async () => uri },
          {
            spawn: async () => info,
            rpc: (target, request) => {
              served.push(target);
              return serveEcho(request);
            },
          },
        );
        const result = await host.invoke(
          { operationKey: String(CallEcho.meta.key), spaceId, input: { text: 'hi' } },
          env,
          { conversation: uri, agent: fake.session, services: fake.services },
        );
        expect(result).toEqual({ ok: true, output: { echoed: 'HI' } });
        expect(served).toEqual([{ spaceId, pid: info.pid }]);
      },
    );

    test(
      'without a session from EDGE, an operation that acts for its session is refused',
      { timeout: 20_000 },
      async ({ expect }) => {
        const { host, env, spaceId, uri } = await sessionInSpace();
        expect(
          await host.invoke({ operationKey: String(UseAgent.meta.key), spaceId, input: { text: 'hi' } }, env, {
            conversation: uri,
            services: makeAgentSession({}).services,
          }),
        ).toMatchObject({ ok: false, error: { message: 'Not running in a session' } });
      },
    );
  });

  // A skill bound by registry URI resolves only through the invocation's registry, as on operation-service.
  describe('registry', () => {
    test(
      "holds the primary's skills and operation records, and no other plugin's",
      { timeout: 20_000 },
      async ({ expect }) => {
        const spaceId = SpaceId.random();
        const result = await makeHost().invoke(
          { operationKey: String(ResolveRegistry.meta.key), spaceId, input: {} },
          makeSpaceEnv(spaceId),
        );
        expect(result).toMatchObject({ ok: true, output: { own: TestSkill.key, other: null } });
        const operations = result.ok ? JSON.stringify(result.output) : '';
        expect(operations).toContain(String(Reply.meta.key));
        expect(operations).toContain(String(ResolveRegistry.meta.key));
        expect(operations).not.toContain(String(Fibonacci.meta.key));
        expect(operations).not.toContain(String(Hidden.meta.key));
      },
    );

    test(
      "resolves another plugin's skill by registry URI from EDGE's registry",
      { timeout: 20_000 },
      async ({ expect }) => {
        const spaceId = SpaceId.random();
        const result = await makeHost().invoke(
          { operationKey: String(ResolveRegistry.meta.key), spaceId, input: {} },
          {
            ...makeSpaceEnv(spaceId),
            REGISTRY: makeEdgeRegistry({
              skills: [
                { key: OtherSkill.key, name: 'Other plugin', mcpPrompt: false, tools: [] },
                // The primary's own definition wins over EDGE's record of the same key.
                { key: TestSkill.key, name: 'Stale copy', mcpPrompt: false, tools: [] },
              ],
            }),
          },
        );
        expect(result).toMatchObject({ ok: true, output: { own: TestSkill.key, other: OtherSkill.key } });
      },
    );

    test(
      'an EDGE registry that cannot be read costs only what it would have answered',
      { timeout: 20_000 },
      async ({ expect }) => {
        const spaceId = SpaceId.random();
        const failing = () => Promise.reject(new Error('registry down'));
        const result = await makeHost().invoke(
          { operationKey: String(ResolveRegistry.meta.key), spaceId, input: {} },
          { ...makeSpaceEnv(spaceId), REGISTRY: { resolveType: failing, listTypes: failing, listSkills: failing } },
        );
        expect(result).toMatchObject({ ok: true, output: { own: TestSkill.key, other: null } });
      },
    );

    // A pending `waitForCancel` pins the invocation until its stub is disposed.
    test('a skill that fails to make leaves no cancellation wait pending', { timeout: 20_000 }, async ({ expect }) => {
      let waiting = false;
      let disposed = false;
      const cancellation: PluginProtocol.CancellationSignal & Disposable = {
        waitForCancel: () => {
          waiting = true;
          return new Promise<void>(() => {});
        },
        [Symbol.dispose]: () => {
          disposed = true;
        },
      };
      const spaceId = SpaceId.random();
      const result = await PluginHost.make(() => ({ primary: BrokenSkillPlugin() })).invoke(
        { operationKey: String(Reply.meta.key), spaceId, input: {} },
        makeSpaceEnv(spaceId),
        { cancellation },
      );
      expect(result).toMatchObject({ ok: false, error: { message: expect.stringContaining('No skill.') } });
      expect(disposed).toBe(waiting);
    });
  });

  test('an operation whose schema cannot be serialized leaves no cancellation wait pending', async ({ expect }) => {
    let waiting = false;
    let disposed = false;
    const cancellation: PluginProtocol.CancellationSignal & Disposable = {
      waitForCancel: () => {
        waiting = true;
        return new Promise<void>(() => {});
      },
      [Symbol.dispose]: () => {
        disposed = true;
      },
    };
    const result = await PluginHost.make(() => ({ primary: UnserializablePlugin() })).invoke(
      { operationKey: String(Unserializable.meta.key), input: {} },
      {},
      { cancellation },
    );
    expect(result).toMatchObject({ ok: false, error: { message: expect.stringContaining('No JSON Schema.') } });
    expect(disposed).toBe(waiting);
  });

  // Services only EDGE holds, and other plugins' operations (EDGE-PLUGINS F-5.7).
  describe('host services', () => {
    test('a handler reaches a service EDGE serves, its methods and streams', async ({ expect }) => {
      const calls: unknown[] = [];
      const services: PluginProtocol.HostServices = {
        descriptors: [{ key: Greeter.key, streams: ['names'] }],
        host: {
          call: async (service, method, args) => {
            calls.push([service, method, ...args]);
            return method === 'names'
              ? { ok: true, value: ['Ada', 'Grace'] }
              : { ok: true, value: `Hello, ${String(args[0])}` };
          },
        },
      };
      const result = await makeHost().invoke({ operationKey: String(Greet.meta.key), input: {} }, {}, { services });
      expect(result).toEqual({ ok: true, output: ['Hello, Ada', 'Hello, Grace'] });
      expect(calls).toEqual([
        [Greeter.key, 'names'],
        [Greeter.key, 'greet', 'Ada'],
        [Greeter.key, 'greet', 'Grace'],
      ]);
    });

    test("a plugin's adapter builds the service from its wire service, over the generic proxy", async ({ expect }) => {
      const calls: unknown[] = [];
      const services: PluginProtocol.HostServices = {
        descriptors: [{ key: Greeter.key, streams: ['names'] }, { key: GREETER_WIRE_KEY }],
        host: {
          call: async (service, method, args) => {
            calls.push([service, method, ...args]);
            return method === 'names' ? { ok: true, value: ['Ada'] } : { ok: true, value: `Hi, ${String(args[0])}` };
          },
        },
      };
      const result = await makeHost().invoke({ operationKey: String(Greet.meta.key), input: {} }, {}, { services });
      expect(result).toEqual({ ok: true, output: ['Hi, Ada (adapted)'] });
      expect(calls).toEqual([
        [GREETER_WIRE_KEY, 'names'],
        [GREETER_WIRE_KEY, 'greet', 'Ada'],
      ]);
    });

    test('a service failure fails the handler with its message', async ({ expect }) => {
      const services: PluginProtocol.HostServices = {
        descriptors: [{ key: Greeter.key, streams: ['names'] }],
        host: { call: async () => ({ ok: false, error: { code: 'failed', message: 'The bot is offline.' } }) },
      };
      expect(
        await makeHost().invoke({ operationKey: String(Greet.meta.key), input: {} }, {}, { services }),
      ).toMatchObject({ ok: false, error: { message: expect.stringContaining('The bot is offline.') } });
    });

    test('a service EDGE does not serve is not found', async ({ expect }) => {
      expect(await makeHost().invoke({ operationKey: String(Greet.meta.key), input: {} }, {})).toMatchObject({
        ok: false,
        error: { message: expect.stringContaining('Service not found') },
      });
    });

    test("a scheduled followup's failure does not fail its caller", async ({ expect }) => {
      const operations: PluginProtocol.OperationHost = {
        invoke: async () => ({ ok: false, error: { code: 'failed', message: 'The followup failed.' } }),
      };
      const host = makeHost();
      expect(await host.invoke({ operationKey: String(Followup.meta.key), input: {} }, {}, { operations })).toEqual({
        ok: true,
        output: { done: true },
      });
      expect(await host.invoke({ operationKey: String(Followup.meta.key), input: {} }, {})).toEqual({
        ok: true,
        output: { done: true },
      });
    });

    // In process the callee's output is the caller's own object, as operation-service returns it.
    test('an in-process call returns a live object', async ({ expect }) => {
      expect(await makeHost().invoke({ operationKey: String(Adopt.meta.key), input: {} }, {})).toEqual({
        ok: true,
        output: { live: true },
      });
    });

    test("runs its own operations in process and other plugins' through EDGE", async ({ expect }) => {
      const invoked: unknown[] = [];
      const operations: PluginProtocol.OperationHost = {
        invoke: async (operationKey, input, options) => {
          invoked.push({ operationKey, input, options });
          return { ok: true, output: { result: '55' } };
        },
      };
      const result = await makeHost().invoke(
        { operationKey: String(Delegate.meta.key), input: { n: 10 } },
        {},
        { operations, pid: 'outer' },
      );
      expect(result).toEqual({ ok: true, output: { reply: { n: 10 }, fibonacci: { result: '55' } } });
      expect(invoked).toEqual([
        { operationKey: 'com.example.operation.fib', input: { iterations: 10 }, options: { parentPid: 'outer' } },
      ]);
    });

    // A cloud run's handler reads and writes the space, so its nested calls run with a database and a space id.
    test("in a space, reaches EDGE for another plugin's operation and not its own", async ({ expect }) => {
      const spaceId = SpaceId.random();
      const invoked: unknown[] = [];
      const operations: PluginProtocol.OperationHost = {
        invoke: async (operationKey, input, options) => {
          invoked.push({ operationKey, input, options });
          return { ok: true, output: { result: '55' } };
        },
      };
      const result = await makeHost().invoke(
        { operationKey: String(Delegate.meta.key), spaceId, input: { n: 10 } },
        makeSpaceEnv(spaceId),
        { operations, pid: 'outer' },
      );
      expect(result).toEqual({ ok: true, output: { reply: { n: 10 }, fibonacci: { result: '55' } } });
      expect(invoked).toEqual([
        {
          operationKey: 'com.example.operation.fib',
          input: { iterations: 10 },
          options: { spaceId, parentPid: 'outer' },
        },
      ]);
    });

    // A callee that declares `Agent.Service` works for the caller's session, so EDGE needs the caller's target to pass on.
    test("a nested call starts after the caller's writes reach its working set, and the caller takes the callee's", async ({
      expect,
    }) => {
      const spaceId = SpaceId.random();
      const held = new Set<string>();
      let gets = 0;
      const workingSet: WorkingSetService = {
        get: async () => {
          gets++;
          return { rows: [] };
        },
        put: async (report) => {
          report.rows.forEach((row) => row.objectId !== undefined && held.add(row.objectId));
        },
      };
      let heldAtCall: string[] = [];
      const operations: PluginProtocol.OperationHost = {
        invoke: async () => {
          heldAtCall = [...held];
          return { ok: true, output: { result: '1' } };
        },
      };
      const result = await makeHost().invoke(
        { operationKey: String(RecordThenDelegate.meta.key), spaceId, input: { name: 'Ada' } },
        makeSpaceEnv(spaceId),
        { operations, workingSet },
      );
      invariant(result.ok, 'the operation failed');
      const { id } = Schema.decodeUnknownSync(Schema.Struct({ id: Schema.String }))(result.output);
      expect(heldAtCall).toEqual([id]);
      // One get seeds the invocation; one after the call takes what the callee wrote.
      expect(gets).toBe(2);
    });
  });
});

/** FNV-1a of an id, as operation-service derives a nested invocation's seed. */
const fnv1a = (id: string): number => {
  let hash = 2166136261;
  for (let index = 0; index < id.length; index++) {
    hash ^= id.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
};

/** The part of a `Trace.Message` JSON the tests read. */
const SinkMessage = Schema.Struct({
  meta: Schema.Struct({ pid: Schema.String, parentPid: Schema.optional(Schema.String) }),
  events: Schema.Array(Schema.Struct({ type: Schema.String })),
});

/** A trace sink that keeps what it is sent. */
const collectingSink = () => {
  const messages: Schema.Schema.Type<typeof SinkMessage>[] = [];
  return {
    messages,
    sink: { write: (message: object) => void messages.push(Schema.decodeUnknownSync(SinkMessage)(message)) },
  };
};

/** Adds the `Symbol.dispose` a Workers RPC result carries, which the host's data services release with `using`. */
const disposable = <T extends object>(value: T): T & Disposable => Object.assign(value, { [Symbol.dispose]: () => {} });

/** EDGE's document store for one space, in memory, whose root starts with no objects. */
class MemoryDataService implements EdgeFunctionEnv.DataService {
  readonly #documents = new Map<string, A.Doc<Record<string, unknown>>>();
  readonly #spaceKey = PublicKey.random();
  readonly #rootDocumentId: string;

  constructor(spaceId: SpaceId) {
    this.#rootDocumentId = this.#create(
      A.from<Record<string, unknown>>({
        version: 1,
        access: { spaceId, spaceKey: this.#spaceKey.toHex() },
        objects: {},
        links: {},
      }),
    );
  }

  async getSpaceMeta() {
    return disposable({ spaceKey: this.#spaceKey.toHex(), rootDocumentId: this.#rootDocumentId });
  }

  async getDocuments(_ctx: EdgeFunctionEnv.TraceContext, _spaceId: SpaceId, documentIds: string[]) {
    return disposable(
      documentIds.flatMap((documentId) => {
        const document = this.#documents.get(documentId);
        return document === undefined ? [] : [{ documentId, data: A.save(document) }];
      }),
    );
  }

  async execQuery() {
    return disposable(create(QueryResponseSchema, { results: [] }));
  }

  async createDocument() {
    return disposable({ documentId: this.#create(A.init()) });
  }

  async changeDocument(_ctx: EdgeFunctionEnv.TraceContext, _spaceId: SpaceId, documentId: string, changes: Uint8Array) {
    const document = this.#documents.get(documentId);
    if (document === undefined) {
      throw new Error(`No document ${documentId}`);
    }
    this.#documents.set(documentId, A.loadIncremental(document, changes));
  }

  #create(document: A.Doc<Record<string, unknown>>): string {
    const { documentId } = parseAutomergeUrl(generateAutomergeUrl());
    this.#documents.set(documentId, document);
    return documentId;
  }
}

/** Fails any call: the registry test reads no feed and calls no model. */
const unserved = async (): Promise<never> => {
  throw new Error('Not served by this test.');
};

/** The data bindings a space-scoped invocation needs, over one in-memory space. */
const makeSpaceEnv = (spaceId: SpaceId): PluginProtocol.Env => ({
  DATA_SERVICE: new MemoryDataService(spaceId),
  QUEUE_SERVICE: { queryQueue: unserved, insertIntoQueue: unserved, deleteFromQueue: unserved },
  AI_SERVICE: { fetch: unserved },
});

/** An operation whose input schema throws when serialized to JSON Schema, as the host does before running it. */
const Unserializable = Operation.make({
  meta: { key: DXN.make('com.example.operation.hostTest.unserializable'), name: 'Unserializable' },
  input: Schema.Struct({
    name: Schema.String.check(
      Schema.makeFilter((name: string) => name.length > 0, {
        toJsonSchema: () => {
          throw new Error('No JSON Schema.');
        },
      }),
    ),
  }),
  output: Schema.Struct({}),
});

const UnserializablePlugin = Plugin.define(
  Plugin.makeMeta({ key: DXN.make('org.dxos.plugin.hostTestUnserializable'), name: 'Unserializable' }),
).pipe(
  Plugin.addModule(
    Capability.inlineModule('UnserializableOperations', { provides: [Capabilities.OperationHandler] }, () =>
      Effect.succeed(
        Capability.contribute(
          Capabilities.OperationHandler,
          OperationHandlerSet.make(Unserializable.pipe(Operation.withHandler(() => Effect.succeed({})))),
        ),
      ),
    ),
  ),
  Plugin.make,
);

/** EDGE's registry, answering with `skills` and no types or operation records. */
const makeEdgeRegistry = ({ skills }: { skills: PluginProtocol.SkillRecord[] }): PluginProtocol.Registry => ({
  resolveType: async () => undefined,
  listTypes: async () => [],
  listSkills: async () => ({ skills, operations: [] }),
});

/** A plugin whose one skill throws when made, as a skill with a broken definition does. */
const BrokenSkillPlugin = Plugin.define(
  Plugin.makeMeta({ key: DXN.make('org.dxos.plugin.hostTestBroken'), name: 'Broken skill' }),
).pipe(
  Plugin.addModule(
    Capability.inlineModule('BrokenOperations', { provides: [Capabilities.OperationHandler] }, () =>
      Effect.succeed(Capability.contribute(Capabilities.OperationHandler, OperationHandlerSet.make(ReplyHandler))),
    ),
  ),
  Plugin.addModule(
    Capability.inlineModule('BrokenSkill', { provides: [AppCapabilities.SkillDefinition] }, () =>
      Effect.succeed(
        Capability.contribute(AppCapabilities.SkillDefinition, {
          key: 'org.dxos.skill.hostTestBroken',
          make: () => {
            throw new Error('No skill.');
          },
        }),
      ),
    ),
  ),
  Plugin.make,
);

const makeHost = () => PluginHost.make(() => ({ primary: TestPlugin() }));

/** A host and a space holding one agent session, named by `uri`. */
const sessionInSpace = async () => {
  const spaceId = SpaceId.random();
  const env = makeSpaceEnv(spaceId);
  const host = makeHost();
  const made = await host.invoke({ operationKey: String(MakeSession.meta.key), spaceId, input: {} }, env);
  invariant(made.ok, 'the session was not made');
  const { uri } = Schema.decodeUnknownSync(Schema.Struct({ uri: Schema.String }))(made.output);
  return { host, env, spaceId, uri };
};

/** Serves an RPC group's HTTP app as a process host does: effect-rpc over HTTP, the body buffered. */
const serveApp = (
  request: Request,
  app: Effect.Effect<
    Effect.Effect<HttpServerResponse.HttpServerResponse, never, HttpServerRequest.HttpServerRequest | Scope.Scope>,
    never,
    Scope.Scope
  >,
): Promise<Response> =>
  EffectEx.runPromise(
    Effect.gen(function* () {
      const web = HttpServerResponse.toWeb(yield* yield* app);
      const body = yield* Effect.promise(() => web.arrayBuffer());
      return new Response(body, { status: web.status, headers: web.headers });
    }).pipe(
      Effect.provideService(HttpServerRequest.HttpServerRequest, HttpServerRequest.fromWeb(request)),
      Effect.scoped,
    ),
  );

const EchoServerLayer = Layer.merge(
  EchoRpcs.toLayer({ echo: ({ text }) => Effect.succeed(text.toUpperCase()) }),
  RpcSerialization.layerNdjson,
);

/** Serves {@link EchoRpcs} as a process host does. */
const serveEcho = (request: Request): Promise<Response> =>
  serveApp(request, RpcServer.toHttpEffect(EchoRpcs).pipe(Effect.provide(EchoServerLayer)));

/** A running process of `key` in the space, as EDGE answers one. */
const processInfo = (spaceId: string, pid: string, key: string): ProcessProtocol.ProcessInfo => ({
  pid,
  parentPid: null,
  key,
  params: { name: null, annotations: {} },
  environment: { space: spaceId },
  state: 'RUNNING',
  alarmDueAt: null,
  error: null,
  startedAt: 1,
  metrics: { wallTime: 0, inputCount: 0, outputCount: 0 },
});

/** The live process of the test's session. */
const SESSION_PID = '01KSESSIONPROCESS0000000000';

/** EDGE's process manager as the broker serves it; each method takes and returns plain data. */
type ProcessManagerFake = {
  readonly spawn?: (request: unknown) => Promise<unknown>;
  readonly list?: () => Promise<unknown>;
  readonly status?: (target: unknown) => Promise<unknown>;
  readonly terminate?: (target: unknown, idempotencyKey: unknown) => Promise<unknown>;
  readonly rpc?: (target: unknown, request: Request) => Promise<Response>;
};

/**
 * The session EDGE passes, answering the verbs given and failing the rest, beside the broker's process manager, which
 * serves the processes a verb names and the session's control RPCs. It records every call.
 */
const makeAgentSession = (verbs: Partial<PluginProtocol.AgentVerbHandlers>, processes: ProcessManagerFake = {}) => {
  const calls: [string, unknown][] = [];
  const unserved = (name: string) => async (): Promise<never> => {
    throw new Error(`Not served by this test: ${name}`);
  };
  const handlers: PluginProtocol.AgentVerbHandlers = {
    open: verbs.open ?? unserved('open'),
    getContext: verbs.getContext ?? unserved('getContext'),
    addContext: verbs.addContext ?? unserved('addContext'),
    submitPrompt: verbs.submitPrompt ?? unserved('submitPrompt'),
    running: verbs.running ?? unserved('running'),
    waitForCompletion: verbs.waitForCompletion ?? unserved('waitForCompletion'),
    terminate: verbs.terminate ?? unserved('terminate'),
    sessionProcess: verbs.sessionProcess ?? unserved('sessionProcess'),
    currentSession: verbs.currentSession ?? unserved('currentSession'),
    currentFeed: verbs.currentFeed ?? unserved('currentFeed'),
    currentAgent: verbs.currentAgent ?? (async () => null),
    currentThread: verbs.currentThread ?? (async () => null),
    enqueueMessage: unserved('enqueueMessage'),
    setAlarm: unserved('setAlarm'),
    listSessions: verbs.listSessions ?? (async () => []),
    listAgents: verbs.listAgents ?? (async () => []),
    spawn: unserved('spawn'),
    delegate: verbs.delegate ?? unserved('delegate'),
    waitForThread: verbs.waitForThread ?? unserved('waitForThread'),
  };
  const verb =
    <Verb extends PluginProtocol.AgentSessionVerb>(name: Verb) =>
    (...args: PluginProtocol.AgentVerbs[Verb]['args']) => {
      calls.push([name, args]);
      return PluginProtocol.callAgentVerb(handlers, name, args);
    };
  const session: PluginProtocol.AgentService = {
    open: verb('open'),
    getContext: verb('getContext'),
    addContext: verb('addContext'),
    submitPrompt: verb('submitPrompt'),
    running: verb('running'),
    waitForCompletion: verb('waitForCompletion'),
    terminate: verb('terminate'),
    sessionProcess: verb('sessionProcess'),
    currentSession: verb('currentSession'),
    currentFeed: verb('currentFeed'),
    currentAgent: verb('currentAgent'),
    currentThread: verb('currentThread'),
    listSessions: verb('listSessions'),
    listAgents: verb('listAgents'),
    delegate: verb('delegate'),
    waitForThread: verb('waitForThread'),
  };
  // The session's control RPCs, recorded by name as the process serving them would apply them.
  const serveControl = (request: Request): Promise<Response> =>
    serveApp(
      request,
      RpcServer.toHttpEffect(Agent.SessionControlRpcs).pipe(
        Effect.provide(
          Layer.merge(
            Agent.SessionControlRpcs.toLayer({
              enqueueMessage: ({ content }) => Effect.sync(() => void calls.push(['enqueueMessage', content])),
              setAlarm: ({ at, message }) =>
                Effect.sync(() => void calls.push(['setAlarm', [DateTime.toEpochMillis(at), message]])),
            }),
            RpcSerialization.layerNdjson,
          ),
        ),
      ),
    );
  const rpc = async (target: unknown, body: unknown, contentType: unknown) => {
    const response = await (processes.rpc ?? ((_target, request) => serveControl(request)))(
      target,
      new Request('https://process.internal/rpc', {
        method: 'POST',
        body: String(body),
        headers: typeof contentType === 'string' ? { 'content-type': contentType } : {},
      }),
    );
    return {
      status: response.status,
      contentType: response.headers.get('content-type') ?? undefined,
      body: await response.text(),
    };
  };
  const methods: Record<string, (...args: readonly unknown[]) => Promise<unknown>> = {
    spawn: (request) => (processes.spawn ?? unserved('spawn'))(request),
    list: () => (processes.list ?? (async () => []))(),
    status: (target) => (processes.status ?? unserved('status'))(target),
    terminate: (target, idempotencyKey) => (processes.terminate ?? unserved('terminate'))(target, idempotencyKey),
    rpc: (target, body, contentType) => rpc(target, body, contentType),
  };
  const services: PluginProtocol.HostServices = {
    descriptors: [{ key: HostProcessManager.PROCESS_MANAGER_HOST_KEY }],
    host: {
      call: async (service, method, args) => {
        if (method !== 'rpc') {
          calls.push([`process.${method}`, args]);
        }
        const serve = service === HostProcessManager.PROCESS_MANAGER_HOST_KEY ? methods[method] : undefined;
        try {
          return { ok: true, value: await (serve ?? unserved(`${service}.${method}`))(...args) };
        } catch (error) {
          return { ok: false, error: { code: 'failed', message: String(error) } };
        }
      },
    },
  };
  return { session, services, calls };
};
