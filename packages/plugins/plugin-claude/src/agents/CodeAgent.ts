//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import type * as acp from '@agentclientprotocol/sdk';
import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Atom from 'effect/reactivity/Atom';
import * as Schedule from 'effect/Schedule';
import type * as Scope from 'effect/Scope';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import { type Client } from '@dxos/client';
import * as Agent from '@dxos/compute/Agent';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import { Database, Filter, Obj, Query } from '@dxos/echo';
import { log } from '@dxos/log';
import { McpServer } from '@dxos/mcp-server';
import * as AssistantCapabilities from '@dxos/plugin-assistant/AssistantCapabilities';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as CodingCapabilities from '@dxos/plugin-coding/CodingCapabilities';
import type * as State from '@dxos/plugin-coding/State';
import { toPublicKey } from '@dxos/protocols/buf';
import { isTauri } from '@dxos/util';

import { AgentError } from '../errors.ts';
import * as ClaudeCapabilities from '../types/ClaudeCapabilities.ts';
import * as Settings from '../types/Settings.ts';
import * as AcpAgent from './AcpAgent.ts';
import * as ComposerMcp from './ComposerMcp.ts';
import * as McpProxy from './McpProxy.ts';
import * as Protocol from './Protocol.ts';
import * as Workspace from './Workspace.ts';

/** How long to wait for the agent helper to appear before reporting the agent unavailable. */
const HELPER_WAIT = { attempts: 30, interval: '1 second' } as const;

/** Why an agent is unavailable where nothing can start it: a deployed web app. */
const NO_HOST = 'needs the Composer desktop app or a dev server';

/** How often finished delegations' worktrees are looked for. */
const SWEEP_INTERVAL = Duration.minutes(10);

/** Task statuses that end a delegation; `review` still waits on a person, `failed` on a retry. */
const FINISHED: ReadonlySet<string> = new Set(['done', 'cancelled', 'duplicate']);

export type Definition = {
  /** The harness id chats name (`chat.session.harness`); also the helper's agent directory. */
  id: string;
  label: string;
  icon: string;
  /** Agent-specific options every session opens with (ACP `_meta`), given the Composer tools it is offered. */
  sessionMeta?: (composer: ComposerTools) => Record<string, unknown>;
  /** What a chat can choose for the agent; the model and effort reach `sessionMeta`, the mode the session. */
  choices?: AssistantCapabilities.AgentChoices;
  /** The permission mode a chat that chose none runs in. */
  mode?: (chat: Agent.Session) => string | undefined;
  /**
   * An account credential the agent runs with in place of the machine's own login, read from the chat's space;
   * undefined leaves the agent on the machine's login.
   */
  credential?: Effect.Effect<string | undefined, never, Database.Service>;
};

/** The MCP server a session gets Composer's tools from. */
export type ComposerTools = {
  server: string;
  /** Tools that only read, which an agent may be let call without asking. */
  readOnlyTools: readonly string[];
  /** The chat whose session is opening, for the choices it made (`chat.session`). */
  chat: Agent.Session;
};

/** A coding agent, as a plugin contributes it. */
export type CodeAgent = {
  /** The agent-registry entry. */
  agent: AssistantCapabilities.Agent;
  /**
   * How a turn reaches the agent, for a process that runs it another way; it shares the entry's
   * sessions, so an answer given through the entry reaches whichever runs the turn.
   */
  options: AcpAgent.AgentOptions;
};

/**
 * A coding agent the desktop app runs through its agent helper, as the agent-registry entry a plugin
 * contributes. Where the helper cannot run (the web app) the agent is listed but unavailable.
 */
export const make = (definition: Definition): Effect.Effect<CodeAgent, never, Scope.Scope | Capability.Service> =>
  Effect.gen(function* () {
    const manager = yield* Capability.Service;
    const sessions = yield* AcpAgent.Sessions.make();
    const helper = () => manager.getAll(ClaudeCapabilities.AgentHelper).at(0);
    // Kept alive: the probe sets it once, possibly while nothing is subscribed to it.
    const availability = Atom.make<AssistantCapabilities.AgentAvailability>(
      isTauri() || helper()
        ? { available: false, reason: 'looking for it on this computer' }
        : { available: false, reason: NO_HOST },
    ).pipe(Atom.keepAlive);
    const settings = (): Settings.Settings | undefined => {
      const [atom] = manager.getAll(ClaudeCapabilities.Settings);
      const [registry] = manager.getAll(Capabilities.AtomRegistry);
      return atom && registry ? registry.get(atom) : undefined;
    };
    const state = (): State.State | undefined => {
      const [atom] = manager.getAll(CodingCapabilities.State);
      const [registry] = manager.getAll(Capabilities.AtomRegistry);
      return atom && registry ? registry.get(atom) : undefined;
    };

    // An agent host is the desktop app's sidecar or a dev server's route, which may register after this.
    yield* probe(definition.id, helper, (value) =>
      manager.getAll(Capabilities.AtomRegistry).at(0)?.set(availability, value),
    ).pipe(Effect.forkScoped);
    yield* sweepWorktrees({
      agent: definition.id,
      sessions,
      helper,
      client: () => manager.getAll(ClientCapabilities.Client).at(0),
    }).pipe(Effect.repeat(Schedule.spaced(SWEEP_INTERVAL)), Effect.forkScoped);

    // One MCP server per chat, scoped to the chat's space, built on first use and kept while the app runs.
    const served = new Map<
      string,
      { server: string; handle: ClaudeCapabilities.McpHandle; dispose: () => Promise<void> }
    >();
    const proxies = new McpProxy.Proxies({
      relay: () => helper()?.mcp,
      serverId: randomToken,
      reserved: [ComposerMcp.SERVER_NAME],
    });
    yield* Effect.addFinalizer(() =>
      Effect.promise(async () => {
        await Promise.all([...served.values()].map(({ dispose }) => dispose()));
        served.clear();
      }).pipe(Effect.andThen(proxies.close())),
    );
    const composerTools = (
      chat: Agent.Session,
    ): Effect.Effect<{ servers: acp.McpServer[]; token: string } | undefined, AgentError> =>
      Effect.gen(function* () {
        const agentHelper = helper();
        const client = manager.getAll(ClientCapabilities.Client).at(0);
        const invoker = manager.getAll(Capabilities.OperationInvoker).at(0);
        const spaceId = Obj.getDatabase(chat)?.spaceId;
        if (!agentHelper || !client || !invoker || !spaceId) {
          return undefined;
        }
        let entry = served.get(chat.id);
        if (!entry) {
          const server = randomToken();
          const mcp = ComposerMcp.handler({
            registry: client.graph.registry,
            host: ComposerMcp.host({
              handlers: Effect.suspend(
                () => OperationHandlerSet.merge(...manager.getAll(Capabilities.OperationHandler)).handlers,
              ),
              invoke: (operation, input, target) =>
                invoker.invoke(operation, input, target ? { spaceId: target } : undefined).pipe(Effect.orDie),
              spaceIds: [spaceId],
              database: (id) => client.spaces.get(id)?.db,
            }),
            path: `${Protocol.MCP_PATH}/${server}`,
            // The project skill confirms its space with `whoami` before any write; the chat's space is the only one.
            whoami: () =>
              Effect.suspend(() => {
                const identity = client.halo.identity.get();
                return identity
                  ? Effect.succeed({
                      identityDid: identity.did,
                      ...(identity.profile?.displayName !== undefined && { displayName: identity.profile.displayName }),
                      spaces: [McpServer.describeSpace(spaceId, client.spaces.get(spaceId))],
                    })
                  : Effect.fail(McpServer.failure('invalid_request', 'Composer has no identity yet.'));
              }),
          });
          entry = { server, ...mcp };
          served.set(chat.id, entry);
        }
        // A fresh token per session: the previous agent's stops working once this one starts.
        const token = randomToken();
        const { url } = yield* agentHelper.mcp.serve(entry.server, entry.handle, token);
        return {
          token,
          servers: [
            {
              type: 'http',
              name: ComposerMcp.SERVER_NAME,
              url,
              // Named, not held: `claude` expands it from its environment, and its command line is public.
              headers: [{ name: 'Authorization', value: `Bearer \${${Protocol.MCP_TOKEN_ENV}}` }],
            },
          ],
        };
      });

    const sessionMeta = definition.sessionMeta;
    const device = () => toPublicKey(manager.getAll(ClientCapabilities.Client).at(0)?.halo.device?.deviceKey)?.toHex();
    const options: AcpAgent.AgentOptions = {
      id: definition.id,
      sessions,
      sessionMeta:
        sessionMeta &&
        ((chat) =>
          sessionMeta({
            server: ComposerMcp.SERVER_NAME,
            readOnlyTools: ComposerMcp.READ_ONLY_TOOLS,
            chat,
          })),
      connect: (cwd, toolsToken, chat) => {
        const current = helper();
        if (!current) {
          return Effect.fail(new AgentError({ message: `${definition.label} ${NO_HOST}.` }));
        }
        // Read per start, so a credential connected or replaced since the last agent is the one it gets.
        const db = Obj.getDatabase(chat);
        const credential =
          definition.credential && db
            ? definition.credential.pipe(Effect.provideService(Database.Service, Database.makeService(db)))
            : Effect.succeed(undefined);
        return credential.pipe(
          Effect.flatMap((credential) => current.connect(definition.id, cwd, toolsToken, credential)),
        );
      },
      workspace: (chat) =>
        Effect.gen(function* () {
          const { folder: chosen, elsewhere } = yield* Workspace.sessionFolder(chat, {
            device: device(),
            state: state(),
          }).pipe(Effect.mapError((cause) => new AgentError({ message: cause.message, cause })));
          if (elsewhere) {
            return yield* Effect.fail(
              new AgentError({
                message:
                  elsewhere === 'chat'
                    ? 'This chat works in a folder on another machine: choose its folder on this device in its properties.'
                    : "This chat's project has its code folder on another machine: choose one on this device on the project's overview.",
              }),
            );
          }
          const folder = chosen ?? (yield* helper()?.defaultFolder ?? Effect.succeed(undefined));
          if (!folder) {
            return yield* Effect.fail(
              new AgentError({
                message: `${definition.label} works in a project's code folder: choose one on the project's overview.`,
              }),
            );
          }
          // The helper only accepts an absolute path; `~` cannot be expanded from the page.
          if (!isAbsolutePath(folder)) {
            return yield* Effect.fail(
              new AgentError({
                message: `The ${definition.label} folder must be a full path, such as /Users/me/code/project.`,
              }),
            );
          }

          const key = Workspace.worktreeKey(chat);
          const agentHelper = helper();
          const started = AcpAgent.sessionIdOf(chat, definition.id) !== undefined;
          if (!Workspace.isIsolated(chat, { started }) || !key || !agentHelper) {
            return folder;
          }
          const worktree = yield* agentHelper.worktrees.ensure({
            repository: folder,
            key,
            branch: Workspace.branchName(chat),
          });
          Workspace.recordBranch(chat, worktree.branch);
          return worktree.path;
        }),
      mode: (chat) =>
        definition.mode?.(chat) ?? settings()?.agentPermissionMode ?? Settings.DEFAULT_AGENT_PERMISSION_MODE,
      tools: (chat) =>
        composerTools(chat).pipe(
          // Composer's tools add to a turn; a turn without them still runs.
          Effect.catch((error) =>
            Effect.sync(() => {
              log.warn('Composer tools not offered to the agent', { chat: chat.id, error });
              return undefined;
            }),
          ),
        ),
      connections: (chat, servers, token) => proxies.offer(chat.id, servers, token),
      device,
    };

    const agent: AssistantCapabilities.Agent = {
      id: definition.id,
      label: definition.label,
      icon: definition.icon,
      ...(definition.choices && { choices: definition.choices }),
      availability,
      makeTurnProducer: AcpAgent.makeTurnProducer(options),
      respond: ({ chat, message, requestId, optionId }) =>
        Effect.gen(function* () {
          const feed = yield* Database.load(chat.feed).pipe(Effect.option);
          if (Option.isNone(feed)) {
            log.warn('request answered for a chat without a feed', { chat: chat.id });
            return false;
          }
          return yield* AcpAgent.respond(sessions, { chat, feed: feed.value, message, requestId, optionId });
        }),
    };
    return { agent, options };
  });

/**
 * Removes the worktrees of this agent's delegated chats whose tasks are all finished. A worktree stays
 * whenever that is not certain: its space is not open here, its chat or a task does not load (a
 * deleted chat's worktree is left for the user to remove), its chat is in use, or it holds changes.
 * The branch always stays.
 */
const sweepWorktrees = ({
  agent,
  sessions,
  helper,
  client,
}: {
  agent: string;
  sessions: AcpAgent.Sessions;
  helper: () => ClaudeCapabilities.AgentHelper | undefined;
  client: () => Client | undefined;
}): Effect.Effect<void> =>
  Effect.gen(function* () {
    const agentHelper = helper();
    const spaces = client()?.spaces;
    if (!agentHelper || !spaces) {
      return;
    }
    for (const { key } of yield* agentHelper.worktrees.list) {
      // Each worktree on its own: one that cannot be judged or removed leaves the rest to the sweep.
      yield* sweepOne({ key, agent, sessions, agentHelper, spaces }).pipe(
        Effect.catchCause((cause) => Effect.sync(() => log.warn('worktree not swept', { key, cause }))),
      );
    }
  }).pipe(Effect.catchCause((cause) => Effect.sync(() => log.warn('worktree sweep failed', { cause }))));

const sweepOne = ({
  key,
  agent,
  sessions,
  agentHelper,
  spaces,
}: {
  key: string;
  agent: string;
  sessions: AcpAgent.Sessions;
  agentHelper: ClaudeCapabilities.AgentHelper;
  spaces: Client['spaces'];
}): Effect.Effect<void, unknown> =>
  Effect.gen(function* () {
    const parsed = Workspace.parseWorktreeKey(key);
    const space = parsed && spaces.get(parsed.spaceId);
    if (!parsed || !space?.isOpen || sessions.has(parsed.chatId)) {
      return;
    }
    const chat = yield* Effect.tryPromise(() =>
      space.db.query(Query.select(Filter.id(parsed.chatId))).firstOrUndefined(),
    );
    if (!chat || !Obj.instanceOf(Agent.Session, chat) || chat.session?.harness !== agent) {
      return;
    }
    const tasks = yield* Effect.forEach(chat.tasks, (ref) => Effect.tryPromise(() => ref.tryLoad()));
    if (!tasks.every((task) => task !== undefined && FINISHED.has(task.status ?? 'todo'))) {
      return;
    }
    const outcome = yield* agentHelper.worktrees.remove(key);
    log.info('delegation worktree swept', { key, outcome });
  });

/** 256 random bits as hex, the shape the helper accepts for MCP server ids and tokens. */
const randomToken = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, '0')).join('');

const isAbsolutePath = (path: string): boolean => path.startsWith('/') || /^[A-Za-z]:[\\/]/.test(path);

/** Asks the helper whether the agent's tool is installed, waiting for the helper to start first. */
const probe = (
  id: string,
  helper: () => ClaudeCapabilities.AgentHelper | undefined,
  set: (value: AssistantCapabilities.AgentAvailability) => void,
): Effect.Effect<void> =>
  Effect.gen(function* () {
    for (let attempt = 0; attempt < HELPER_WAIT.attempts; attempt++) {
      const current = helper();
      if (current) {
        set(
          yield* current.agents.pipe(
            Effect.match({
              onFailure: (error): AssistantCapabilities.AgentAvailability => ({
                available: false,
                reason: error.message,
              }),
              onSuccess: (statuses): AssistantCapabilities.AgentAvailability => {
                const status = statuses.find((status) => status.id === id);
                return status?.available
                  ? { available: true }
                  : { available: false, reason: status?.reason ?? 'not included in this agent host' };
              },
            }),
          ),
        );
        return;
      }
      yield* Effect.sleep(HELPER_WAIT.interval);
    }
    set({ available: false, reason: isTauri() ? 'the agent helper did not start' : NO_HOST });
  });
