//
// Copyright 2026 DXOS.org
//

import { EID, type Obj } from '@dxos/echo';
import type * as Drawing from '@dxos/plugin-illustrator/Drawing';
import * as Markdown from '@dxos/plugin-document/Markdown';
import { trim } from '@dxos/util';

import { FENCE, code, dxosPage } from './dxos-page.ts';

/** The drawings the documents embed, by the role each plays. */
export type DocDrawings = {
  composer: Drawing.Drawing;
  data: Drawing.Drawing;
  edge: Drawing.Drawing;
  /** The anatomy of one plugin, which the Plugins document embeds. */
  plugin: Drawing.Drawing;
  /** The assistant and compute packages, which the Agents document embeds. */
  compute: Drawing.Drawing;
  /** A change's two routes off a device, which the MESH document embeds. */
  sync: Drawing.Drawing;
};

export type Docs = {
  /** The root: what Composer is, linking the other two and embedding its architecture. */
  composer: Markdown.Document;
  dxos: Markdown.Document;
  edge: Markdown.Document;
  halo: Markdown.Document;
  mesh: Markdown.Document;
  plugins: Markdown.Document;
  agents: Markdown.Document;
};

// Space-relative URIs, as the editor writes them, so the links resolve in whatever space the template seeds.
const link = (label: string, object: Obj.Unknown) => `[${label}](${EID.make({ entityId: object.id })})`;
const embed = (label: string, object: Obj.Unknown) => `![${label}](${EID.make({ entityId: object.id })})`;

/** The documents that introduce the diagrams (Composer, which links DXOS and EDGE), and one per further layer: HALO, MESH, Plugins and Agents. */
export const makeDocs = (drawings: DocDrawings): Docs => {
  const edge = Markdown.make({
    name: 'EDGE',
    content: trim`
      # EDGE

      The DXOS services on Cloudflare. Composer and the hub CLI reach them through the edge router and the hub, which holds accounts. Behind them run the db, compute, identity, kms, ai and blob services, over KV, R2, D1 and queues.

      Composer talks to the router over one WebSocket plus plain HTTP, and signs in to the hub with a passkey. The hub CLI (\`hub-cli\`) uses the HTTP API only. Each service is its own worker, so the router reaches the others through Cloudflare service bindings rather than over the network.

      Open a service to drill into its diagram; db-service's replication opens a third level.

      ${embed('EDGE architecture', drawings.edge)}

      ## Reading the code

      EDGE lives in its own repository, \`dxos/edge\`, as one Cloudflare worker per service under \`packages/services\`. Each service's \`wrangler.jsonc\` is the place to start: it names the worker, its Durable Objects and the bindings it calls other services through.

      Every box in these drawings carries a \`ref\` to a path in that repository, prefixed \`edge/\`. The client half of each connection lives in this repository, in ${code('packages/core/mesh/edge-client')}. There \`EdgeClient\` (\`edge-client.ts\`) owns the device's WebSocket, and \`EdgeHttpClient\` (\`edge-http-client.ts\`) makes the HTTP calls under \`/db/\`, \`/compute/\`, \`/blob/\`, \`/ai/\` and the other service prefixes.

      ### The front door

      \`edge\` is the router worker every client talks to. Its Hono API (\`src/api.ts\`) mounts the realtime routes and proxies each path prefix (\`/db\`, \`/functions\`, \`/kms\` …) to the service behind it. The \`router\` service holds the live connections: one \`RouterObject\` Durable Object per identity keeps that identity's device WebSockets, and \`SwarmObject\` tracks who is in which swarm. A message for a device, from any service, goes through \`ROUTER_MESSENGER\` to that device's \`RouterObject\`.

      The prefix routing is \`src/service-proxy.ts\`, which forwards a request over the target service's binding. The same worker serves the R2 backup routes (\`src/backups/api.ts\`) and the admin and KMS routes (\`src/admin.ts\`). Data management hands storage purges to \`purge-orchestrator.ts\` through the \`storage-purge\` queue. On the router side, \`src/worker/api.ts\` accepts the WebSocket and the \`/inbox\` API, and \`Inbox\` serves user-to-user notices, which \`EdgeHttpClient\` reaches under \`/inbox/\`. Traffic from a \`RouterObject\` to db-service goes through the \`DATABASE_MESSENGER\` binding.

      ### Accounts

      \`hub-service\` holds accounts and passkey login. The router asks it who a connection belongs to before it lets anything through.

      The hub worker (\`src/worker.ts\`) splits into login and the account API. Passkey and session login are in \`src/auth\`, and sessions live in the \`SESSION_KV\` namespace. The account API (\`src/api\`) goes through the user and plan managers in \`src/db\`, which keep accounts in the hub's D1 database. Other services bind to \`HubServiceEntry\` (\`src/entrypoint/hub-service.ts\`), which also records usage through \`UserMetering\`. \`MailboxObject\` is a Durable Object that holds an account's messages, and the managers reach db-service through the \`DATA_SERVICE\` binding.

      ### Data

      \`db-service\` is the server half of ECHO. A space's replication runs in a Durable Object: the \`SubductionHandler\` takes the frames a client sends, its \`AutomergeReplicator\` merges them, and \`SedimentreeStore\` keeps the result in the object's storage. The \`Indexer\` reads the merged documents to answer queries, and \`SpaceMetadata\` backs the space up to R2. The replicator's lifecycle, including what happens when an instance is evicted, is specified in \`subduction/replication-spec.md\`; the round trip is drawn in the DXOS document.

      Requests enter through \`src/worker/entrypoint\` and the handlers in \`src/worker/api-handler\`. \`SpaceStateMachine\` holds a space's credentials, which decide who may read and write it. Queues replicate separately: \`FeedSpace\` owns a space's feeds and \`FeedReplicator\` syncs them. The \`Indexer\` reads both kinds of data, documents through \`SubductionSource\` and feeds through \`FeedSource\`, and \`QueryExecutor\` answers queries from its index. \`SpaceRegistry\` tracks spaces through a registry queue. The merge itself runs in WebAssembly, built from \`edge/packages/sdk/edge-automerge\`, and the replicator's storage \`Migrations\` sit beside it in \`subduction/migrations\`.

      ### Compute

      \`compute-service\` runs the functions a space deploys. Its \`FunctionInvoker\` runs one when it is called, when a trigger's scheduler fires, or as a workflow step, and hands it the db, ai and kms services. Composer reaches it through the same router, under \`/functions\`.

      Triggers dispatch to a scheduler Durable Object (\`src/triggers/scheduler-object.ts\`), and \`ProcessObject\` spawns invocations for a running process. \`WorkflowExecutor\` feeds a workflow's steps to the invoker one at a time. The invoker loads a function into the runtime (\`src/runtime\`), which reads its code from D1 and R2 and streams its logs to \`FunctionsLogger\`. \`FunctionsRegistry\` stores the code when a function is uploaded. On this repository's side, ${code('packages/core/compute/edge-compute')} holds \`EdgeOperationInvoker\` and \`EdgeTriggerManager\`, whose \`EdgeHttpClient\` calls go to routes such as \`/compute/functions/<functionId>\` and the cron triggers under \`/compute/functions/<spaceId>/triggers/crons\`.

      ## A device connecting

      Every message in the DXOS document's sequence rides one WebSocket per device. Opening it is where EDGE learns who the device is: the client proves its identity with a HALO credential, and the router hands the socket to that identity's Durable Object, which every later message for the identity goes through.

      The handshake is in \`auth-challenge.ts\`, shared by the HTTP and WebSocket clients. \`fetchAuthChallenge\` asks \`/auth\` for a challenge up front. Against an older server, \`handleAuthChallenge\` reads the challenge from the \`VerifiablePresentation\` scheme of a 401's \`WWW-Authenticate\` header instead. The identity that signs it comes from \`auth.ts\`: \`createChainEdgeIdentity\` presents the HALO credential chain, and \`createDeviceEdgeIdentity\` presents a bare device key.

      ${FENCE}mermaid
      %% Enable the Mermaid plugin to view the diagram inline.
      sequenceDiagram
        participant Client as EdgeClient (device)
        participant Router as edge router (Hono API)
        participant Hub as hub-service
        participant RouterObj as RouterObject (per identity)
        participant Db as db-service
        Client->>Router: GET /auth
        Router-->>Client: challenge
        Client->>Client: sign the challenge into a verifiable presentation (HALO)
        Client->>Router: GET /ws/:identityDid/:peerKey (presentation in the WebSocket subprotocol)
        Router->>Router: edgeAuth verifies the presentation
        Router->>Hub: look up the account
        Hub-->>Router: account
        Router->>Router: path identity must match the verified one
        Router->>RouterObj: forward the upgrade (Durable Object named by the identity DID)
        RouterObj-->>Client: socket accepted
        Client->>RouterObj: subduction frames for a space
        RouterObj->>Db: DATABASE_MESSENGER
        Db->>RouterObj: replies and other devices' changes (ROUTER_MESSENGER)
        RouterObj-->>Client: frames
      ${FENCE}

      Once the socket is open, every service reaches the device the same way: through \`ROUTER_MESSENGER\` to its identity's \`RouterObject\`.

      The subprotocol also picks the wire format. \`EdgeWsConnection\` (\`edge-ws-connection.ts\`) turns on flow control when the server accepts \`EdgeWebsocketProtocol.V2\`. \`edge-ws-muxer.ts\` cuts a large message into 16 KB chunks, since Cloudflare caps one WebSocket message at 1 MB. \`EdgeClient\` keeps the socket alive with a \`PersistentLifecycle\`: it reconnects after a failure, reopens the socket when the identity changes, and sends \`__ping__\` to measure round-trip time.
    `,
  });

  const dxos = Markdown.make({
    name: 'DXOS',
    content: dxosPage({
      edge: link('EDGE', edge),
      dataStack: [
        'Open a box to drill into the diagram beneath it; the echo-host box opens a third level.',
        embed('Data stack', drawings.data),
      ].join('\n\n'),
    }),
  });

  const composer = Markdown.make({
    name: 'Composer',
    content: trim`
      # Composer

      A local-first workspace of plugins: the app framework composes core and feature plugins over React UI, on the ${link('DXOS', dxos)} SDK, and syncs and runs remote compute through ${link('EDGE', edge)}.

      Local-first means the data lives on the device. Composer reads and writes a local database, works offline, and syncs when it can. The same code runs in the browser, as a desktop app under Tauri and on mobile; the plugin set differs between them.

      Open a box to drill into the diagram beneath it; the EDGE box opens the EDGE architecture.

      ${embed('Composer architecture', drawings.composer)}

      ## Reading the code

      Composer is an app framework plus a set of plugins; almost every feature is a plugin, so the code reads from the framework outward.

      Start at the app's entry point, then the framework, then one plugin. The data and compute layers come last, and the ${link('DXOS', dxos)} document covers them in more depth.

      ### The app

      ${code('packages/apps/composer-app')} boots the framework and lists the plugins it ships: the core set in \`plugin-defs.core.tsx\`, which the app cannot run without, and the rest in \`plugin-defs.tsx\`.

      \`src/main.tsx\` collects the plugins with \`getPlugins\` and the ones enabled by default with \`getDefaults\`, then hands both to the framework's \`useApp\` hook. The core set includes the client, the graph, the navigation tree and the layout, which is \`DeckPlugin\` on desktop and \`MobilePlugin\` on a phone. Mobile and production builds have their own lists in \`plugin-defs.mobile.tsx\` and \`plugin-defs.production.tsx\`. The services run in a dedicated worker started from \`src/workers\`.

      ### The framework

      ${code('packages/sdk/app-framework')} is a plugin manager. A plugin is a set of modules, each activated by an event and each contributing *capabilities*: surfaces that render an object in a role, operations that act on one, settings, and the services the rest of the app looks up by type. Nothing calls a plugin directly; the framework finds what plugins contribute. ${code('packages/sdk/app-toolkit')} holds the contracts plugins share (surfaces, layout operations, space templates like this one).

      Activation events are values such as \`Startup\`, \`Idle\` and \`SurfacesRequested(role)\` in \`src/common/activation-events.ts\`. When one fires, the \`PluginManager\` activates the modules waiting on it. The activation graph (\`activation-graph.ts\`) orders them so a module that requires a singleton capability starts after its provider. Capabilities are typed tags made with \`Capability.make\` or \`Capability.makeSingleton\`, and a module reads them with \`Capability.get\` or \`Capability.getAll\`. Common tags live in \`Capabilities\`, such as \`ReactSurface\`, \`OperationHandler\` and \`ProcessManager\`. App-level ones live in the toolkit's \`AppCapabilities\`, such as \`AppGraphBuilder\`, \`Settings\` and \`SpaceTemplate\`.

      ### Plugin registry

      Each plugin under ${code('packages/plugins')} has the same anatomy: \`plugin.tsx\` names its modules, \`capabilities/\` contributes them, \`containers/\` are the surfaces, \`types/\` its ECHO schema, and \`PLUGIN.mdl\` states what it does. The UI is built from ${code('packages/ui/react-ui')}.

      This plugin, ${code('packages/plugins/plugin-canvas')}, is an example. \`CanvasPlugin.ts\` holds only \`meta\` and a \`Plugin.lazy\` constructor, so the app lists the plugin without loading its body. \`plugin.tsx\` builds it with \`Plugin.define(meta)\` and one \`Plugin.addModule\` per capability. Each module in \`capabilities/index.ts\` lazy-imports its file and declares when it activates; the settings and operation handler, for example, wait for \`Idle\`. A handler module contributes an \`OperationHandlerSet\` to \`Capabilities.OperationHandler\`, and a surface module contributes \`Surface.create\` entries to \`Capabilities.ReactSurface\`.

      ### Data and compute

      Plugins read and write ECHO objects through the client, which the ${link('DXOS', dxos)} document walks through. Operations run in a process manager (${code('packages/core/compute')}); one that names a remote runtime runs on ${link('EDGE', edge)} instead.

      An operation is a typed definition with input and output schemas, made in ${code('packages/core/compute/compute')}, and its handler is registered separately. \`ProcessManager\` in ${code('packages/core/compute/compute-runtime')} runs each invocation as a process and records its trace. An invocation with \`on: 'edge'\` goes through \`EdgeOperationInvoker\` (${code('packages/core/compute/edge-compute')}) to EDGE's compute service. The assistant is built on the same layer: ${code('packages/core/compute/assistant')} calls the model through ${code('packages/core/compute/ai')} and reaches MCP tools through \`mcp-client\`.
    `,
  });

  const halo = Markdown.make({
    name: 'HALO',
    content: trim`
      # HALO

      HALO is identity in DXOS. Each user has an identity made of keys that their own devices hold, and peers check each other's signatures directly, so no sign-up server says who a user is. Invitations admit devices and members, and recovery runs through ${link('EDGE', edge)}.

      ## Identities and devices

      An identity is a group of keys named by a DID, such as \`did:halo:BA25QRC2FEWCSAMRP4RZL65LWJ7352CKE\`. \`Identity.create\` makes the group and its first member, the key of the device the code runs on. No server issues it, and creating it needs no network. A device is one client storage, such as one browser profile, with a device key of its own. A device signs its changes with that key, and peers check the signature against the identity's members. Clearing a browser's site data deletes that device's keys, so it must join again as a new device.

      ## Adding a device and inviting people

      A new device joins an identity through a device invitation, which \`Identity.share\` starts on a device that is already a member. The new device redeems the invitation code with \`join\`, and the host writes a delegation, a signed statement that admits the new key. The new device then receives the identity's spaces by syncing with the devices that admitted it, or through EDGE. \`Space.share\` starts a space invitation for another identity.

      An \`interactive\` invitation needs host and guest online together. A \`delegated\` one works while the host is offline: the host signs the admitting operations in advance, and EDGE holds them until the guest connects. With the \`shared-secret\` auth method the guest also types a short authorization code that the host shows.

      ## Space membership

      A member is an identity that a space has admitted, with one access level: \`pull\`, \`read\`, \`edit\` or \`admin\`, each including the one before. The identity that creates a space is its first admin, and a guest who joins through \`Space.share\` is an admin until one lowers it with \`Space.updateMemberRole\`. Membership is a graph of signed delegations and revocations that every peer keeps and checks itself. Today spaces replicate through EDGE without end-to-end encryption, and only an admin can change a space's membership.

      ## Recovery

      A recovery key is registered ahead of time and kept off every device, as a recovery code or a passkey. To recover, a new device asks EDGE for a challenge with \`Identity.requestRecoveryChallenge\`, signs it with the recovery key and sends it back with \`Identity.recover\`. EDGE checks the signature, and the identity's agent device, a device of kind \`agent-managed\` whose key EDGE holds, signs the credential that admits the new device. Recovery needs a DXOS account: an identity without an agent device cannot be recovered.
    `,
  });

  const mesh = Markdown.make({
    name: 'MESH',
    content: trim`
      # MESH

      MESH is peer-to-peer networking for devices that share a topic, the key that names one group of devices, such as the devices that have one space open. The devices on a topic find each other, prove they belong and open direct links. MESH treats every route as a transport: a direct WebRTC link and the WebSocket to ${link('EDGE', edge)} are both in use at once.

      ${embed('ECHO replication', drawings.sync)}

      ## Signaling

      EDGE is the signaling server, and each device keeps one WebSocket to it. A space's topic is its space ID, the first 20 bytes of the SHA-256 of its space key. To open a direct link, one peer sends an offer to another through EDGE, the other answers, and the two trade WebRTC signals (session descriptions and ICE candidates) until the link opens. Behind strict NATs and firewalls the link goes through a TURN server, which relays the link's encrypted bytes. A device that loses its WebSocket keeps its open direct links, and cannot open new ones until it reconnects.

      ## Swarms

      A swarm is the set of direct links a device keeps for one topic. Each open space has one, and so does an identity's own HALO space. Space swarms use the MMST topology (mostly minimal spanning tree): a device opens at least 4 links and at most 10, picked from a sample of 20 candidates by XOR distance from its own key. MMST does not guarantee a connected swarm, and where two groups open no link between them, only EDGE joins them.

      ## Teleport

      Teleport is the session two devices run over one direct link. It multiplexes named channels and runs extensions on them. \`dxos.mesh.teleport.auth\` lets each side prove it holds a key the space or identity admitted, \`dxos.mesh.teleport.automerge\` replicates a space's Automerge documents, \`dxos.mesh.teleport.replicator\` replicates its feeds, and \`dxos.mesh.teleport.gossip\` carries presence. Every device announces itself over gossip every 10 seconds, and a peer whose announcement has not arrived for 20 seconds counts as offline.

      ## Offline devices and EDGE

      A space's changes leave a device two ways: over each direct link in the space's swarm, and over the WebSocket to EDGE, which keeps a copy and passes them on to the devices it reaches. Going offline does not close spaces or stop writes: changes stay on the device and replicate when it is online again. A peer that is offline, or behind a network no direct link crosses, gets them through EDGE, so two devices that are never online together still sync. With EDGE replication off, the changes wait on the device for the next direct link.
    `,
  });

  const plugins = Markdown.make({
    name: 'Plugins',
    content: trim`
      # Plugins

      ${link('Composer', composer)} is built on PLEX, a framework for building apps out of plugins. An app is little more than the plugins it loads: each plugin adds types, views, actions and settings, and plugins extend each other through typed contributions instead of imports. Composer's navigation tree, deck, settings and assistant are plugins written against the same API. The pieces live in \`@dxos/app-framework\`.

      ${embed('Plugin anatomy', drawings.plugin)}

      ## Plugins and modules

      A plugin is metadata plus a set of modules: \`Plugin.define\` takes the metadata and \`Plugin.addModule\` adds each module. A module activates on an event, runs once, and contributes to capabilities. A lazy module, made with \`Capability.lazyModule\`, is imported only when its event fires, so a module whose event never fires never loads.

      ## Capabilities

      A capability is a typed slot that modules contribute values to and other modules read. \`Capability.make\` declares a multi capability that any number of modules contribute to, and \`Capability.makeSingleton\` declares one with exactly one provider. A module contributes by returning \`Capability.contribute(tag, value)\`, and reads with \`Capability.get\` or \`Capability.getAll\`. Capabilities are in-process: they do not cross from the app to a worker or another device.

      ## Activation

      An activation event is a named moment in the app's life, which a module names in \`activatesOn\`. The app fires \`ActivationEvents.Startup\` while it boots and \`ActivationEvents.Idle\` once it has painted, and a module with no \`activatesOn\` waits for \`Idle\`. A module's \`requires\` is the second gate: the plugin manager activates the provider of a singleton capability before the modules that require it. A module that fails, or does not finish within 30 seconds, is recorded on the manager's \`failed\` list and its plugin is disabled.

      ## Surfaces

      A surface is a named place in the app's UI that plugins fill with components. A role names the place, such as \`Article\` for the main content area or \`ObjectProperties\` for an object's properties panel. A plugin contributes a component through the \`ReactSurface\` capability with a filter: one or more roles and a guard on the data. The host renders \`<Surface.Surface type={role} data={data} />\`, and the framework finds every contribution whose filter matches.

      ## Operations

      An operation is an action with a name, a typed input and a typed output. Its definition, keyed by a DXN, is separate from its handler, an Effect that a plugin contributes in a handler set through the \`OperationHandler\` capability. The invoker validates the input before the handler runs and the output after. Invoking an operation that no plugin handles fails with \`NoHandlerError\`. One definition serves a button, the command palette and the assistant: a skill, contributed through \`AppCapabilities.SkillDefinition\`, hands operations to the assistant as tools.
    `,
  });

  const agents = Markdown.make({
    name: 'Agents',
    content: trim`
      # Agents

      SAGE runs AI agents as durable processes. An agent is a model in a loop that calls typed operations as its tools, enables skills when a task needs them, and can have an identity of its own. An agent's chats run on ${link('EDGE', edge)} by default, and it also answers on channels outside Composer, such as Discord and email.

      ${embed('Compute', drawings.compute)}

      ## Agents, chats and turns

      An agent object holds a name, instructions and the skills it starts with. A chat is the conversation an agent works in: a feed of messages, the model and the skills enabled in it. A chat runs as an agent process, and a turn is what the process runs for one message: it calls the model, invokes the operations the model asks for, feeds the results back, and repeats until the model answers.

      ## Skills and tools

      A skill is an ECHO object with instructions and a list of operations, and ${link('Plugins', plugins)} contribute skills alongside their operations. A turn gets the operations named by the skills enabled in its chat, not every operation in the space. By default Composer's agents run in code mode, where the model gets one tool, \`eval\`.

      ## Memory

      An agent remembers by writing objects, such as memories and facts. A fact is a statement read from text that passes through the space, such as messages, email or transcripts, and it keeps the source it came from. Every member of the space can see an agent's chats and memories.

      ## Where an agent runs

      By default an agent's chats run on EDGE, so it answers messages and fires its triggers while every device is offline. A plain chat with Composer's assistant runs in the app. A trigger starts an operation on a \`timer\`, \`subscription\`, \`feed\`, \`email\`, \`webhook\` or \`direct\` event, and it runs locally unless it is marked remote. A routine in Composer pairs an operation with the triggers that start it.

      ## Channels

      An agent's \`AgentChannels\` object lists the channels it answers on. On Discord, EDGE runs one bot host per Discord app (\`DiscordBot\`) with a binding table from each Discord channel to its owning space. A message that is not addressed to the bot is kept as context. Otherwise the bot host finds or creates the agent's chat for that thread, the agent's turn runs in an agent process on EDGE, and the reply is posted back through the bot. For email, an Email channel claims \`<handle>@dxos.ai\`, and an \`AgentMailbox\` Durable Object on EDGE keeps one chat per email thread, runs the agent's turn and mails the reply in the same thread. An agent's modes, such as the transcriber for meetings and calls, are skills.
    `,
  });

  return { composer, dxos, edge, halo, mesh, plugins, agents };
};
