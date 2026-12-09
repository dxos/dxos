---
title: Compute and Effect
description: How each part of compute maps to the Effect primitive it is built on, and what it adds.
---

Compute is built on [Effect](https://effect.website/), and each of its main parts has an Effect counterpart. This guide pairs them. For each
pair, it says what the two share, what compute adds, and what the additions make possible. The last section names the
design principles behind the additions.

If you write Effect, you already know most of the model. In a standard Effect program, an Effect describes work, a fiber runs it, a layer builds the
services it requires, and a runtime runs the program. Compute keeps that shape and adds one demand: an operation, its
process and its services can each be on a different host.

| Compute   | Effect           | What compute adds                                              |
| --------- | ---------------- | -------------------------------------------------------------- |
| Operation | `Effect`         | A key, and schemas for the input and the output                |
| Process   | Fiber            | A record that outlives each fiber                              |
| Contract  | Context tag      | A version, and a schema for every member                       |
| Provider  | Layer            | One service, declared requirements and a lifecycle             |
| Host      | Platform runtime | A service broker that binds each requirement, here or remotely |

## Operation and Effect

An `Effect<A, E, R>` describes work that succeeds with `A`, fails with `E` and requires `R`. An
[operation](/docs/edge/concepts/operations/) is the same description with a name. Its most common handler, a function,
maps the input to an Effect.

The definition adds four constraints around the handler:

- **A key.** A caller names the operation by its DXN key and never holds the handler. The caller and the handler need
  not share code or a host.
- **Schemas.** The input and the output are Effect schemas, so a call can cross to a browser worker or to EDGE, and
  the far side decodes the same values.
- **Declared requirements.** The definition lists its `services`, and the handler's `R` can name only those, plus
  `Operation.Service` for invoking other operations. In a standard Effect program, `R` is whatever the code uses.
- **Annotations.** Annotations describe the operation, such as whether it changes data and what permissions it
  requires. A process's authority must admit those permissions before the handler runs.

With these, one definition serves a button, an agent and a trigger, and the call runs on whichever host has a handler.

**Errors.** In the model, a definition has an error schema beside its output schema, as an Effect has `E` beside `A`.
A handler can already fail with tagged errors, but the definition does not name them yet. So the caller's type names
only `NoHandlerError`, the error a call fails with when no handler serves its key.

## Process and fiber

A fiber runs an Effect, with an id and a parent, and you can interrupt it. A
[process](/docs/edge/concepts/processes/) is one run of an operation, with a pid, a parent and a state, and you can
terminate it.

The two differ in how long they live. A fiber is in memory, and it ends with its runtime. A process is a record that
outlives its fibers:

- Each turn of a process, such as its start, an input or an alarm, runs in a fiber of its own.
- Between turns, a process can hibernate. Its record is written to storage, and the runtime can drop it from memory.
- When the runtime starts again, it reads the record and resumes the process.
- A process writes a [trace](/docs/edge/concepts/traces/) to the space, where members and agents read it. A standard
  Effect program's tracer sends its spans to an exporter instead.

Cancellation differs too. A standard Effect program interrupts a fiber, and a process gets an `AbortSignal` from `Cancellation.signal`,
which its runtime fires.

In the app, the runtime then interrupts the handler. On EDGE, it does not.

## Contract and context tag

A context tag, `Context.Service` in Effect 4, names a service: code asks for the tag, and the context supplies a
value. A **contract** is a context tag keyed by the contract's key, with a schema for each member. `Service.make`
builds one from a key, a version and a shape of methods, properties and events.

The contract adds three constraints to the tag:

- **A schema for every member.** Each schema encodes with no services, so a call can cross a wire. A tag's value can
  be any TypeScript type.
- **A version.** A provider satisfies a consumer when the major versions match and the provider's minor version is
  the same or higher.
- **One error type.** A method fails with `NotAvailableError` when nothing provides it, or `CallError` when the call
  fails. A provider's own error classes do not survive the wire, so the type does not carry them.

A property is a current value and a stream of its changes, as a `SubscriptionRef` is, and an event is a stream. A
consumer holds the same client whether its provider is in the consumer's host or in another one.

## Provider and layer

A layer builds services from other services. A **provider** wraps one layer: `Service.provide` takes the tag it
builds, a lifecycle, the tags it requires, and a `make` function that returns the layer.

The provider constrains the layer in four ways:

- **One tag.** A provider builds one service. A layer can build any number.
- **Declared requirements.** The layer can require only the tags in `requires`, so a host knows what to bind before it
  builds anything.
- **No build errors.** The layer's error type is `never`, so a provider handles its own failures.
- **A lifecycle.** A host builds the provider once for the application, per space, per process or per call, and
  disposes of it when that lifecycle ends. You don't manage its scope.

In a standard Effect program, you compose layers yourself with `Layer.provide` and `Layer.merge`. With compute, a plugin contributes
providers and never wires them, and the host composes them.

A host builds a provider the first time its tag is asked for. A provider marked eager is built when its lifecycle
starts.

## Host and platform runtime

A platform runtime runs an Effect program on one platform. On Node, `@effect/platform-node` supplies services such as
the file system, and `NodeRuntime.runMain` runs the program. You provide the program's own layers.

A [host](/docs/edge/concepts/compute/#where-compute-runs), such as the app, a browser worker or EDGE, runs processes and builds the services they require.

The host adds a **service broker**. When a process or a provider requires a service, the broker binds it from the
first place that has it:

1. A provider in the same host.
2. A service the host supplies itself, such as the database.
3. A contract that another host serves over RPC.

A requirement that none of these binds is missing, and a provider that requires it is not built.

In a standard Effect program, the context is fixed when you provide its layers. A broker binds each requirement by key when it is
asked. So a process on one host gets the database from its own host and a service from EDGE through the same
requirement list. See [Compute](/docs/edge/concepts/compute/#one-definition-on-every-host) for how this makes one
definition run on every host.

## Design principles

Five principles shape what compute adds to each pair, and each one gives up something a standard Effect program allows. In return, a call
can move between hosts, a process can wait across restarts, and every member of a space can see what ran.

### Values that cross hosts have schemas

Every value that can leave its host has a schema: an operation's input and output, and each method, property and
event of a contract. In a standard Effect program, however, a value can be any TypeScript value.

An error crosses as a message, which is why a contract's methods fail only with `CallError` or `NotAvailableError`.
With a schema on each value, the app, a browser worker and EDGE decode a call the same way.

### Callers hold keys, not code

A caller names an operation by its DXN key, and a consumer names a service by its contract's key and version. In
a standard Effect program, you hold the Effect you run, and the context hands you the service itself.

The caller never holds the handler, and the consumer never learns where its provider is. A caller and a handler can
live in different packages and on different hosts, and the registry, agents and triggers find an operation by its key
alone.

### Requirements are declared up front

An operation's definition lists its `services`, and a provider lists what it `requires`. Neither can use a service
outside its list, where a standard Effect program infers `R` from the code.

Because the list comes first, a host binds each requirement before the handler starts, or finds that it is missing.

### The host wires services together

A plugin contributes operations, handlers and providers, and never wires them to each other. The host builds each
provider for its lifecycle and binds each requirement through its service broker. A standard Effect program composes its
own layers.

Plugins need no knowledge of each other as a result, and each host decides where a service comes from.

### A process is a record

A process is written to storage between turns, and its trace is kept in the space. In a standard Effect program, however, a
fiber ends with its runtime, and its spans go to an exporter.

That record lets a process hibernate and resume after a restart, and lets every member and agent in the space see
what it did.

## Limits

- A definition has no error schema yet, so a caller's type does not show the errors a handler fails with.
- A contract's method types do not carry a provider's own errors.
- A fiber's local state, such as a `FiberRef`, is not part of a process's record, so it does not survive hibernation.
- Some parts have no close Effect counterpart, so this guide leaves them out. See
  [Operations](/docs/edge/concepts/operations/) for handler sets and the invoker,
  [Triggers](/docs/edge/concepts/triggers/) for triggers, and [Processes](/docs/edge/concepts/processes/#authority) for authority.

## Related

- [Services](/docs/edge/concepts/services/): contracts, providers and the service broker.
- PLEX's [Effect](/docs/plex/guides/effect/): Effect services and layers in a plugin.
