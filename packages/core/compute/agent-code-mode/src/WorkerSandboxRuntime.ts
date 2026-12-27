//
// Copyright 2026 DXOS.org
//

import * as BrowserWorker from '@effect/platform-browser/BrowserWorker';
import * as Cause from 'effect/Cause';
import * as Context from 'effect/Context';
import * as Data from 'effect/Data';
import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Layer from 'effect/Layer';
import * as RpcClient from 'effect/rpc/RpcClient';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';

import * as Operation from '@dxos/compute/Operation';
import * as Service from '@dxos/compute/Service';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as Skill from '@dxos/compute/Skill';
import { Database, JsonSchema, Type } from '@dxos/echo';
import { EchoClient } from '@dxos/echo-client';
import * as EffectEx from '@dxos/effect/EffectEx';
import { DXN, PublicKey, SpaceId } from '@dxos/keys';
import { log } from '@dxos/log';

import { type Attachment, takeAttachments } from './attachments.ts';
import { EffectDialect } from './dialect-effect.ts';
import { PlainDialect } from './dialect-plain.ts';
import { type Dialect, type SandboxOperation } from './Dialect.ts';
import { formatPrinted } from './format.ts';
import * as SandboxDocumentation from './SandboxDocumentation.ts';
import * as Wire from './Wire.ts';
import { type SandboxInit, SandboxRpcs, type SandboxType } from './WorkerSandboxProtocol.ts';

/**
 * The model's code, running on its own thread against its own ECHO client — whichever platform the
 * thread belongs to. The entries (`WorkerSandboxEntry` for `node:worker_threads`,
 * `WorkerSandboxBrowserEntry` for a Web Worker) only receive the port and the init and hand them here.
 *
 * Nothing here is special-cased for the sandbox: the worker connects an ordinary {@link EchoClient}
 * to the host's services and asks the dialect for its ordinary bindings, so the code sees the same
 * live objects and the same API it would in-process. The host's only extra job is the handful of
 * calls ECHO has no service for — printing, invoking a skill's operation, and reporting the result.
 */

// eslint-disable-next-line @typescript-eslint/no-implied-eval
const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;

/** An operation the host ran for the worker and reported failed. */
class OperationFailed extends Data.TaggedError('OperationFailed')<{ readonly message: string }> {}

/** Whatever the model's code threw, named so the error channel carries more than `unknown`. */
class ModelCodeFailed extends Data.TaggedError('ModelCodeFailed')<{ readonly message: string }> {}

const DIALECTS: Record<string, Dialect> = {
  [PlainDialect.name]: PlainDialect,
  [EffectDialect.name]: EffectDialect,
};

/** The channel home. Until this exists there is no way to report anything, so it stands alone. */
const connect = (port: MessagePort) =>
  Effect.gen(function* () {
    // The same transport `Rpc.makeClient` builds, taken directly so the client is typed by the group
    // rather than by an assertion; neither end applies the timing middleware.
    const protocol = yield* Layer.build(
      RpcClient.layerProtocolWorker({ size: 1, concurrency: Number.MAX_SAFE_INTEGER }).pipe(
        Layer.provide(BrowserWorker.layer(() => port)),
      ),
    );
    return yield* RpcClient.make(SandboxRpcs, { disableTracing: true }).pipe(Effect.provide(protocol));
  });

/** The client both halves of the protocol are reached through. */
type SandboxClient = Effect.Success<ReturnType<typeof connect>>;

/** Runs the code with the bindings in scope; workerd, which has no `eval`, passes the program it compiled. */
export type Execute = (bindings: Record<string, unknown>) => Promise<unknown>;

/** Compiles the code as the body of an async function over the bindings' names. */
const compile =
  (code: string): Execute =>
  (bindings) => {
    const names = Object.keys(bindings);
    return new AsyncFunction(...names, `'use strict';\n${code}`)(...names.map((name) => bindings[name]));
  };

/** Everything from connecting ECHO to running the model's code; its outcome is what the host waits on. */
const evaluate = (client: SandboxClient, init: SandboxInit, execute: Execute) =>
  Effect.gen(function* () {
    const echo = new EchoClient({});
    // The worker is simply another client of the host's services — the same connection the tab makes.
    echo.connectToService({ dataService: client, queryService: client, ...(init.feeds && { feedService: client }) });
    yield* Effect.promise(() => echo.open());

    // The host's registered types, rebuilt and registered here, so queries and `make` name types exactly as on the host.
    const types = init.types.flatMap((type) => {
      const rebuilt = rebuildType(type);
      return rebuilt === undefined ? [] : [rebuilt];
    });
    yield* Effect.promise(async () => {
      await echo.graph.registry.add(types);
    });
    // Types the host serves on demand (EDGE's published ones) are asked for when the code names one.
    echo.graph.registerRegistrySource({
      resolve: async (uri) => {
        const type = await EffectEx.runPromise(client['Sandbox.resolveType']({ uri }));
        return type === null ? undefined : rebuildType(type);
      },
    });

    const db = echo.constructDatabase({
      spaceId: SpaceId.make(init.space.spaceId),
      spaceKey: PublicKey.from(init.space.spaceKey),
      ...(init.workingSet && {
        workingSet: {
          get: () => EffectEx.runPromise(client['Sandbox.workingSetGet']()),
          put: (report) => EffectEx.runPromise(client['Sandbox.workingSetPut']({ report })),
        },
      }),
    });
    yield* Effect.promise(() => db.setSpaceRoot(init.space.rootUrl));
    yield* Effect.promise(() => db.open());

    // See `SandboxInit.handover`. Flushed writes also pass through the working set, as a host database's do.
    const settle =
      init.handover === 'heads'
        ? () => Wire.settle(db)
        : () => Wire.flush(db).pipe(Effect.tap(() => Effect.promise(() => db.saveWorkingSet())));
    const catchUp =
      init.handover === 'heads'
        ? (heads: Wire.Heads) => Wire.catchUp(db, heads)
        : () => Effect.promise(() => db.absorbWorkingSet());

    // Only an operation enables a skill, so until the code runs one the keys it started with are current.
    let invoked = false;
    const invokeOperation = (key: string, input: unknown) => {
      invoked = true;
      return client['Sandbox.invokeOperation']({ key, input }).pipe(
        Effect.flatMap((outcome) =>
          outcome._tag === 'Ok' ? Effect.succeed(outcome.value) : Effect.die(new Error(outcome.message)),
        ),
        Effect.orDie,
      );
    };

    // The definition here is a stand-in carrying only the key: the real one is code that stays on
    // the host with its handler. It exists so the Effect dialect's `Database.resolve` can answer the
    // operation's DXN exactly as in-process; the call itself crosses home through the forwarding
    // service below, where the conversation it belongs to lives.
    const operations: SandboxOperation[] = init.operations.map(({ key, name, description, parameters, backed }) => ({
      name,
      description,
      parameters,
      definition: backed ? standInDefinition(key, name, description) : undefined,
      invoke: (input: unknown) => invokeOperation(key, toWire(input)),
    }));

    // Heads travel both ways so neither side reads the other's writes before they arrive.
    const invokeDefinition = (key: string, input: unknown) => {
      invoked = true;
      return settle().pipe(
        Effect.flatMap((heads) => client['Sandbox.invokeDefinition']({ key, input: Wire.encode(input, db), heads })),
        Effect.flatMap((outcome): Effect.Effect<unknown, OperationFailed | Wire.WireError> =>
          outcome._tag === 'Ok'
            ? catchUp(outcome.heads).pipe(Effect.andThen(Wire.decode(outcome.value, db)))
            : Effect.fail(new OperationFailed({ message: outcome.message })),
        ),
        Effect.orDie,
      );
    };

    const runtime = Context.make(Database.Service, { db }).pipe(
      Context.add(Operation.Service, forwardOperations(invokeDefinition)),
      Context.add(ServiceBroker.ServiceBroker, forwardServices(client)),
    );

    // Kept for the evaluation, so a program of many searches lists the registry once; a failure is asked again.
    const [documentation, forget] = yield* Effect.cachedInvalidateWithTTL(
      client['Registry.list']().pipe(
        Effect.mapError(({ message }) => new SandboxDocumentation.UnavailableError({ message })),
        Effect.flatMap((outcome) =>
          outcome._tag === 'Ok'
            ? SandboxDocumentation.fromListing(
                outcome.listing,
                runtime,
                Effect.suspend(() =>
                  invoked ? client['Sandbox.enabledSkills']().pipe(Effect.orDie) : Effect.succeed(init.skills ?? []),
                ),
              )
            : Effect.fail(new SandboxDocumentation.UnavailableError({ message: outcome.message })),
        ),
      ),
      Duration.infinity,
    );

    const dialect = DIALECTS[init.dialect];
    if (dialect === undefined) {
      // Named rather than left to fail as `undefined.bindings`, since the host chose this value.
      return yield* Effect.fail(new ModelCodeFailed({ message: `Unknown dialect: ${init.dialect}` }));
    }
    const attach = (attachment: Attachment) => {
      Effect.runFork(client['Sandbox.attach']({ attachment }));
    };
    const bindings = dialect.bindings({
      runtime,
      operations,
      skills: init.skills,
      documentation: documentation.pipe(Effect.tapCause(() => forget)),
      // Asked of the host, which re-reads the conversation's skills; the definition is a stand-in like the bound ones.
      lookupOperation: (key: string) =>
        client['Sandbox.lookupOperation']({ key }).pipe(
          Effect.map((found) =>
            found === null ? undefined : standInDefinition(found.key, found.name, found.description),
          ),
          Effect.orDie,
        ),
      // Sent as it happens rather than batched with the result, so output survives a worker that is
      // killed for outrunning its budget; sent formatted, since a live object cannot cross the port.
      print: (...values: unknown[]) => {
        Effect.runFork(client['Sandbox.print']({ values: takeAttachments(values, attach).map(formatPrinted) }));
      },
      attach,
    });

    return yield* Effect.tryPromise({
      try: () => execute(bindings),
      catch: (error: unknown) => new ModelCodeFailed({ message: describe(error) }),
    }).pipe(
      Effect.match({
        // Formatted like printed output, which is all the host does with it.
        onSuccess: (value: unknown) => ({
          value: value === undefined ? undefined : formatPrinted(takeAttachments([value], attach)[0]),
          failure: null,
        }),
        onFailure: (error: ModelCodeFailed) => ({ value: undefined, failure: error.message }),
      }),
      // The turn carries on against the host's database, so it waits for what the code wrote.
      Effect.flatMap((result) => settle().pipe(Effect.map((heads) => ({ ...result, heads })))),
      // The host's final refresh would wait on this client, so it leaves first.
      Effect.tap(() =>
        init.handover === 'flush'
          ? Effect.tryPromise(() => echo.close()).pipe(
              Effect.catch((error) =>
                Effect.sync(() => log.warn('code-mode worker did not close its client', { error })),
              ),
            )
          : Effect.void,
      ),
    );
  });

/**
 * One report per evaluation, whatever happened.
 *
 * The host is waiting on `Sandbox.complete` and has no other way to learn the worker got nowhere:
 * a setup failure that never reported would leave it waiting for its whole budget and then blame a
 * timeout. A failure BEFORE the channel exists cannot be reported this way; the entry turns that
 * into whatever its platform's host watches for (an exit code, a message on the worker itself).
 */
export const runSandboxWorker = (port: MessagePort, init: SandboxInit, execute: Execute = compile(init.code)) =>
  Effect.gen(function* () {
    const client = yield* connect(port);
    const exit = yield* Effect.exit(evaluate(client, init, execute));
    yield* client['Sandbox.complete'](
      Exit.isSuccess(exit) ? exit.value : { value: undefined, failure: Cause.pretty(exit.cause), heads: {} },
    );
  });

/**
 * A registered type as this worker's registry holds it: a class cannot cross a thread, but its schema can.
 *
 * Rebuilt through the effect schema rather than by `makeObjectFromJsonSchema`, which returns a STORED schema entity —
 * one the registry holds but `Type.isObject` rejects, so `make` would not find a type to construct from. Undefined for
 * a schema the JSON-schema round trip does not cover (a record keyed by a pattern, for one), so a type the worker
 * cannot rebuild costs only that type, not every evaluation in a workspace that happens to register it.
 */
const rebuildType = ({ typename, version, jsonSchema, skills }: SandboxType) => {
  try {
    const schema = JsonSchema.toEffectSchema(jsonSchema);
    return Type.makeObject(DXN.make(typename, version))(
      skills === undefined ? schema : schema.pipe(Skill.SkillsAnnotation.set([...skills])),
    );
  } catch (error) {
    log.warn('code-mode worker cannot rebuild type; it is unavailable to the sandbox', { typename, error });
    return undefined;
  }
};

/**
 * A definition naming an operation by key, for a dialect that binds definitions. Absent for a tool
 * with no operation behind it (provider-defined, MCP), whose key is its tool name, not a DXN.
 */
const standInDefinition = (key: string, name: string, description: string | undefined) =>
  DXN.isDXN(key)
    ? Operation.make({
        // The key is the host's own, carried across the thread; the literal lives where the real
        // definition is declared, which is what the rule protects.
        // eslint-disable-next-line @dxos/rules/operation-key-shape
        meta: { key, name, description },
        input: Schema.Unknown,
        output: Schema.Unknown,
      })
    : undefined;

/**
 * `Operation.invoke` here resolves by key and runs the operation on the host. Scheduling a
 * follow-up is not something the model's code can do from a sandbox, so it stays loud.
 */
const forwardOperations = (
  invoke: (key: string, input: unknown) => Effect.Effect<unknown>,
): Operation.OperationService => ({
  invoke: (op, ...[input]) =>
    invoke(String(op.meta.key), input).pipe(Effect.flatMap(Schema.decodeUnknownEffect(op.output)), Effect.orDie),
  schedule: () => Effect.die(new Error('Scheduling an operation is not available inside the sandbox.')),
  invokePromise: (op, ...[input]) =>
    EffectEx.runPromise(
      invoke(String(op.meta.key), input).pipe(Effect.flatMap(Schema.decodeUnknownEffect(op.output)), Effect.orDie),
    ).then(
      (data) => ({ data }),
      (error: unknown) => ({ error: error instanceof Error ? error : new Error(describe(error)) }),
    ),
});

/**
 * The process's service broker as the worker reaches it: its listing, its search (the host's, registries included), and
 * the services `ServiceBroker.query` found by key, each called by method name on the host. A contract the code was written against cannot be, since the worker
 * holds no contract's schemas.
 */
const forwardServices = (client: SandboxClient): ServiceBroker.ServiceBroker => {
  const list = client['Sandbox.services']().pipe(Effect.orDie);
  return ServiceBroker.make(
    <I, S>(requested: Context.Key<I, S>) => {
      const tag = requested;
      if (!Service.isDynamic(tag)) {
        return Effect.fail(
          new ServiceBroker.ServiceNotAvailableError(tag.key, {
            message: `Only a service found with ServiceBroker.query('<key>') can be called in the sandbox, not ${tag.key}.`,
          }),
        );
      }
      const call = (method: string) => (payload: unknown) => {
        const context = { key: tag.key, member: method };
        // The host's error already appended this context to its message, and the error made here appends it again.
        const suffix = `: ${JSON.stringify(context)}`;
        return client['Sandbox.serviceCall']({ key: tag.key, method, payload: toWire(payload) ?? null }).pipe(
          Effect.orDie,
          Effect.flatMap((outcome) =>
            outcome._tag === 'Ok'
              ? Effect.succeed(outcome.value)
              : Effect.fail(
                  new Service.CallError({
                    message: outcome.message.endsWith(suffix)
                      ? outcome.message.slice(0, -suffix.length)
                      : outcome.message,
                    context,
                  }),
                ),
          ),
        );
      };
      const methods = Object.fromEntries(Object.keys(tag.shape.methods).map((method) => [method, call(method)]));
      // Looked up by the requested tag, so the client comes back as the type that tag names.
      return Effect.fromOption(
        Context.getOption(Context.makeUnsafe<unknown>(new Map([[tag.key, methods]])), requested),
      ).pipe(Effect.mapError(() => new ServiceBroker.ServiceNotAvailableError(tag.key)));
    },
    {
      services: { get: list, changes: Stream.fromEffect(list) },
      search: ({ filter, ...request }) =>
        client['Sandbox.search']({ ...request, ...(filter !== undefined ? { filter: filter.ast } : {}) }).pipe(
          Effect.orDie,
        ),
    },
  );
};

/**
 * A tool call's input as it crosses the thread: its JSON form, which is what the host's tool path
 * takes from any caller and what the plain dialect's `ops` produce in-process too.
 */
const toWire = (input: unknown): unknown => (input === undefined ? undefined : JSON.parse(JSON.stringify(input)));

/** Reads a message out of whatever the model's code threw, which is not necessarily an `Error`. */
const describe = (error: unknown): string => {
  if (error instanceof Error) {
    return error.message.length > 0 ? error.message : String(error);
  }
  const text = String(error);
  return text.length > 0 && text !== '[object Object]' ? text : 'Unknown failure.';
};
