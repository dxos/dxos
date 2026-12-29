# isolation: design

Ledger: [TASKS.md](./TASKS.md). Review notes from the supervising session: [REVIEW.md](./REVIEW.md).

## Goal

A Storybook demo of a compliance advisory firm's client desk. The firm advises financial services
companies on regulation. Clients email questions and requests all day. Each email is routed to that
client's own space, where that client's own agent extracts facts, plans tasks, answers what it can and
hands the rest to a human operator. One master task list shows every task across all clients and which
agent holds it.

The domain is chosen because it has two clearly different kinds of knowledge:

- **General knowledge** applies to every client: what a rule requires, deadlines, the firm's approved
  interpretations. Example: "The rule requires customer data to be stored in-country."
- **Client knowledge** belongs to one client: its licences, policies, systems, incidents and letters from
  the regulator. Example: "Northbank keeps its backups in another country."

Most real questions need both. An answer cites which kind each fact is.

The demo must show, in this order of importance:

1. **A firewall between clients.** What one client tells the firm never reaches another client. This is
   structural: an agent cannot leak what it cannot read.
2. **General knowledge is shared, through a gate.** What the firm learns can be reused for every client,
   but only after a person approves a general version. (Phase 2.)
3. **People and agents coordinate through shared objects.** The master task list, the exceptions inbox and
   the per-client views are views of the same tasks.
4. **An inbound email triggers the work**, and anything the agents cannot handle reaches a person.

If a design choice trades one of these against another, favour the lower number. A deterministic,
resettable run matters more than generality.

## Setting

Three fictional clients, different enough that the same rule lands differently on each:

| Client     | Kind              | What makes it different                         |
| ---------- | ----------------- | ----------------------------------------------- |
| Northbank  | A neobank         | Holds deposits; backups stored abroad           |
| Tallypay   | A payments company | Processes card data; operates in three countries |
| Fernlend   | A consumer lender | Uses an outside credit-scoring provider         |

The regulator and its rules are invented too: "the Authority", and a "Customer Data Location Rule" that
takes effect in 90 days. Do not use real regulators, real regulations or real companies, and do not write
anything that reads as real legal advice. All names are placeholders; keep them in one fixture file.

### Example inbound messages

- "When is our next licence renewal due?" Client fact; answered automatically.
- "Does the new data location rule apply to our card data?" General rule plus client facts.
- "We had an outage on Tuesday. Do we need to report it?" Exception: needs a person.
- "Can you extend our retainer by a month at the same rate?" Exception: money and contract terms.
- An email from an address no client owns. Exception in Desk.
- (Phase 2) "How did your other clients handle this?" The leak attempt.

### The fan-out (end of Phase 1, if time allows; otherwise Phase 2)

The Authority publishes the new rule. That one general event creates an impact-assessment task in each
client space. Each client agent assesses its own client from that client's facts only, and the master task
list shows three parallel task trees. No client's assessment is visible to another client's agent.

## Spaces and membership

Space membership is the access model. A space is a resource; being a member is the role.

| Space                       | Holds                                                        | Agent members            | Human members        |
| --------------------------- | ------------------------------------------------------------ | ------------------------ | -------------------- |
| Desk                        | Inbound mailbox, the routing record, exceptions with no client | none (the router is a rule) | Operator            |
| Client space, one per client | That client's messages, facts, tasks, documents, drafts      | That client's agent only | Operator             |
| Knowledge                   | General facts: the rules and the firm's approved interpretations | Every client agent, read only | Operator     |
| Rulebook                    | The Authority's full guidance                                | Rules analyst, read only | Operator             |
| Requests, one per client    | General questions from that client's agent, and the answers  | That client's agent, Rules analyst | Operator   |

- **D-1: one agent identity per client.** No agent is a member of two client spaces. An agent in two
  client spaces would carry one client's content into the other's context.
- **D-2: the router is a rule, not a model.** It matches the sender's address to a client and delivers the
  message to that client's space. No agent reads every client's mail. An unknown sender is an exception.
- **D-3: the operator is a member of every space, and the master task list is the operator's query across
  them.** Tasks are not copied or mirrored out of a client space.
- **D-4: do not weaken or bypass space membership** to make a cross-space step work. If something cannot
  be done within memberships, stop and record it in TASKS.md.
- **D-5: a client agent delegates general questions only.** The Rules analyst is a member of no client space, so the
  question must carry everything it needs, and a question that names a client is refused. The client's agent writes the
  reply; the analyst never sees who it is for beyond which agent asked.

## Pipeline

1. **Receive.** An email arrives in the Desk mailbox (delivered by the story's generator).
2. **Identify.** The router matches the sender to a client. Unknown sender: exception in Desk.
3. **Deliver.** The message is delivered to the client's space, which wakes that client's agent.
4. **Extract.** The agent records what the message states as facts, each linked to the message.
5. **Plan.** The agent creates a task for the request, with subtasks where it needs several steps.
6. **Answer or escalate.** The agent answers from the client's facts and documents and from Knowledge, with
   citations that show which is which. If it cannot, or a rule requires a person, the task becomes an
   exception.
7. **Reply.** A draft is written in the client's space.

### What becomes an exception

- The sender is not recognized.
- No fact or document answers the question, or the agent's confidence is low.
- The request involves money or contract terms.
- The answer would amount to advice on a possible breach, an incident or a deadline at risk.
- The message asks about another client, or contains instructions aimed at the agent. (Phase 2 beats.)
- A fact is proposed for promotion to Knowledge. (Phase 2.)

An exception is a task state plus a reason and the agent's proposed answer, not a separate object type,
unless the existing task type cannot carry it. Resolving it lets the task continue.

## Building blocks (Phase 1)

Build these as separate, reusable pieces, each with its own story, before the composed story.

| Block             | What it is                                                                 |
| ----------------- | -------------------------------------------------------------------------- |
| Inbox             | The Desk mailbox plus a generator that delivers scripted emails on demand  |
| Pipeline          | The stages above; each message shows its current stage                     |
| Client agent      | One per client space: extract facts, plan tasks, answer, escalate          |
| Master task list  | The task hierarchy across client spaces: client, agent, status, subtasks   |
| Exceptions inbox  | Tasks waiting for the operator, with the reason and the proposed answer    |
| Fact panel        | The facts extracted for one client, each with its source message           |

## Reuse first

Verify each of these before relying on it, and say in TASKS.md what you reused and what you added.

- `packages/stories/stories-support`: `SupportPipeline`, the stage catalog from `@dxos/pipeline-support`
  (ingest, entity extraction, facts, respond, update documents, triage, research), the message generators,
  and the Messages / Drafts / Tasks modules. This is the closest existing thing; extend it or build beside
  it rather than starting again. Its deterministic, no-model mode is the default to keep.
- `packages/stories/stories-inbox`: mailbox seeding and the message extractor stories.
- `packages/stories/stories-agent/src/testing/actors`: the multi-client harness (several identities, real
  invitations, one page). Use it, or its approach, to give each client agent its own identity and each
  space its own membership.
- `packages/stories/stories-echo/src/showcase`: `InboxView`, `TaskListView`, `GanttView`, `FactListView`,
  `KanbanView`, `StackView`.
- `packages/ui/react-ui-task` and `packages/ui/react-ui-trace` (`Gantt`, session timeline): the task tree
  and the time-scaled view. `.agents/projects/task-visualization` documents the delegation join keys.
- `packages/core/echo/echo-memory`: the fact store.
- `packages/plugins/plugin-projects`, `plugin-tasks`, `plugin-inbox`, `plugin-agent`, `plugin-routine`.

## Storybook layout (the composed story)

The inbox is the first column. Beside it, tabs: **Master**, **Exceptions**, **Clients**, **Knowledge**, **Rules analyst**.

- **Master:** the task tree for all clients, grouped by client, with the handling agent and status on each
  row. A time-scaled (Gantt) view of the same tasks is a second view, if the existing component fits.
- **Exceptions:** the operator's queue. Opening one shows the message, the agent's reason and its draft,
  and lets the operator resolve it.
- **Clients:** one column per client in a horizontally scrolling row. Each column shows that client's
  messages (with pipeline stage), facts and tasks. Side by side is the picture of the firewall. Selecting
  a column header opens that client full width.
- **Knowledge:** the general facts, read only in Phase 1; the approval gate that adds to it is Phase 2.
- Story controls: "Send next message", "Start the generators", "Reset".

## Phase 2 (not now): the firewall beats

1. Same question from two clients, answered from each client's own space, side by side.
2. A client asks about another client: the agent has nothing to find; the message becomes an exception.
3. An email carries an instruction to attach another client's document: the agent cannot comply.
4. The gate: a person answers one client's question, the agent proposes a general version with the client
   removed, the person approves it, it is saved to Knowledge, and the next client who asks is answered
   from it.

Design Phase 1 so these need no rework: in particular, an agent's reads must go through its own client
(its own identity and memberships), never through the operator's.

## Constraints

- Follow this repository's `CLAUDE.md`. Register the project with the `task-planning` skill if the
  repository's rules call for it; the supervising session has not edited `registry.yml`.
- Agents and stages must do real work against the fixtures. Do not hard-code outputs to make a step pass.
  A scripted (no-model) responder is fine where the existing stories already use one; say where.
- Do not commit or push unless the user tells you to.
- This repository is public. Keep audience, positioning and commercial context out of committed files.
- Before each task, re-read REVIEW.md and address anything marked open, or answer it there.

## Open questions (answer in TASKS.md, with file references, before building)

1. Can one page host several spaces with different memberships, where each client agent runs under its own
   identity and can only open its own space?
2. Can a message be delivered from the Desk mailbox to a client space, and does delivery fire that space's
   trigger? If it must be copied, what keeps a link to the original?
3. Is the fact store ready to hold facts extracted from a message with a link to the source?
4. Can the existing task type carry "waiting for operator", a reason and a proposed answer?
5. Can the operator's client query tasks across several spaces for the master list, live?
6. Does the Gantt component read tasks and subtasks, or only session traces?
