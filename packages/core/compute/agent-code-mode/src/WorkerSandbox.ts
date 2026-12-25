//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Context from 'effect/Context';
import * as Deferred from 'effect/Deferred';
import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import type * as Schema from 'effect/Schema';
import type * as WorkerThreads from 'node:worker_threads';

import * as Documentation from '@dxos/assistant-toolkit/Documentation';
import {
  type ClientServicesHandlers,
  type ClientServicesRpc,
  Rpc,
  makeClientServicesHandlers,
  makeHandlersFromRpc,
} from '@dxos/client-protocol';
import * as Operation from '@dxos/compute/Operation';
import * as Service from '@dxos/compute/Service';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as Skill from '@dxos/compute/Skill';
import { Database, Filter, JsonSchema, type QueryAST, Type } from '@dxos/echo';
import type { EchoClient } from '@dxos/echo-client';
import { DXN, PublicKey, type SpaceId, URI } from '@dxos/keys';
import { log } from '@dxos/log';

import { resolveTypeOf } from './dialect-effect.ts';
import type { BindingsContext } from './Dialect.ts';
import { toRefs } from './refs.ts';
import * as Sandbox from './Sandbox.ts';
import * as SandboxDocumentation from './SandboxDocumentation.ts';
import * as Wire from './Wire.ts';
import { SandboxHostRpcs, type SandboxInit, SandboxRpcs, type SandboxType } from './WorkerSandboxProtocol.ts';

/**
 * A spawned worker: the host's end of its channel, and the one other thing the host needs.
 *
 * The spawner owns the channel because only it knows the platform's own port type; the host just
 * serves on whichever end it is handed.
 */
export type WorkerHandle = {
  readonly port: MessagePort;
  /**
   * Settles when the thread dies, with why if it died badly.
   *
   * A worker that fails before it can report — a bad entry module, a crash during setup — would
   * otherwise leave the host waiting for its whole budget and then blame a timeout it never hit.
   */
  readonly stopped: Promise<string | undefined>;
  /** Stops the thread outright, whatever it is running. */
  readonly terminate: () => void;
  /** For a worker that is a security boundary: what of the host's services it is served instead of all of them. */
  readonly limit?: (echo: EchoAccess) => EchoAccess;
  /** The worker's ECHO client is served by whatever hosts it, so this host serves it only `SandboxHostRpcs`. */
  readonly servesEcho?: boolean;
};

/**
 * What the worker's own ECHO client connects to: the host services a tab would connect to. Without the feed service
 * the code reads feed items and cannot append, change or remove one.
 */
export type EchoAccess = Pick<ClientServicesHandlers, 'DataService' | 'QueryService'> &
  Partial<Pick<ClientServicesHandlers, 'FeedService'>>;

/**
 * The {@link EchoAccess} a client's own rpc surface serves, for a host that is itself an ECHO client (a tab, the CLI).
 * The feed service is what stores the code's writes to feed items, so it is passed whenever the client serves it.
 */
export const echoServices = (rpc: ClientServicesRpc): EchoAccess => {
  const { DataService, QueryService, FeedService } = makeHandlersFromRpc(rpc);
  if (DataService === undefined || QueryService === undefined) {
    throw new Error('The client does not serve the data and query services.');
  }
  return { DataService, QueryService, ...(FeedService !== undefined && { FeedService }) };
};

/** A working set a database opens from and reports to, as `EchoClient.constructDatabase` takes it. */
export type WorkingSet = NonNullable<Parameters<EchoClient['constructDatabase']>[0]['workingSet']>;

export type Options = {
  /**
   * Host-side ECHO services, resolved per evaluation so the served set follows the host lifecycle. Absent where the
   * spawner's worker is served ECHO by its own host (`WorkerSandboxWorkerd.remote`): this host's writes are then
   * flushed before the worker starts, so it opens on them.
   */
  readonly echo?: (spaceId: SpaceId) => EchoAccess;
  /** For services that cannot report or wait for heads (EDGE's): re-reads both sides' documents after a flush. */
  readonly refresh?: () => Promise<void>;
  /** The host's working set for the space, which the worker's database opens over and reports to. */
  readonly workingSet?: (spaceId: SpaceId) => WorkingSet | undefined;
  /**
   * Types the host resolves by DXN and does not hold in its registry (EDGE's published ones), so `search` finds them too.
   */
  readonly publishedTypes?: () => Promise<readonly Type.AnyEntity[]>;
  /**
   * Module the worker runs. Defaults to the entry beside this one, under the extension this module
   * was itself loaded under — a worker starts from a real file, not through a bundler.
   */
  readonly entry?: URL;
  /** Spawns the worker, for a runtime whose worker is not `node:worker_threads`. */
  readonly spawn?: (entry: URL | undefined, init: SandboxInit) => Promise<WorkerHandle>;
};

/**
 * Runs the model's code on a worker thread, against its own ECHO client.
 *
 * The worker is not a special kind of peer: it connects to the host's `ClientServices` exactly as a
 * tab does, so the dialect's bindings are built THERE and the code sees live objects, real queries
 * and a working `Obj.update`. Only what that boundary has no service for is added to the same port
 * — printing, invoking a skill's operation, and reporting the result.
 *
 * What this buys over {@link Sandbox.inProcess} is that a timeout KILLS the evaluation: the host
 * terminates the thread, so code that outran its budget stops rather than carrying on with its
 * bindings, including a synchronous loop no in-process timeout can interrupt. A long evaluation
 * also cannot stall the turn's thread, because it was never on it.
 *
 * It is NOT a security boundary: a worker shares the host's permissions and can reach the network
 * and the filesystem. It bounds time and isolates crashes, not authority. A `WorkerSandboxWorkerd`
 * isolate is the exception, and its handle limits what it is served.
 */
export const make = (options: Options): Sandbox.Sandbox => ({
  evaluate: ({ code, dialect, context, timeout }) =>
    Effect.gen(function* () {
      const { db } = Context.get(context.runtime, Database.Service);
      const space = spaceOf(db);
      if (space === undefined) {
        return yield* Effect.fail(
          new Sandbox.EvaluationError({ message: `Database ${db.spaceId} has no root to open in the worker.` }),
        );
      }
      const echoOf = options.echo;
      // The host's services can be unavailable (a client mid-reconnect); that is this call's failure.
      const echo =
        echoOf === undefined
          ? undefined
          : yield* Effect.try({
              try: () => echoOf(db.spaceId),
              catch: (error) =>
                new Sandbox.EvaluationError({ message: `No ECHO services for the worker: ${describe(error)}` }),
            });
      if (echo === undefined) {
        yield* Wire.flush(db).pipe(
          Effect.mapError(({ message }) => new Sandbox.EvaluationError({ message })),
          Effect.asVoid,
        );
      }
      const workingSet = options.workingSet?.(db.spaceId);
      const init: SandboxInit = {
        code,
        dialect: dialect.name,
        names: Object.keys(dialect.bindings(context)),
        handover: options.refresh === undefined ? 'heads' : 'flush',
        workingSet: workingSet !== undefined,
        feeds: echo?.FeedService !== undefined,
        space,
        types: registrySnapshot(db),
        skills: context.skills,
        operations: context.operations.map((operation) => ({
          key: String(operation.definition?.meta.key ?? operation.name),
          name: operation.name,
          description: operation.description,
          // Copied as JSON, which a JSON schema is: a host may hand one read off a live ECHO record, which a port
          // cannot clone.
          parameters: operation.parameters === undefined ? undefined : JSON.parse(JSON.stringify(operation.parameters)),
          backed: operation.definition !== undefined,
        })),
      };

      const refresh = options.refresh === undefined ? undefined : refreshing(options.refresh);
      const settled = yield* Deferred.make<unknown, Sandbox.EvaluationError>();
      // What the code wrote, reported with its result; waited on after the budget, not within it.
      let written: Wire.Heads = {};

      const handle = yield* Effect.acquireRelease(
        Effect.promise(() => (options.spawn ?? spawnNodeWorker)(options.entry, init)),
        ({ terminate }) => Effect.sync(terminate),
      );

      const host = SandboxHostRpcs.toLayer({
        'Sandbox.print': ({ values }) => Effect.sync(() => context.print(...values)),
        'Sandbox.attach': ({ attachment }) => Effect.sync(() => context.attach?.(attachment)),
        'Sandbox.invokeOperation': ({ key, input }) => invokeOperation(context, key, input),
        'Sandbox.invokeDefinition': ({ key, input, heads }) => invokeDefinition(context, key, input, heads, refresh),
        // The worker asks only when told the host has one.
        'Sandbox.workingSetGet': () =>
          workingSet === undefined ? Effect.succeed({ rows: [] }) : Effect.promise(() => workingSet.get()),
        'Sandbox.workingSetPut': ({ report }) =>
          workingSet === undefined ? Effect.void : Effect.promise(() => workingSet.put(report)),
        'Sandbox.resolveType': ({ uri }) => resolveType(context, uri),
        'Sandbox.lookupOperation': ({ key }) => lookupOperation(context, key),
        'Registry.list': () => listRegistry(context, options.publishedTypes),
        'Sandbox.enabledSkills': () =>
          documentationOf(context).pipe(
            Effect.flatMap(({ enabledSkills }) => enabledSkills),
            Effect.orDie,
          ),
        'Sandbox.services': () => listServices(context),
        'Sandbox.search': (request) => searchServices(context, request),
        'Sandbox.serviceCall': ({ key, method, payload }) => callService(context, key, method, payload),
        'Sandbox.complete': ({ value, failure, heads }) =>
          Effect.sync(() => {
            written = heads;
          }).pipe(
            Effect.andThen(
              Deferred.complete(
                settled,
                failure === null
                  ? Effect.succeed(value)
                  : Effect.fail(new Sandbox.EvaluationError({ message: failure })),
              ),
            ),
            Effect.asVoid,
          ),
      });
      const server = handle.servesEcho
        ? Rpc.serve(handle.port, SandboxHostRpcs, host, SERVE_OPTIONS)
        : echo === undefined
          ? yield* Effect.fail(new Sandbox.EvaluationError({ message: 'No ECHO services for the worker.' }))
          : Rpc.serve(handle.port, SandboxRpcs, Layer.merge(servedEcho(handle, echo), host), SERVE_OPTIONS);
      // The worker dying is the other way every stage of this ends, including the one BEFORE the
      // channel exists: `open()` waits for a handshake a dead worker will never send, so a failed
      // spawn — a missing entry module, a crash while loading it — would otherwise hang there
      // rather than be reported.
      //
      // `raceFirst`, not `race`: this branch always FAILS, and `race` waits for a SUCCESS, so it
      // would discard the very signal being watched for and wait out the other side regardless.
      const stopped = Effect.promise(() => handle.stopped).pipe(
        Effect.flatMap((reason) =>
          Effect.fail(
            new Sandbox.EvaluationError({
              message: `The worker stopped without reporting a result${reason === undefined ? '' : `: ${reason}`}.`,
            }),
          ),
        ),
      );

      // Registered before the open rather than paired with it, so the server is closed even when
      // the open loses that race.
      yield* Effect.addFinalizer(() => Effect.promise(() => server.close()));
      yield* Effect.raceFirst(
        Effect.promise(() => server.open()),
        stopped,
      );

      const evaluation = Effect.raceFirst(Deferred.await(settled), stopped);
      // The turn carries on against this database, so it waits for what the code wrote either way.
      const caughtUp = Effect.suspend(() => (refresh === undefined ? Wire.catchUp(db, written) : refresh)).pipe(
        Effect.catch((error) =>
          Effect.sync(() => log.warn('code-mode worker writes not yet visible to the host', { error })),
        ),
      );
      return yield* (
        timeout === undefined
          ? evaluation
          : evaluation.pipe(
              Effect.timeoutOrElse({
                duration: timeout,
                orElse: () =>
                  Effect.sync(handle.terminate).pipe(
                    Effect.flatMap(() =>
                      Effect.fail(
                        new Sandbox.EvaluationError({
                          message: `Evaluation did not finish within ${Duration.format(Duration.fromInputUnsafe(timeout))}; the worker was killed.`,
                        }),
                      ),
                    ),
                  ),
              }),
            )
      ).pipe(Effect.ensuring(caughtUp));
    }).pipe(
      Effect.scoped,
      Effect.catch((error) =>
        Effect.fail(
          error instanceof Sandbox.EvaluationError
            ? error
            : new Sandbox.EvaluationError({ message: `The worker failed: ${describe(error)}` }),
        ),
      ),
    ),
});

/**
 * How a host serves a worker's channel. Both ends must agree on the timing middleware; neither applies it, since the
 * connection is internal to one evaluation and has no dashboard reading it.
 */
export const SERVE_OPTIONS = { disableTracing: true, concurrency: 'unbounded', timing: false } as const;

/**
 * The ECHO handlers a worker is served: limited once per worker, since a limit keeps the subscriptions the worker
 * opened.
 */
export const servedEcho = (handle: WorkerHandle, echo: EchoAccess) => {
  const served = handle.limit?.(echo) ?? echo;
  return makeClientServicesHandlers({ services: () => served });
};

/** Runs one operation here, where its handler and the conversation it belongs to live. */
const invokeOperation = (
  context: {
    readonly operations: readonly {
      readonly name: string;
      readonly definition?: { meta: { key: unknown } };
      readonly invoke: (input: unknown) => Effect.Effect<unknown>;
    }[];
  },
  key: string,
  input: unknown,
) => {
  const operation = context.operations.find(
    (candidate) => String(candidate.definition?.meta.key ?? candidate.name) === key,
  );
  if (operation === undefined) {
    return Effect.succeed({ _tag: 'Error' as const, message: `Unknown operation: ${key}` });
  }
  return operation.invoke(input).pipe(
    Effect.match({
      onSuccess: (value: unknown) => ({ _tag: 'Ok' as const, value }),
      onFailure: (error: unknown) => ({ _tag: 'Error' as const, message: describe(error) }),
    }),
  );
};

/** As long as a heads catch-up may wait. */
const REFRESH_TIMEOUT = Duration.seconds(5);

/** {@link Options.refresh} as an effect, failing as a hand-over does, and bounded as one is. */
const refreshing = (refresh: () => Promise<void>): Effect.Effect<void, Wire.WireError> =>
  Effect.tryPromise({
    try: refresh,
    catch: (cause) => new Wire.WireError({ message: "The other side's changes could not be read.", cause }),
  }).pipe(
    Effect.timeoutOrElse({
      duration: REFRESH_TIMEOUT,
      orElse: () => Effect.fail(new Wire.WireError({ message: "The other side's changes were not read in time." })),
    }),
  );

/** A type the host resolves by its DXN, as the worker rebuilds it; null for none. */
const resolveType = (context: BindingsContext, uri: string) => {
  if (!DXN.isDXN(uri)) {
    return Effect.succeed(null);
  }
  const { db } = Context.get(context.runtime, Database.Service);
  return Effect.tryPromise(() => resolveTypeOf(db, URI.make(uri))).pipe(
    Effect.map((entity) => describeType(entity) ?? null),
    Effect.orElseSucceed(() => null),
  );
};

const documentationOf = (context: BindingsContext) =>
  context.documentation ?? Effect.succeed(SandboxDocumentation.fromServices(context.runtime));

/** The answer to the worker's `Registry.list`. */
const listRegistry = (context: BindingsContext, publishedTypes: Options['publishedTypes']) =>
  documentationOf(context).pipe(
    Effect.flatMap((documentation) => SandboxDocumentation.list(documentation, publishedTypes)),
    Effect.match({
      onSuccess: (listing) => ({ _tag: 'Ok' as const, listing }),
      onFailure: ({ message }) => {
        log.warn('registry not listed for the code-mode worker', { message });
        return { _tag: 'Error' as const, message };
      },
    }),
  );

/**
 * An operation a registered skill's instructions take an input from, which reading the skill runs whether or not the
 * conversation has bound it. Only with no input, as a template runs one.
 */
const templateOperation = (context: BindingsContext, key: string, input: unknown) =>
  input !== undefined && input !== null
    ? Effect.succeed(undefined)
    : documentationOf(context).pipe(
        Effect.flatMap(({ services }) =>
          Documentation.templateOperation(key).pipe(
            Effect.map((definition) => (definition === undefined ? undefined : { definition, services })),
            Effect.provideContext(services),
          ),
        ),
        Effect.orDie,
      );

/** Runs the worker's `Operation.invoke` through the turn's `Operation.Service`, as the Effect dialect does in-process. */
const invokeDefinition = (
  context: BindingsContext,
  key: string,
  input: unknown,
  heads: Wire.Heads,
  refresh: Effect.Effect<void, Wire.WireError> | undefined,
) => {
  const bound = context.operations.find(
    (candidate) => candidate.definition !== undefined && String(candidate.definition.meta.key) === key,
  )?.definition;
  // An operation the worker looked up (a skill the code enabled since it began) is found the same way here.
  const found =
    bound !== undefined || context.lookupOperation === undefined ? Effect.succeed(bound) : context.lookupOperation(key);
  return found.pipe(
    Effect.flatMap((definition) =>
      definition === undefined
        ? templateOperation(context, key, input).pipe(
            Effect.flatMap((template) =>
              template === undefined
                ? Effect.succeed({ _tag: 'Error' as const, message: `Unknown operation: ${key}` })
                : invokeFound(template.services, template.definition, input, heads, refresh),
            ),
          )
        : invokeFound(context.runtime, definition, input, heads, refresh),
    ),
  );
};

/** The broker of the script's process, which the runner merges into the runtime; absent where nothing bound one. */
const brokerOf = (context: BindingsContext) => Context.getOption(context.runtime, ServiceBroker.ServiceBroker);

/** The answer to the worker's `Sandbox.services`. */
const listServices = (context: BindingsContext) =>
  Option.match(brokerOf(context), {
    onNone: () => Effect.succeed([]),
    onSome: (broker) => broker.services.get,
  });

/** The answer to the worker's `Sandbox.search`, with the filter rebuilt from the AST it crossed as. */
const searchServices = (
  context: BindingsContext,
  { filter, ...request }: { text?: string; key?: string; limit?: number; filter?: QueryAST.Filter },
) =>
  Option.match(brokerOf(context), {
    onNone: () => Effect.succeed({ services: [], errors: [] }),
    onSome: (broker) =>
      broker.search({ ...request, ...(filter !== undefined ? { filter: Filter.fromAst(filter) } : {}) }, {}),
  });

/**
 * The answer to the worker's `Sandbox.serviceCall`: the service resolved through the process's broker by the contract
 * its listing rebuilds, so its provider decodes the payload by its own schemas in whichever host it runs. A registry's
 * listing is found by a search for its key, since a broker never lists a registry's services.
 */
const callService = (context: BindingsContext, key: string, method: string, payload: Schema.Json) =>
  Option.match(brokerOf(context), {
    onNone: () => Effect.succeed({ _tag: 'Error' as const, message: 'No services are reachable from this sandbox.' }),
    onSome: (broker) =>
      Effect.gen(function* () {
        const isListing = (candidate: ServiceBroker.ServiceInfo) =>
          candidate.key === key && candidate.kind === 'contract';
        const info =
          (yield* broker.services.get).find(isListing) ?? (yield* broker.search({ key }, {})).services.find(isListing);
        if (info === undefined) {
          return { _tag: 'Error' as const, message: `No service is listed under ${key}.` };
        }
        if (!info.methods.includes(method)) {
          return {
            _tag: 'Error' as const,
            message: `${key} has no method ${method}; it has ${info.methods.join(', ')}.`,
          };
        }
        const client = yield* broker.resolve(
          Service.dynamic({ key: info.key, version: info.version, methods: info.methods }),
          {},
        );
        const value = yield* client[method](payload);
        return { _tag: 'Ok' as const, value };
      }).pipe(
        Effect.scoped,
        Effect.catch((error) => Effect.succeed({ _tag: 'Error' as const, message: describe(error) })),
      ),
  });

/** The answer to the worker's `Sandbox.lookupOperation`: what its stand-in definition carries. */
const lookupOperation = (context: BindingsContext, key: string) =>
  context.lookupOperation === undefined
    ? Effect.succeed(null)
    : context.lookupOperation(key).pipe(
        Effect.map((definition) =>
          definition === undefined
            ? null
            : {
                key: String(definition.meta.key),
                name: definition.meta.name ?? Skill.toolName(definition),
                ...(definition.meta.description !== undefined ? { description: definition.meta.description } : {}),
              },
        ),
      );

const invokeFound = (
  runtime: BindingsContext['runtime'],
  definition: Operation.Definition.Any,
  input: unknown,
  heads: Wire.Heads,
  refresh: Effect.Effect<void, Wire.WireError> | undefined,
) => {
  const { db } = Context.get(runtime, Database.Service);
  // The worker's writes are read first, and the operation's are written before the reply.
  const catchUp = refresh === undefined ? Wire.catchUp(db, heads) : refresh;
  const settle = refresh === undefined ? Wire.settle(db) : Wire.flush(db).pipe(Effect.tap(() => refresh));
  return catchUp.pipe(
    Effect.andThen(Wire.decode(input, db)),
    // A reference to an object of another type fails here, naming both types.
    Effect.flatMap((decoded) =>
      Effect.try({
        try: () => toRefs(definition.input.ast, decoded),
        catch: (error) => new Sandbox.EvaluationError({ message: describe(error) }),
      }),
    ),
    Effect.flatMap((input) => Operation.invoke(definition, input)),
    Effect.flatMap((value) => settle.pipe(Effect.map((heads) => ({ value: Wire.encode(value, db), heads })))),
    Effect.provide(runtime),
    Effect.match({
      onSuccess: ({ value, heads }) => ({ _tag: 'Ok' as const, value, heads }),
      onFailure: (error: unknown) => ({ _tag: 'Error' as const, message: describe(error) }),
    }),
  );
};

/**
 * Every registered type as schema rather than as the class the worker cannot receive, which is the
 * one thing the client-services boundary carries no service for.
 */
const registrySnapshot = (db: Database.Database): SandboxInit['types'] =>
  db.registry.list().flatMap((entity) => {
    const type = describeType(entity);
    return type === undefined ? [] : [type];
  });

/** A type as the worker rebuilds it; not a relation, which the JSON-schema round trip turns into an object type. */
const describeType = (entity: unknown): SandboxType | undefined => {
  if (!Type.isType(entity) || Type.isRelation(entity)) {
    return undefined;
  }
  const typename = Type.getTypename(entity);
  const version = Type.getVersion(entity);
  const skills = Skill.annotatedSkillKeys(entity);
  return typename === undefined || version === undefined
    ? undefined
    : { typename, version, jsonSchema: JsonSchema.toJsonSchema(entity), ...(skills.length > 0 && { skills }) };
};

/**
 * The space as the worker's client must name it to open the same database.
 *
 * `Database` publishes only the space id; the key and root document are on the ECHO client's
 * concrete database (every database a host hands a turn), so they are read structurally rather
 * than widening the interface for the one caller that needs them.
 */
const spaceOf = (db: Database.Database): SandboxInit['space'] | undefined => {
  const rootUrl = 'rootUrl' in db && typeof db.rootUrl === 'string' ? db.rootUrl : undefined;
  const spaceKey = 'spaceKey' in db && db.spaceKey instanceof PublicKey ? db.spaceKey.toHex() : undefined;
  return rootUrl === undefined || spaceKey === undefined
    ? undefined
    : { spaceId: String(db.spaceId), spaceKey, rootUrl };
};

const describe = (error: unknown): string => {
  if (error instanceof Error) {
    return error.message.length > 0 ? error.message : String(error);
  }
  const text = String(error);
  return text.length > 0 && text !== '[object Object]' ? text : 'Unknown failure.';
};

const defaultEntry = (): URL => {
  const extension = /\.[^./]+$/.exec(import.meta.url)?.[0] ?? '.js';
  return new URL(`./WorkerSandboxEntry${extension}`, import.meta.url);
};

/**
 * Imported here rather than at the top of the module so that loading this file does not pull
 * `node:worker_threads` into a browser bundle; a browser deployment passes its own `spawn`.
 */
const spawnNodeWorker = async (entry: URL | undefined, init: SandboxInit): Promise<WorkerHandle> => {
  const { MessageChannel, Worker } = await import('node:worker_threads');
  const channel = new MessageChannel();
  const instance = new Worker(entry ?? defaultEntry(), {
    workerData: { init, port: channel.port2 },
    transferList: [channel.port2],
  });

  let announce: (reason: string | undefined) => void = () => {};
  const stopped = new Promise<string | undefined>((resolve) => {
    announce = resolve;
  });
  instance.on('error', (error) => announce(describe(error)));
  instance.on('exit', (code) => announce(code === 0 ? undefined : `it exited with code ${code}`));
  // Nothing waits on this thread at exit: the host terminates it, and until then the evaluation it
  // is running is what holds the turn open.
  instance.unref();
  return { port: toMessagePort(channel.port1), stopped, terminate: () => void instance.terminate() };
};

/**
 * The one place the two type worlds meet.
 *
 * `node:worker_threads` and the DOM describe the SAME runtime object — in Node the global
 * `MessageChannel` is this one — but their types are irreconcilable: DOM `postMessage` takes
 * `Transferable[]`, which includes things (`AudioData`) node's `TransferListItem` has never heard
 * of, so neither is structurally assignable to the other. The rpc server is typed against the DOM
 * port, node's `transferList` against node's, and a port cannot be transferred any other way.
 */
const toMessagePort = (port: WorkerThreads.MessagePort): MessagePort => port as unknown as MessagePort;

/** Installs {@link make} as the ambient sandbox. */
export const layer = (options: Options): Layer.Layer<Sandbox.Service> => Layer.succeed(Sandbox.Service, make(options));
