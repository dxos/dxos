# Isolation between agents

A fictional advisory firm's desk for three clients. Email comes in, a rule sends each message to its client's own space,
and that client's own agent records facts, plans tasks and drafts replies. What the agent may not or cannot answer goes
to a person.

The point is the wall between clients. An agent cannot leak what it cannot read, so each agent has its own identity and
is a member of three spaces only: its client's, the shared Knowledge, and one where it can ask the Rules analyst for help.

The Rules analyst is an agent that serves no client. It alone reads the Rulebook, the regulator's full guidance. When a
client's agent finds no answer of its own, it hands the analyst a general question, waits, and writes the reply itself.
The analyst never sees the client's space, and the client's agent never sees the Rulebook.

Everything is invented: the clients, the regulator and its rules.

## Start

```bash
moon run storybook-react:serve -- --port=9009
```

Open `http://localhost:9009/?path=/story/stories-stories-agent-isolation--default`. If the port is in use, pick
another. Opening the desk takes a few seconds: it makes five identities and nine spaces, and invites the agents.

The stories under `IsolationBlocks` show one part of the desk at a time.

## Drive

The controls are at the top of the inbox. Each email there shows the client it was routed to and how far that client's
agent has come with it.

1. **Send next message**, twice. Ada at Northbank and Bram at Tallypay each get a reply. Select Bram's message in
   the inbox: the task list narrows to what came of it. Beside it are the email and the reply, followed by a card with
   the reply's sources, split into the client's own records and the shared rules. The funnel button shows every task again. The icon on each task is its agent, in a colour of
   its own for each client.
2. **Send next message**, twice more. An outage and an unknown sender both wait in **Exceptions**.
3. Open **Exceptions**. For the outage, use the proposed reply or type another; the agent finishes the task. For Dana
   Reed, choose Fernlend; Fernlend's agent takes the message from there.
4. **Send next message** again, open **Master** and select **A branch** in the inbox. Bram asks about a branch in
   Dunmere, which Tallypay's agent cannot answer. The step
   **Ask the Rules analyst** appears in the analyst's colour, and the answer comes back with a source in the Rulebook.
   The **Rules analyst** tab shows the question as the analyst received it, with no client's name in it.
5. **Start the generators** and watch the rest of the 26 emails arrive. The button at the top right of **Master** shows
   the same tasks as a timeline.
6. **Publish the new rule**. Every client gets an assessment of its own, made by its own agent from its own records.
7. Open **Clients**. Each column is one space. The button in a column's header shows that client alone.

**Reset** discards every identity and space and starts again. The same emails and answers always give the same result.

## What is real

- Identities, invitations, membership and replication between five separate clients.
- The router: a rule on the sender's domain (`desk/router.ts`). No model reads mail for more than one client.
- The search for evidence, the confidence it gives and the choice to answer or hand over (`desk/evidence.ts`).
- The hand-over to the Rules analyst: a task in a space that one client's agent and the analyst share. A question that
  names a client is refused and goes to the operator.
- The master list: one query of the operator's over the spaces they belong to. Nothing is copied out of a client's space.

## What is scripted

- The emails, the facts recorded for each, and the general form of a question that goes to the analyst
  (`fixtures/fixtures.ts`).
- The wording of replies: a template around the passages found (`desk/policy.ts`). No model runs in this demo. Each such
  reply ends by saying it was generated and how to reach a specialist; one the operator writes does not.
- The rules that send incidents and money to a person: word lists in the same file.
- The times on tasks and in the timeline, which follow the emails' dates and not the clock.

## Limits

- No email is sent. A finished task holds a draft. The reply and star buttons on a message do nothing here.
- The Rules analyst can tell which client's agent is asking, because each agent asks in a space of its own. The question
  itself does not say.
- All five clients run in one browser page. The wall is between identities, not between machines.
- An in-memory relay stands in for EDGE. It is the relay that refuses a non-member's read of mail and facts, and a
  reader's write of them. Whether EDGE does the same was not checked.
- Knowledge is read-only for agents as far as facts go. A reader's change to an ordinary object, such as a document, is
  not refused.
