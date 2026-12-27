---
title: Processes
description: One running invocation, with its own services, lifetime and trace.
---

A process is one run of an [operation](/docs/edge/concepts/operations/). It holds the services the operation needs, it
has a state that the app can watch, and it keeps a trace of what it did. A process can run in the app, in a browser
worker or on EDGE, and the app sees them all in one list.

## Model

An operating system runs each program as a process, with a parent, a state and a way to stop it. Compute does the same
for each run of an operation.

The **process manager** spawns processes and keeps their tree. A process that starts other work spawns it as a child,
linked to itself.

### Lifetime

How long a process lives depends on its operation:

- A short operation becomes a process that takes one input, runs the handler and exits.
- A durable operation, such as an agent, is a process that takes input many times, is idle between inputs and resumes
  where it left off.

### States

A process is in one of these states:

| State       | Means                                                                     |
| ----------- | ------------------------------------------------------------------------- |
| Starting    | The spawn was sent to a remote runtime, which has not acknowledged it yet |
| Running     | It is doing work                                                          |
| Hibernating | It is waiting for a child process or an alarm                             |
| Idle        | It is waiting for input                                                   |
| Terminating | It is being stopped                                                       |
| Terminated  | Something stopped it                                                      |
| Succeeded   | It finished                                                               |
| Failed      | It failed                                                                 |

These pages say a process **hibernates** when it waits on a child or an alarm, and is idle when it waits for input.

### Services

A process gets the [services](/docs/edge/concepts/services/) its operation requires from its host. A provider builds
each one, and its lifecycle says how widely one instance is shared: across the whole application, per space, per
process, or per call. The services include:

- The space's ECHO database. The process reads and writes objects through it like a device.
- Storage of its own. This is a key-value store scoped to the process, and it survives hibernation.
- The space's **secrets**, which are API keys and tokens for outside services.
- The trace, and `AiService` for operations that call a model.

A service the host cannot bind is left out, and a provider that requires a missing service is not built.

### Authority

An operation can declare the **permissions** it requires: what the process that invokes it must be allowed to do,
such as send email from a mailbox. Each one names a command and, optionally, the subject it acts on. The subject can
come from the operation's input, such as its `mailbox` argument.

A process's **authority** is who the process acts as and the grants it holds, and a grant gives permissions. The
process manager checks each call before the handler runs:

- If the operation requires no permissions, the call is never checked. Permissions are opt-in.
- If it requires permissions, the call runs only when the invoking process's authority admits it. Otherwise it fails
  with `OperationDeniedError`.
- If no process invokes the operation, or the process holds no authority, a call that requires permissions is
  refused.

A child process is held to its own authority and to every ancestor's. A detached child is still held to the process
that spawned it. So a child can narrow what it inherits, and it can never widen it.

**Consent.** A required permission can be consentable. When an authority refuses a consentable call, the host can ask a person
to approve it. In a chat, it asks the person in the conversation.

The person can let this one call through, grant the
permission for this call and later ones, or decline. An operation can name an input field for the prompt to show, such
as the body of an email it would send.

An authority is data, persisted with its process. A process that resumes after a restart keeps its limits.

### Local and remote

The same operation can run in the app, in a browser worker or on EDGE. The app spawns a process on EDGE by naming the
operation's key, or its deployment id when it was deployed.

The process list merges the local tree with the one EDGE reports. Each control, such as cancel, goes to the runtime
that holds the process.

### Deployed operations

You can keep operation code as an ECHO object in the space and deploy it to EDGE. EDGE builds it and gives it a
deployment id. The deployed operation runs with the space's secrets. EDGE can hold a secret on the space's behalf, so
the secret is not replicated to every device.

### Pipelines

A **pipeline** is a chain of stages over an Effect stream, with back pressure. An operation that works through a long
source, such as a mailbox or a chat history, can stream it with `@dxos/pipeline`.

A pipeline saves a cursor to the process's storage as it goes, so a process that is stopped and run again resumes
where it left off. It runs inside one process and is not a separate kind of compute.

## Behavior

- A process that hibernates can be written to storage and dropped from memory. When its alarm fires or its child
  exits, the runtime loads it again and it continues. On EDGE, this lets a
  [Durable Object](/docs/edge/concepts/architecture/) stop running between an agent's turns.
- A finished process clears its storage.

## Limits

- An operation's input reaches a remote process as serialized data, so it must not hold live objects or functions.
- Use process storage for a process's own state, such as a cursor. Put data that people or other processes need in
  ECHO objects.
- Permissions are experimental. A grant cannot yet be added to a process on a remote runtime.
