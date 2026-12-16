//
// Copyright 2026 DXOS.org
//

import * as Rpc from 'effect/rpc/Rpc';
import * as RpcGroup from 'effect/rpc/RpcGroup';
import * as Schema from 'effect/Schema';

import * as Documentation from '@dxos/assistant-toolkit/Documentation';
import { ClientServicesRpcs } from '@dxos/client-protocol';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import { type JsonSchema, QueryAST } from '@dxos/echo';

import { Attachment } from './attachments.ts';

/** Document id to Automerge heads. */
const DocumentHeads = Schema.Record(Schema.String, Schema.mutable(Schema.Array(Schema.String)));

/** A database's `WorkingSetReport`, checked because a worker in an isolate is untrusted code. */
const WorkingSetReport = Schema.Struct({
  rows: Schema.mutable(
    Schema.Array(
      Schema.Struct({
        documentId: Schema.String,
        heads: Schema.mutable(Schema.Array(Schema.String)),
        bytes: Schema.Uint8Array,
        objectId: Schema.optionalKey(Schema.String),
        objectJson: Schema.optionalKey(Schema.String),
        createdAt: Schema.optionalKey(Schema.Number),
        updatedAt: Schema.optionalKey(Schema.Number),
        directoryJson: Schema.optionalKey(Schema.String),
      }),
    ),
  ),
  base: DocumentHeads,
});

/**
 * What the worker needs from the host beyond ECHO itself.
 *
 * The database reaches the worker over {@link ClientServicesRpcs}, unchanged — an out-of-process
 * sandbox is just another client, so there is nothing to invent there. These calls are what
 * that boundary has no service for: the turn's output buffer, the skills' operations (whose
 * handlers live here with the conversation), and the evaluation's own result.
 */
export const SandboxHostRpcs = RpcGroup.make(
  // Printed forms, not values: the code's values include live objects, which cannot cross the port.
  Rpc.make('Sandbox.print', {
    payload: Schema.Struct({ values: Schema.Array(Schema.String) }),
    success: Schema.Void,
  }),
  // A file or image the code printed, shown to the model after the call's text; checked, as the worker is untrusted.
  Rpc.make('Sandbox.attach', {
    payload: Schema.Struct({ attachment: Attachment }),
    success: Schema.Void,
  }),
  Rpc.make('Sandbox.invokeOperation', {
    payload: Schema.Struct({ key: Schema.String, input: Schema.Any }),
    // The operation's own failure is data, not an RPC failure: the model's next move is to read it
    // and write different code, exactly as it would for a throw.
    success: Schema.Union([
      Schema.Struct({ _tag: Schema.Literal('Ok'), value: Schema.Any }),
      Schema.Struct({ _tag: Schema.Literal('Error'), message: Schema.String }),
    ]),
  }),
  // `Operation.invoke` from the worker; values are `Wire`-encoded, and heads let the reader catch up first.
  Rpc.make('Sandbox.invokeDefinition', {
    payload: Schema.Struct({ key: Schema.String, input: Schema.Any, heads: DocumentHeads }),
    success: Schema.Union([
      Schema.Struct({ _tag: Schema.Literal('Ok'), value: Schema.Any, heads: DocumentHeads }),
      Schema.Struct({ _tag: Schema.Literal('Error'), message: Schema.String }),
    ]),
  }),
  Rpc.make('Sandbox.complete', {
    payload: Schema.Struct({
      /** The result's printed form, since the host only prints it. */
      value: Schema.UndefinedOr(Schema.String),
      failure: Schema.NullOr(Schema.String),
      heads: DocumentHeads,
    }),
    success: Schema.Void,
  }),
  // The host's working set for the space, so the worker reads writes the index does not hold yet.
  Rpc.make('Sandbox.workingSetGet', {
    success: Schema.Any,
  }),
  Rpc.make('Sandbox.workingSetPut', {
    payload: Schema.Struct({ report: WorkingSetReport }),
    success: Schema.Void,
  }),
  // An operation of a skill the code enabled after the evaluation began; null when no bound skill provides it.
  Rpc.make('Sandbox.lookupOperation', {
    payload: Schema.Struct({ key: Schema.String }),
    success: Schema.NullOr(
      Schema.Struct({ key: Schema.String, name: Schema.String, description: Schema.optional(Schema.String) }),
    ),
  }),
  // A type the worker's registry does not hold (on EDGE, a published type); null when the host has none.
  Rpc.make('Sandbox.resolveType', {
    payload: Schema.Struct({ uri: Schema.String }),
    success: Schema.NullOr(Schema.Any),
  }),
  // What the host's registry publishes, which the worker's own `search` and `read` run against: asked for once an
  // evaluation, when the code first uses either. The failure is data, so the code is told why rather than "no results".
  Rpc.make('Registry.list', {
    success: Schema.Union([
      Schema.Struct({
        _tag: Schema.Literal('Ok'),
        listing: Schema.Struct({
          /** Skills, the documents they link and operation records, in `Obj.toJSON` form. */
          entities: Schema.Array(Schema.Any),
          types: Schema.Array(
            Schema.Struct({
              typename: Schema.String,
              dxn: Schema.String,
              kind: Schema.Literals(['object', 'relation']),
              fields: Schema.Array(
                Schema.Struct({ name: Schema.String, type: Schema.String, optional: Schema.Boolean }),
              ),
            }),
          ),
          plugins: Schema.Struct({
            listed: Schema.Array(Documentation.DisabledPlugin),
            failure: Schema.optionalKey(Schema.String),
          }),
        }),
      }),
      Schema.Struct({ _tag: Schema.Literal('Error'), message: Schema.String }),
    ]),
  }),
  // Keys of the skills the conversation has enabled now: the code may have enabled one since the evaluation began.
  Rpc.make('Sandbox.enabledSkills', {
    success: Schema.Array(Schema.String),
  }),
  // What the process's service broker lists, so the code finds a service by key; empty where the host has no broker.
  Rpc.make('Sandbox.services', {
    success: Schema.Array(ServiceBroker.ServiceInfo),
  }),
  // What the process's broker finds, in its own hosts and every registry; the filter travels as its AST.
  Rpc.make('Sandbox.search', {
    payload: Schema.Struct({
      text: Schema.optional(Schema.String),
      key: Schema.optional(Schema.String),
      limit: Schema.optional(Schema.Number),
      filter: Schema.optional(QueryAST.Filter),
    }),
    success: ServiceBroker.SearchResult,
  }),
  // A method of a found service, called by name with JSON through the process's broker; the service's failure is data.
  Rpc.make('Sandbox.serviceCall', {
    payload: Schema.Struct({ key: Schema.String, method: Schema.String, payload: Schema.Json }),
    success: Schema.Union([
      Schema.Struct({ _tag: Schema.Literal('Ok'), value: Schema.Json }),
      Schema.Struct({ _tag: Schema.Literal('Error'), message: Schema.String }),
    ]),
  }),
);

/** A registered type as schema rather than as the class a worker cannot receive. */
export type SandboxType = SandboxInit['types'][number];

/**
 * The whole contract the worker speaks: the client services it would speak anywhere, plus the few
 * calls above. One group, one port, one client — the worker is a client of both halves, because
 * every call runs host-ward.
 */
export class SandboxRpcs extends RpcGroup.make().merge(ClientServicesRpcs, SandboxHostRpcs) {}

/** What the host hands a freshly spawned worker, before any call is made. */
export type SandboxInit = {
  /** The body of an async function, as the dialect wrapped it. */
  readonly code: string;
  /** Selects the dialect the worker rebuilds its bindings from. */
  readonly dialect: string;
  /** The names the dialect binds, for workerd, which has no `eval` and compiles the code before the bindings exist. */
  readonly names: readonly string[];
  /**
   * How each side's writes reach the other: the writer reports heads and the reader waits for them, or (for services
   * that can do neither, as EDGE's) the writer flushes and the host refreshes.
   */
  readonly handover: 'heads' | 'flush';
  /** Whether the host keeps a working set for the space, which the worker's database then opens over. */
  readonly workingSet: boolean;
  /** Whether the host serves the feed service, which the worker's client then connects to so feed writes are stored. */
  readonly feeds: boolean;
  /** Which database to open, named the way the host's own client names it. */
  readonly space: { readonly spaceId: string; readonly spaceKey: string; readonly rootUrl: string };
  /** Every registered type, as schema rather than as the class the worker cannot receive. */
  readonly types: readonly {
    readonly typename: string;
    readonly version: string;
    readonly jsonSchema: JsonSchema.JsonSchema;
    /** The type's `Skill.SkillsAnnotation`, which the JSON-schema round trip drops. */
    readonly skills?: readonly string[];
  }[];
  /** Keys of the skills the conversation has bound; see `BindingsContext.skills`. */
  readonly skills?: readonly string[];
  /** The operations the conversation's skills bind, as the model is told about them. */
  readonly operations: readonly {
    readonly key: string;
    readonly name: string;
    readonly description?: string;
    /** As the dialect renders it into the prompt: JSON schema, already plain data. */
    readonly parameters: unknown;
    /** Whether an operation backs it; an MCP server's tool has none, so the dialect binds it by name. */
    readonly backed: boolean;
  }[];
};
