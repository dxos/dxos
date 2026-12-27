# isolation: tasks

A compliance advisory firm's client desk in Storybook: inbound email, a routing pipeline, one agent per client
space, a master task list and an exceptions inbox. Design: [DESIGN.md](./DESIGN.md). Review notes:
[REVIEW.md](./REVIEW.md).

_Resume: Phase 1 built in `packages/stories/stories-agent/src/isolation`; its README is the runbook.
In review with the relay change (dxos/dxos#14944). Next: Phase 2._

## Phase 0: investigate (no demo code)

- [x] Answer the six open questions in DESIGN.md here, with file references.
- [x] List what will be reused from stories-support, stories-inbox, the actors harness and the showcase
      views, and what must be added. Name the package the work will live in.
- [x] Note anything in DESIGN.md that the code contradicts.

### Findings

Paths are under `packages/`. "Measured" means a test ran three in-process clients, an operator and two agents, over the
in-memory network with no EDGE. It was a throwaway, since deleted, unless a test file is named. The rest is from reading
the code.

#### Summary

The wall between clients is real and works in one page. Two things DESIGN.md assumes needed attention:

- **F-1: feed items and facts do not reach other clients without EDGE or a stand-in. Resolved.** `MemoryEdgeFeeds`
  (`sdk/client-services/src/internal/testing/memory-edge-feeds.ts`), an in-memory stand-in shared by the clients on
  the page, carries them. It did not check membership; it now does (see "Feed relay" below).
- **F-2: ECHO records the READER role but does not enforce it.** A reader's write reached the operator. **Resolved for
  feeds, so for facts and mail:** the relay refuses a reader's writes. Ordinary objects, such as documents, stay
  unprotected.

#### Answers to the open questions

1. **Several spaces and identities in one page: yes.**
   - Measured: agent A does not have space B; its query over all accessible spaces returned only its own object; a
     query naming space B's id returned nothing.
   - `TestBuilder.createLocalClientServices` (`sdk/client/src/testing/test-builder.ts:97`) gives each identity its own
     in-process client and store. Joining is by real invitation, with a role, as in
     `stories/stories-agent/src/testing/actors/scene.ts:197,248`.
   - Limit: all identities run in one browser page, so the wall is between clients, not between processes.
   - F-2: measured, a READER of Knowledge added an object with no error and the operator received it.
     `authorizePut` allows every inbound write (`core/echo/echo-host/src/automerge/automerge-host.ts:1378-1405`).
2. **Delivery from Desk to a client space: yes, into the client's own mailbox feed.**
   - Measured without the relay: the feed object reached the other client; the item appended to it did not (10 s
     wait). With the relay, `sdk/client-e2e/src/memory-edge-feeds.test.ts` shows items going both ways.
   - The router appends a new `Message` to the client's mailbox. It keeps the Desk message id as a foreign key, the
     way triage links a task to its message (`core/compute/pipeline-support/src/SupportStage.ts:23,399`). Only the
     operator can follow that link.
   - Triggers: not tested. The dispatcher supports a `subscription` source
     (`core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts`). The plan is a live query in the agent's own
     client, which needs no plugin runtime for each agent.
3. **Fact store: yes, with the relay.**
   - `attribution.source` is required and `assertion.quote` is available (`core/echo/echo-memory/src/Fact.ts`).
     `extractFacts` sets the source to the message and gives repeatable ids
     (`core/compute/pipeline-support/src/Facts.ts`).
   - Measured with the relay: each agent's facts reached the operator, and facts the operator put in Knowledge reached
     both agents (`sdk/client/src/memory/memory-isolation.test.ts`). Without it they did not (10 s wait).
4. **Task type: yes, no new type needed.** Lines are in `sdk/types/src/types/Task.ts`.
   - Waiting for the operator: status `blocked` (67) and an open question (`getPendingQuestions`, 743).
   - Reason: the question's `context` (163), free text. There is no field for a reason code, so the code goes in a tag
     or a fixed prefix.
   - Proposed answer: a draft in `artifacts` (323). Resolving is `Task.answer` (774), then `Task.setStatus` (613).
   - Agent on each row: `delegate` (296); subtasks: `subtasks` (218).
5. **Operator's query across spaces: yes, live.**
   - Measured: a query over two spaces updated in the operator's client when an agent added an object in its own.
   - A query re-runs when tasks come and go, not when one changes, so the list must also subscribe to each task, as
     `stories/stories-support/src/modules/TasksModule.tsx` does.
6. **Gantt: neither.** `ui/react-ui-trace/src/components/Gantt/Gantt.tsx:40-73` draws plain lanes and segments. The
   existing mapping (`ui/react-ui-trace/src/session-timeline/`) starts from agent sessions, but
   `readTaskStatusChanges` there reads a task's status history. A small mapper from that to lanes is needed.

#### Where the code contradicts DESIGN.md

- "Read only" for agents in Knowledge holds for facts, through the relay, but not for ordinary objects such as
  documents (F-2). The Phase 2 approval gate must therefore publish facts, not documents.
- Delivery through a mailbox feed needs EDGE or the relay (F-1).
- The views in `stories/stories-echo/src/showcase` cannot be reused: they take no props, read a company fixture and
  are not exported. The components under them can.
- The modules in `stories/stories-support` read one space through one client (`SupportContext`), so they cannot show
  several clients.
- `pipeline-support` research searches documents only, a draft takes one citation, and triage makes flat tasks.

#### Feed relay

- `MemoryEdgeFeeds` used to give a space's feeds to any client that named the space's id. It now refuses a read or
  append from a client that is not a member, and does not announce new blocks to it. It judges by the verified
  credentials that the space's other connected members hold; a client's own count only when no other member is
  connected.
- Tested in `memory-isolation.test.ts`: agent A asks for B's facts by space id through its own client and is refused;
  the same request from agent B succeeds. With the check removed, A's request succeeds and the test fails.
- It also refuses an append from a READER. Tested in the same file: a fact agent A writes to Knowledge is refused and
  reaches neither the operator nor agent B. It stays visible on A's own client.
- Whether the real EDGE enforces either rule was not checked.
- The change is in `client-services`, outside the demo package: `feed-syncer.ts`, `layer-specs.ts`,
  `memory-edge-feeds.ts`.

#### Reuse

- `MemoryEdgeFeeds` from `@dxos/client-services/testing`, and the existing fact store (`client.memory`).
- `@dxos/pipeline-support`: the ingest, entities and facts stages, and the confidence rule.
- `TestBuilder` and `performInvitation` from `@dxos/client/testing`; the approach of the actors harness, not its
  `Scene`, which is built for one shared space.
- `TaskList` with `groups` and `hierarchical`, and `TaskQuestion` (`ui/react-ui-task`); `Gantt`
  (`ui/react-ui-trace`); `FactViewer` (`ui/react-ui-rdf`).
- `Mailbox` (`plugins/plugin-inbox`) for Desk. Messages need a `threadId` or the mailbox list hides them
  (`stories/stories-inbox/src/testing/seed.ts`).

#### Add

- Its own folder in an existing package: **`packages/stories/stories-agent/src/isolation`**.
- The fixture file, the five-space setup with its four identities, and reset (discard the relay and
  every client, and rebuild).
- The router rule.
- Stages: plan (task and subtasks), answer (searches facts and documents, cites client and general separately),
  escalate (reason and proposed answer).
- Views: exceptions inbox, client column, master list, task-to-Gantt mapper.

#### Real and scripted

- Real: identities, invitations, membership, replication, the router, search, task state.
- Scripted: the emails; the wording of answers, from a template filled with the facts found; fact extraction, which
  uses recorded facts for each fixture email, as `stories-support` does, with its sentence rule as the fallback.
- "Identical twice" compares content without ids, because message and task ids are random. Dates come from the fixture.

#### Decisions

1. **Facts (F-1): decided by the user.** They stay in the space's feed, in the existing fact store. A local EDGE is
   acceptable if the relay turns out not to be enough.
2. **Read-only Knowledge (F-2): decided by the user.** The relay refuses readers' writes to feeds. Documents stay
   unprotected, and the runbook says so.
3. **Project registry: decided by the user.** No entry in `.agents/projects/registry.yml`.
4. **Home and name: decided by the user.** The demo lives in `stories-agent` as `isolation`, after what it shows. It was
   first built as a package of its own, `stories-client-desk`; this folder was `client-desk`.

## Phase 1: building blocks

Each block gets its own story and can run before the next exists.

- [x] **Fixtures and seed:** three clients (a neobank, a payments company, a lender) with contacts, about
      eight scripted emails each, two emails from unknown senders, three seed documents per client
      (licence summary, data and systems policy, last regulator letter), about fifteen general facts in
      Knowledge about the invented rules. One fixture file; deterministic; a reset.
- [x] **Spaces and identities:** Desk, Knowledge and three client spaces; the operator in all five; one
      agent identity per client, a member of its own space and a reader of Knowledge only.
- [x] **Inbox:** the Desk mailbox and the generator ("Send next message", "Start the generators").
- [x] **Router:** sender address to client by rule; deliver to the client space; unknown sender becomes an
      exception in Desk.
- [x] **Client agent, extract:** facts from the message, linked to their source; the fact panel.
- [x] **Client agent, plan:** a task per request, with subtasks; each task shows its agent.
- [x] **Client agent, answer or escalate:** a draft citing client facts and general facts separately, or an
      exception with a reason and a proposed answer.
- [x] **Master task list:** the task tree across client spaces, by client, agent and status.
- [x] **Exceptions inbox:** the operator's queue; resolving one lets the task continue.
- [x] **Composed story:** tabs Master, Exceptions, Clients; clients as columns in a scrolling row.
- [x] **Tests:** the router rule; that a client agent cannot open another client's space; one end-to-end
      run that is identical twice.
- [x] **Fan-out (if time allows):** publishing the new rule creates an impact-assessment task in each
      client space; three parallel task trees in the master list.
- [x] **Runbook:** how to start the story, drive it and reset it; what is real and what is scripted. Say that
      read-only Knowledge covers facts and not documents, and that the relay, not EDGE, enforces it.

### Notes on what was built

- **Scripted, following stories-support:** facts come from a recording for each fixture email, and replies from a
  template around the passages found. No model runs.
- **Membership:** no step needed more than an agent's own memberships.
- **Fan-out:** the operator files the assessment task in each client's space, naming the new facts in Knowledge; each
  agent assesses its own client.
- **Master list and exceptions:** one query over the operator's spaces, plus a subscription to each task (question 5).
- **Facts in the views are read every half second:** the fact store announces only local writes.
- **`no-evidence`** is a possible exception reason that no fixture email produces.
- **Tests:** `router.test.ts`; `client-desk.test.ts` (an agent finds no space, document or fact of another client; two
  full runs give identical content and the expected outcome for each question); the `Test` story and the block stories
  drive the views.

## Phase 1 additions (asked for after the first build)

- [x] **Delegation:** an agent that serves no client, the Rules analyst, answers general questions for the client agents.
- [x] **Inbox first:** the inbox is the left column; selecting a message shows the tasks that came of it. It is
      `plugin-inbox`'s message list, with a status row on each card (`statusAtom`, new in `InboxStack`).
- [x] **Task detail:** the email and reply in `plugin-inbox`'s conversation view, followed in the same column by the question, if any, and one card of details (`children`, new on
      `ConversationStack.Content`).
- [x] **Agent on each row:** an icon in the assignee column, coloured by client (`getAssigneeHue`, new in `react-ui-task`).
- [x] **Client columns:** each client is a bordered column with sections for messages, tasks and facts.

### Notes on the additions

- **Four more spaces:** the Rulebook, which only the analyst and the operator belong to, and a requests space for each
  client, shared by that client's agent, the analyst and the operator. One shared requests space would have let each
  client's agent read what the others ask.
- **What the analyst learns:** which client's agent asks, from the space it asks in. The request does not name the
  client: one that does is refused and goes to the operator.
- **Scripted:** the general form of a question is recorded in the fixture for each email that needs one.
- **The conversation view shows copies held in memory**, so that its reply actions cannot write drafts to a client's space.

## Phase 2: firewall beats (later)

- [ ] Same question, two clients, two answers.
- [ ] The leak attempt becomes an exception.
- [ ] The injected instruction fails for lack of membership.
- [ ] The approval gate that adds a general fact to Knowledge.
