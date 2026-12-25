//
// Copyright 2026 DXOS.org
//

import { type EdgeFunctionEnv, ErrorCodec, type SerializedError } from './edge/index.ts';
import type * as ProcessProtocol from './ProcessProtocol.ts';
import { type WorkingSetService } from './working-set.ts';

//
// Plugin protocol: the contract between EDGE and a plugin bundle's Dynamic Worker.
//

// - The bundle's main module exports a `WorkerEntrypoint` implementing {@link Entrypoint}; EDGE calls it over Workers RPC.
// - All types must be trivially serializable (structured clone), except the stubs in `Env` and `InvocationScope`.
// - Workers RPC drops an error's class and stack, so `invoke` returns failures as data instead of throwing.

/**
 * The version of this contract a host speaks. A bundle keeps the host it was published with, so EDGE asks the bundle
 * (`Entrypoint.protocolVersion`) and speaks that version to it.
 *
 * - 1: `describe` and `invoke`; the scope holds `accessTokenService` only; output as structured clone returns it.
 * - 2: the scope's request context, host services and nested operations; output encoded as JSON.
 * - 3: the catalog lists the plugin's durable processes, and the main module exports {@link PROCESS_CLASS}, which EDGE
 *   runs as a Durable Object facet per process.
 */
export const PROTOCOL_VERSION = 3;

/** The first {@link PROTOCOL_VERSION} whose bundle can host a durable process. */
export const PROCESS_SINCE = 3;

/** The Durable Object class a bundle's main module exports to host one durable process ({@link ProcessFacet}). */
export const PROCESS_CLASS = 'PluginProcess';

/** The version of a host that reports none, which predates versioning. */
export const UNVERSIONED = 1;

/** Whether EDGE speaking {@link PROTOCOL_VERSION} can serve a host speaking `version`: any version up to its own. */
export const isSupported = (version: number): boolean =>
  Number.isInteger(version) && version >= UNVERSIONED && version <= PROTOCOL_VERSION;

/** The scope a host speaking `version` reads: fields it does not know are left out, so no stub it never releases is sent. */
export const scopeFor = (version: number, scope: InvocationScope): InvocationScope =>
  version >= 2 ? scope : scope.accessTokenService === undefined ? {} : { accessTokenService: scope.accessTokenService };

/**
 * The bindings EDGE gives a bundle's isolate. They are the same for every space and caller, so one isolate serves them
 * all; each is optional, since an invocation outside a space, or a test, runs without them.
 */
export type Env = Partial<
  Pick<EdgeFunctionEnv.Env, 'DATA_SERVICE' | 'QUEUE_SERVICE' | 'AI_SERVICE' | 'CREDENTIALS_SERVICE'>
> & {
  /**
   * EDGE's registry of what its enabled plugins publish — types, skills and operation records. The host makes it a
   * source of each invocation's registry (the compute runtime's `registrySource`), so a registry query or a registry URI
   * reaches whichever plugin contributes the entity.
   */
  readonly REGISTRY?: Registry;
  /**
   * EDGE's router for the operations of every enabled plugin, bound for the isolate's life: a process's facet holds no
   * invocation, so it has no {@link InvocationScope.operations} to reach another plugin's operation through.
   */
  readonly COMPUTE?: OperationHost;
  /**
   * EDGE's hosted blob store, the default file storage of every bundle: the host registers it as the `edge` blob
   * backend and offers it as a file backend, so no plugin contributes one on EDGE. Without it a bundle stores inline.
   */
  readonly BLOB_SERVICE?: BlobService;
  /**
   * EDGE's service broker, bound for the isolate's life: the services only EDGE holds, by key. A process's facet holds
   * no invocation, so it has no {@link InvocationScope.services}; it binds this one to its process's space instead.
   */
  readonly SERVICE_BROKER?: ServiceBrokerHost;
};

/**
 * The hosted blob store's HTTP routes, over a service binding: `/file/:key` (`GET`, `HEAD`, `POST`) and
 * `/upload/:uploadId/finalize` (`POST`).
 */
export interface BlobService {
  fetch(input: string, init?: RequestInit): Promise<Response>;
}

/** EDGE's registry of published types, keyed by DXN. */
export interface TypeRegistry {
  /**
   * The type with this typename, from the first published bundle that contributes it; `version` narrows it to that
   * version. Undefined when no published bundle contributes it.
   */
  resolveType(typename: string, version?: string): Promise<TypeRecord | undefined>;
}

/** EDGE's registry of what its enabled plugins publish. */
export interface Registry extends TypeRegistry {
  /** Every enabled plugin's types. */
  listTypes(): Promise<TypeRecord[]>;
  /** Every enabled plugin's skills, with the operation records their tools name. */
  listSkills(): Promise<SkillCatalog>;
}

/** The skills of EDGE's enabled plugins and the operation records (`Obj.toJSON`) their tools resolve against. */
export type SkillCatalog = {
  readonly skills: readonly SkillRecord[];
  readonly operations: readonly object[];
  /** Every enabled plugin's hooks; absent from an EDGE that predates listing them. */
  readonly hooks?: readonly HookRecord[];
};

/** One invocation of an operation the bundle's primary plugin handles. */
export type InvokeRequest = {
  /** The operation's key, bare (`org.example.op`) or as a DXN (`dxn:org.example.op`). */
  readonly operationKey: string;
  readonly input?: unknown;
  /** The space the operation runs in; without one it gets no database. */
  readonly spaceId?: string;
};

/**
 * What differs between two calls to the same isolate, passed with each call rather than in `env`. Every field is
 * optional: a host reads only the fields its {@link PROTOCOL_VERSION} knows, and EDGE sends a host only those.
 */
export type InvocationScope = {
  /** Mints the caller's credentials; bound by EDGE to this caller and space. */
  readonly accessTokenService?: EdgeFunctionEnv.AccessTokenService;
  /** URI of the chat or feed of the agent turn that made the call; handlers get its `HarnessService`. Version 2. */
  readonly conversation?: string;
  /** The conversation a channel reply is routed back to, when it differs from `conversation`. Version 2. */
  readonly origin?: string;
  /** The identity the invocation acts for; absent for a trigger or a process turn. Version 2. */
  readonly caller?: Caller;
  /** Receives the invocation's trace messages. Version 2. */
  readonly traceSink?: TraceSink;
  /** A process id the caller minted; the caller then owns the start and end envelopes. Version 2. */
  readonly pid?: string;
  /** The invoking process, stamped on every trace message as `meta.parentPid`. Version 2. */
  readonly parentPid?: string;
  /** The run this invocation continues (`Trace.Meta.runId`). Version 2. */
  readonly runId?: string;
  /** Resolves when the caller cancels the invocation. Version 2. */
  readonly cancellation?: CancellationSignal;
  /** TEST-ONLY. Pins the ids the invocation mints. Version 2. */
  readonly idSeed?: IdSeed;
  /** Services only EDGE holds, bound to this invocation's space, caller and conversation. Version 2. */
  readonly services?: HostServices;
  /** Runs an operation the bundle does not handle, re-entering EDGE's router. Version 2. */
  readonly operations?: OperationHost;
  /**
   * Calls a contract another plugin provides, re-entering EDGE's service router. A host built before it ignores it,
   * and its handlers then find no provider for a contract their own plugin does not provide.
   */
  readonly contracts?: ContractHost;
  /** The caller's working set, which the invocation's database opens from; a host built before it ignores it. */
  readonly workingSet?: WorkingSetService;
  /**
   * `Agent.Service` for the conversation the invocation works for, served by the EDGE process that hosts the session.
   * The bundle's operations get it as their `Agent.Service`; a bundle with none provides no `Agent.Service`. A host
   * built before it ignores it. EDGE's also serves {@link AgentSession}, which hosts built before the session verbs
   * were unflattened read (EDGE spec D-25, D-28).
   */
  readonly agent?: AgentService;
};

/**
 * The `Agent.ServiceApi` verbs that are not process control: those go through the broker's process manager, which the
 * bundle's host drives for `spawn`, `enqueueMessage` and `setAlarm` (EDGE spec D-24, D-26).
 */
export type AgentSessionVerb = Exclude<AgentVerb, 'enqueueMessage' | 'setAlarm' | 'spawn'>;

/**
 * `Agent.Service` across the bundle boundary (EDGE spec AgentService), one method per session verb (D-25), each with
 * its arguments and result in JSON form and a failure as data.
 */
export type AgentService = {
  readonly [Verb in AgentSessionVerb]: (
    ...args: AgentVerbs[Verb]['args']
  ) => Promise<AgentResult<AgentVerbs[Verb]['result']>>;
};

/**
 * The flattened `Agent.Service` EDGE still serves to hosts built before {@link AgentService} (EDGE spec D-28). Each verb crosses as one
 * {@link AgentSession.call} with its arguments and result in JSON form (see {@link AgentVerbs}); the processes a verb
 * names (`spawn`, a session's live process) are driven through {@link AgentSession.process} and
 * {@link AgentSession.processRpc}, the `RemoteProcessManager.Control` surface in {@link ProcessProtocol} shapes.
 */
export interface AgentSession {
  call<Verb extends AgentVerb>(
    verb: Verb,
    args: AgentVerbs[Verb]['args'],
  ): Promise<AgentResult<AgentVerbs[Verb]['result']>>;
  process<Op extends AgentProcessOp>(
    request: AgentProcessRequests[Op]['request'] & { readonly op: Op },
  ): Promise<AgentResult<AgentProcessRequests[Op]['result']>>;
  /** The process's RPC group, as effect-rpc over HTTP: the request is served by the process's own endpoint. */
  processRpc(spaceId: string, pid: string, request: Request): Promise<Response>;
}

/** A verb's outcome; a failure is data, since Workers RPC drops an error's class (`NoCurrentSessionError` by name). */
export type AgentResult<Value> =
  | { readonly ok: true; readonly value: Value }
  | { readonly ok: false; readonly error: Failure };

/** An `Agent.Service` URI (a session, feed, agent or object) as a string. */
type Uri = string;

/** `ContentBlock`s in their JSON form. */
type ContentJson = readonly unknown[];

/**
 * Every `Agent.ServiceApi` member but `hydrate` (a no-op in a bundle), with its JSON arguments and result. A session or
 * object travels as its URI; the bundle resolves the URIs it receives in its own space database.
 */
export type AgentVerbs = {
  /** Opens the session's process with the options it was created with; EDGE takes no per-open options. */
  open: { args: [session: Uri]; result: null };
  getContext: { args: [session: Uri]; result: Uri[] };
  addContext: { args: [session: Uri, context: Uri[]]; result: null };
  submitPrompt: {
    args: [
      session: Uri,
      prompt: string | ContentJson,
      options?: {
        sender?: { name?: string; identityDid?: string; email?: string };
        thread?: string;
        /** The encoded `Agent.SubmitPromptOptions.annotations`, copied into the appended message's `properties`. */
        annotations?: Record<string, unknown>;
      },
    ];
    result: null;
  };
  /** Whether the session is working on a turn, now: a live atom would hold an RPC open past the invocation. */
  running: { args: [session: Uri]; result: boolean };
  waitForCompletion: { args: [session: Uri]; result: null };
  terminate: { args: [session: Uri]; result: null };
  /** The session's live process, whose ephemeral trace the bundle reads through {@link AgentSession.process}. */
  sessionProcess: { args: [session: Uri]; result: ProcessProtocol.ProcessInfo | null };
  currentSession: { args: []; result: Uri };
  currentFeed: { args: []; result: Uri };
  currentAgent: { args: []; result: Uri | null };
  currentThread: { args: []; result: string | null };
  enqueueMessage: { args: [content: ContentJson]; result: null };
  /** `at` is an ISO-8601 instant. */
  setAlarm: { args: [at: string, message: string | null]; result: null };
  listSessions: { args: [options?: { agent?: Uri }]; result: Uri[] };
  listAgents: { args: []; result: Uri[] };
  /** Spawns one of the host's processes by key, stamped with the caller's session, agent and thread. */
  spawn: {
    args: [request: ProcessProtocol.SpawnProcessRequest, options?: { session?: Uri; thread?: string }];
    result: ProcessProtocol.ProcessInfo;
  };
  delegate: {
    args: [
      request: {
        target: { kind: 'thread' } | { kind: 'session'; session?: Uri } | { kind: 'agent'; agent: Uri };
        message?: ContentJson;
        task?: Uri;
        purpose?: string;
      },
    ];
    result: { thread?: string; session?: Uri };
  };
  waitForThread: { args: [thread: string]; result: string };
};

export type AgentVerb = keyof AgentVerbs;

/** `RemoteProcessManager.Control` verbs on a process a verb named, in {@link ProcessProtocol} shapes. */
export type AgentProcessRequests = {
  status: { request: ProcessTarget; result: ProcessProtocol.ProcessInfo };
  submitInput: { request: ProcessTarget & { readonly input: unknown; readonly idempotencyKey?: string }; result: null };
  terminate: { request: ProcessTarget & { readonly idempotencyKey?: string }; result: null };
  readEvents: { request: ProcessTarget & { readonly cursor: number }; result: ProcessProtocol.ProcessEventsResponse };
};

export type AgentProcessOp = keyof AgentProcessRequests;

type ProcessTarget = { readonly spaceId: string; readonly pid: string };

/** What serves each verb, one function per verb; a throw becomes the verb's failure. */
export type AgentVerbHandlers = {
  readonly [Verb in AgentVerb]: (...args: AgentVerbs[Verb]['args']) => Promise<AgentVerbs[Verb]['result']>;
};

/** What serves each process verb; a throw becomes its failure. */
export type AgentProcessHandlers = {
  readonly [Op in AgentProcessOp]: (
    request: AgentProcessRequests[Op]['request'],
  ) => Promise<AgentProcessRequests[Op]['result']>;
};

/** Runs `verb` on its handler, returning a throw as a {@link Failure}, which keeps the error's name across RPC. */
export const callAgentVerb = <Verb extends AgentVerb>(
  handlers: AgentVerbHandlers,
  verb: Verb,
  args: AgentVerbs[Verb]['args'],
): Promise<AgentResult<AgentVerbs[Verb]['result']>> => settle(() => handlers[verb](...args));

/** Runs a process verb on its handler; see {@link callAgentVerb}. */
export const callAgentProcess = <Op extends AgentProcessOp>(
  handlers: AgentProcessHandlers,
  request: AgentProcessRequests[Op]['request'] & { readonly op: Op },
): Promise<AgentResult<AgentProcessRequests[Op]['result']>> => settle(() => handlers[request.op](request));

const settle = async <Value>(run: () => Promise<Value>): Promise<AgentResult<Value>> => {
  try {
    return { ok: true, value: await run() };
  } catch (error) {
    return {
      ok: false,
      error: {
        code: 'failed',
        message: error instanceof Error ? error.message : String(error),
        ...(error instanceof Error ? { name: error.name, stack: error.stack, encoded: ErrorCodec.encode(error) } : {}),
      },
    };
  }
};

/** An identity EDGE verified. */
export type Caller = {
  readonly identityKey: string;
  readonly identityDid: string;
};

/** TEST-ONLY. A ULID seed: `time` is the pinned timestamp, `seed` starts the random component's PRNG. */
export type IdSeed = {
  readonly time: number;
  readonly seed: number;
};

/** Where an invocation's trace messages go: each is a `Trace.Message` in `Obj.toJSON` form. */
export interface TraceSink {
  /** Over RPC every call returns a promise; the host drains them before the invocation returns. */
  write(message: object): void | Promise<void>;
}

/** Resolves when the invocation is cancelled; the caller also settles it when the invocation ends. */
export interface CancellationSignal {
  waitForCancel(): Promise<void>;
}

/**
 * A service EDGE serves to the bundle: an Effect service whose methods each return an Effect, or a Stream for those
 * named in `streams`.
 */
export type ServiceDescriptor = {
  /** The service's Effect key, e.g. `@dxos/plugin-discord/DiscordBotService`. */
  readonly key: string;
  readonly streams?: readonly string[];
};

/** The services EDGE serves to one invocation. */
export type HostServices = {
  readonly descriptors: readonly ServiceDescriptor[];
  readonly host: ServiceHost;
};

/** Calls a method of a service EDGE serves; arguments and the result are JSON (ECHO objects in `Obj.toJSON` form). */
export interface ServiceHost {
  call(service: string, method: string, args: readonly unknown[]): Promise<ServiceResult>;
}

/**
 * What a {@link ServiceBrokerHost} call acts in, as for a nested operation: a contract's call runs as an invocation of
 * the plugin that provides it.
 */
export type ServiceBrokerOptions = OperationOptions;

/** {@link ServiceHost} for every space: the caller names the space and conversation each call acts in. */
export interface ServiceBrokerHost {
  /** The services the broker serves. */
  services(): Promise<ServiceDescriptor[]>;
  call(
    service: string,
    method: string,
    args: readonly unknown[],
    options: ServiceBrokerOptions,
  ): Promise<ServiceResult>;
}

/** A method's result, a stream's items as an array; a failure is data, as for `invoke`. */
export type ServiceResult =
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false; readonly error: Failure };

/**
 * What a nested call carries from the invocation that makes it. `COMPUTE` and `SERVICE_BROKER` serve every space, so
 * the bundle's host passes it on with each call; EDGE trusts it as it trusts the space (EDGE spec D-27, D-29). The
 * space-bound services travel only to a call in the invocation's own space.
 */
export type InvocationContext = Pick<
  InvocationScope,
  'origin' | 'caller' | 'runId' | 'traceSink' | 'accessTokenService' | 'workingSet' | 'agent'
>;

/** Options of a nested invocation. */
export type OperationOptions = InvocationContext & {
  readonly spaceId?: string;
  readonly conversation?: string;
  readonly parentPid?: string;
  readonly idSeed?: IdSeed;
};

/** One batch of a code-mode isolate's channel, as `@dxos/agent-code-mode`'s `WorkerdBridge` sends it. */
export type ChannelSend = (batch: unknown[]) => Promise<void>;

/** EDGE's router, for operations of other plugins, and the host of code-mode scripts. */
export interface OperationHost {
  invoke(operationKey: string, input: unknown, options: OperationOptions): Promise<InvokeResult>;
  /**
   * Runs a code-mode script in an isolate EDGE hosts, which serves the script's ECHO client itself; every other call
   * the script makes comes back over the channel (EDGE spec D-36). `init` is `@dxos/agent-code-mode`'s `SandboxInit`,
   * and `post` and `attach` are the channel's two ends, as `WorkerSandboxWorkerd.remote` passes them. Settles when the
   * caller lets the isolate go. Absent on an EDGE that hosts no scripts; a turn there uses tool calling.
   */
  runScript?(init: unknown, post: ChannelSend, attach: (deliver: ChannelSend) => Promise<void>): Promise<void>;
}

/**
 * One call of a member of a service contract the bundle's primary plugin provides. Services have their own verb: a
 * contract is not an operation, is not listed among the catalog's operations, and is not reached by `invoke`.
 */
export type ServiceCallRequest = {
  /** The contract's key. */
  readonly service: string;
  /** The member, as the host names it: `call/<method>` or `get/<property>`. */
  readonly member: string;
  /** The member's payload as the JSON text of its schema; empty for a member that takes nothing. */
  readonly payload: string;
  /** The space the call runs in; without one the provider gets no database. */
  readonly spaceId?: string;
};

/** A member's result as the JSON text of its schema, a stream's items as one array; a failure is data, as for `invoke`. */
export type ServiceCallResult =
  | { readonly ok: true; readonly value: string }
  | { readonly ok: false; readonly error: Failure };

/** EDGE's service router, for contracts other plugins provide. */
export interface ContractHost {
  call(service: string, member: string, payload: string, options: OperationOptions): Promise<ServiceCallResult>;
}

/** Why an invocation failed. */
export type ErrorCode =
  /** The primary plugin handles no operation with the key. */
  | 'operation-not-found'
  /** The primary plugin provides no contract with the key. */
  | 'service-not-found'
  /** The request is malformed, or names a space the isolate has no bindings for. */
  | 'invalid-request'
  /** The plugin failed to activate, or the handler failed. */
  | 'failed';

export type Failure = {
  readonly code: ErrorCode;
  readonly message: string;
  /** The error's name, e.g. a handler's typed error tag. */
  readonly name?: string;
  readonly stack?: string;
  /**
   * The handler's error as `ErrorCodec` encodes it, cause chain included, which EDGE rethrows so a caller sees the
   * error operation-service would have raised. Version 2.
   */
  readonly encoded?: SerializedError;
};

export type InvokeResult =
  | { readonly ok: true; readonly output: unknown }
  | { readonly ok: false; readonly error: Failure };

/** A plugin the bundle activates. */
export type PluginRecord = {
  readonly key: string;
  readonly name?: string;
};

/** A skill as data: its instructions are resolved, since their `Text` lives in no database. */
export type SkillRecord = {
  readonly key: string;
  /** The skill's version (`Obj.getMeta(skill).version`), so a versioned `dxn:` reference can address it. */
  readonly version?: string;
  readonly name: string;
  readonly description?: string;
  readonly instructions?: string;
  readonly mcpPrompt: boolean;
  readonly tools: readonly string[];
  /**
   * Whether an agent may enable the skill itself (`Skill.agentCanEnable`);
   * the skill manager refuses one without it.
   */
  readonly agentCanEnable?: boolean;
};

/**
 * A lifecycle hook the bundle's plugin contributes (`AppCapabilities.HookDefinition`), as data: its operation is named
 * by key and is one of the catalog's operations, so the hook runs in the bundle.
 */
export type HookRecord = {
  /** Stable id the trace names the hook by. */
  readonly key: string;
  /** Id of the plugin that contributes the hook; settings turn hooks on and off by plugin. */
  readonly plugin: string;
  readonly event: 'end-request' | 'failed-request';
  /** Key of the skill that must be bound for the hook to fire; absent fires for every conversation. */
  readonly skill?: string;
  /** Key of the operation the hook runs. */
  readonly operation: string;
  /**
   * The operation's input, a JSON object. Typed `object`, as the catalog's operations are, since the catalog crosses
   * Workers RPC, whose types reject `unknown` values.
   */
  readonly input?: object;
  /** Runs in the background: the request settles without waiting for it. */
  readonly async?: boolean;
};

/**
 * A service contract the bundle's plugin provides to other plugins. EDGE indexes it by `key` and sends the contract's
 * calls to the bundle's {@link Entrypoint.callService}.
 */
export type ServiceRecord = {
  /** The contract's key. */
  readonly key: string;
  readonly version: string;
  /** The id of the provider, which is the contract's key unless the provider names itself. */
  readonly provider: string;
  readonly lifecycle: string;
};

/**
 * A durable operation (`Operation.Durable`) the bundle's plugin contributes. EDGE indexes it by `key` and hosts each
 * process spawned under it in a facet running the bundle's {@link PROCESS_CLASS}.
 */
export type ProcessRecord = {
  readonly key: string;
  readonly name?: string;
};

/** An ECHO type the bundle contributes. */
export type TypeRecord = {
  readonly typename: string;
  readonly version: string;
  readonly jsonSchema: object;
};

/** A plugin module that failed to load or activate; a bundle with any is not fit to publish. */
export type FailureRecord = {
  readonly id: string;
  readonly phase: string;
  readonly reason: string;
  readonly message: string;
};

/**
 * What a bundle contributes on EDGE, as JSON: read by the registry, the router and MCP without starting an isolate.
 * Operations are `PersistentOperation` objects in `Obj.toJSON` form; a consumer hydrates them with `Obj.fromJSON`.
 */
export type Catalog = {
  /** The plugin the bundle publishes; everything else in the catalog is its own. */
  readonly plugin: PluginRecord;
  readonly operations: readonly object[];
  readonly skills: readonly SkillRecord[];
  /** Absent from a catalog written by a host published before hooks were listed. */
  readonly hooks?: readonly HookRecord[];
  /** Absent from a catalog written by a host published before services were listed. */
  readonly services?: readonly ServiceRecord[];
  /** Absent from a catalog written by a host published before processes were listed ({@link PROCESS_SINCE}). */
  readonly processes?: readonly ProcessRecord[];
  readonly types: readonly TypeRecord[];
  readonly failures: readonly FailureRecord[];
  /** The {@link PROTOCOL_VERSION} of the host that produced the catalog; absent before versioning. */
  readonly protocolVersion?: number;
};

/** The RPC surface of a plugin bundle's Dynamic Worker. */
export interface Entrypoint {
  /** Activates the plugin, once per isolate, and returns what it contributes; rejects only if the host cannot start. */
  describe(): Promise<Catalog>;
  /** Runs an operation of the primary plugin. */
  invoke(request: InvokeRequest, scope?: InvocationScope): Promise<InvokeResult>;
  /**
   * Runs one member of a contract the primary plugin provides. Present in a bundle whose catalog lists `services`;
   * EDGE calls it for no other bundle.
   */
  callService(request: ServiceCallRequest, scope?: InvocationScope): Promise<ServiceCallResult>;
  /** The {@link PROTOCOL_VERSION} of the bundle's host, without activating the plugin. */
  protocolVersion(): Promise<number>;
}

/** What EDGE asks a facet to host: one process of the bundle's plugin, named by the pid EDGE minted. */
export type ProcessDescriptor = {
  readonly spaceId: string;
  readonly pid: string;
  /** A key of the catalog's {@link ProcessRecord}s. */
  readonly key: string;
  readonly name?: string;
  /** The process that spawned this one, as EDGE reports it; the facet's runtime does not supervise it. */
  readonly parentPid?: string;
  readonly environment?: ProcessProtocol.ProcessEnvironment;
  /** The pre-encoded annotation values. */
  readonly annotations?: CloneableRecord;
};

/**
 * A value a process encodes (an output, a trace message, an annotation), which crosses the facet boundary by
 * structured clone. Typed shallow because Workers RPC maps an `unknown` field to `never`.
 */
export type Cloneable = object | string | number | boolean | null;

/** Annotation values by key; see {@link Cloneable}. */
export type CloneableRecord = { readonly [key: string]: Cloneable };

/** `value` as a {@link Cloneable}; `undefined`, functions and symbols, which do not cross, become `null`. */
export const toCloneable = (value: unknown): Cloneable =>
  typeof value === 'object' || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
    ? value
    : null;

/** A process as EDGE's process routes answer it: `ProcessProtocol.ProcessInfo` with the failure as its message. */
export type HostedProcessInfo = Omit<ProcessProtocol.ProcessInfo, 'error' | 'params'> & {
  readonly params: { readonly name: string | null; readonly annotations: CloneableRecord };
  readonly error: string | null;
};

/** A `ProcessProtocol.ProcessEvent` a facet records; the process exiting shows in {@link HostedProcessInfo}. */
export type HostedProcessEvent =
  | { readonly _tag: 'output'; readonly seq: number; readonly data: Cloneable }
  | { readonly _tag: 'trace'; readonly seq: number; readonly message: Cloneable };

/** A page of the process's event log; see `ProcessProtocol.ProcessEventsResponse`. */
export type ProcessEventsPage = {
  readonly events: readonly HostedProcessEvent[];
  readonly cursor: number;
  readonly truncated: boolean;
  readonly info: HostedProcessInfo | undefined;
};

/** Options for {@link ProcessFacet.drain}. */
export interface ProcessDrainOptions {
  /** Keep running turns until the process stops producing events, rather than for one turn. */
  untilIdle?: boolean;
  maxRounds?: number;
  /**
   * Also wait for alarms set for a later time. Off by default: the drain waits only for alarms that are due now, so a
   * process idling on a timer (as the Mandelbrot sample does for 30 seconds) does not hold it. With it on, the wait can
   * be very long, up to the longest timer the process sets.
   */
  waitForFutureAlarms?: boolean;
}

/** Outcome of {@link ProcessFacet.drain}. */
export type ProcessDrainResult = {
  /** Handler rounds actually run. */
  readonly rounds: number;
  /** True when the process stopped making progress before the round cap. */
  readonly exhausted: boolean;
  readonly info: HostedProcessInfo;
};

/**
 * The RPC surface of {@link PROCESS_CLASS}, one instance per process, run by EDGE as a facet of the Durable Object that
 * supervises the process. The facet owns the process runtime, its event log and its storage.
 *
 * A facet cannot set a platform alarm, so every answer carries the process's `alarmDueAt` and the supervisor sets the
 * alarm for it, then calls {@link runAlarm} when it fires. Every verb but {@link start} answers `undefined` (or 404 for
 * `rpcFetch`) when the facet hosts nothing, which it learns from its own storage after a restart.
 */
export interface ProcessFacet {
  /** Spawns the process, or revives the one this facet already hosts. */
  start(descriptor: ProcessDescriptor): Promise<HostedProcessInfo>;
  status(): Promise<HostedProcessInfo | undefined>;
  /** Records an input (decoded with the process's own input codec) and waits for the turn it starts to settle. */
  submitInput(input: unknown): Promise<HostedProcessInfo | undefined>;
  readEvents(cursor: number): Promise<ProcessEventsPage>;
  drain(options?: ProcessDrainOptions): Promise<ProcessDrainResult | undefined>;
  terminate(): Promise<HostedProcessInfo | undefined>;
  /** Serves the process's RPC group as effect-rpc over HTTP (NDJSON). */
  rpcFetch(request: Request): Promise<Response>;
  /** Runs the work due when the supervisor's platform alarm fires. */
  runAlarm(): Promise<HostedProcessInfo | undefined>;
}
