//
// Copyright 2026 DXOS.org
//
// @import-as-namespace
//

import * as Rpc from 'effect/rpc/Rpc';
import * as RpcGroup from 'effect/rpc/RpcGroup';
import * as Schema from 'effect/Schema';

import * as Events from './Events.ts';
import * as IndexState from './IndexState.ts';

/**
 * The contract between the browser and the server. Deliberately thin: `Watch` streams the project's
 * log and `Dispatch` appends to it, so almost everything the UI does is an event in flight rather
 * than a method. The remaining calls are the ones that are genuinely questions or requests — what
 * projects exist, make or delete one, what model am I talking to, and what is the indexer doing.
 */

export class ProjectRecord extends Schema.Class<ProjectRecord>('code-index/Project')({
  id: Schema.String,
  title: Schema.String,
  created: Schema.Number,
}) {}

/** A model a turn may pick, by the short name it is sent as and the label it is shown with. */
export const Choice = Schema.Struct({ name: Schema.String, label: Schema.String });
export type Choice = Schema.Schema.Type<typeof Choice>;

export class ServerInfo extends Schema.Class<ServerInfo>('code-index/ServerInfo')({
  root: Schema.String,
  provider: Schema.String,
  model: Schema.String,
  /** The models a turn may pick instead of `model`, by short name and label; none for a local model. */
  choices: Schema.optional(Schema.Array(Choice)),
  /** Quads in the index; a zero here is why an agent has nothing to say. */
  quads: Schema.Number,
  files: Schema.Number,
  /** Symbol declarations, as of the last pass; absent until the first count finishes. */
  declarations: Schema.optional(Schema.Number),
}) {}

/**
 * One index resource, as a diagram box that names it in `ref` shows it: what it states and how much
 * points at it. `iri` is absent when the target matched nothing or several things equally.
 */
export class Entity extends Schema.Class<Entity>('code-index/Entity')({
  iri: Schema.optional(Schema.String),
  outgoing: Schema.Array(
    Schema.Struct({ predicate: Schema.String, object: Schema.String, objectKind: Schema.Literals(['iri', 'literal']) }),
  ),
  incomingCounts: Schema.Array(Schema.Struct({ predicate: Schema.String, count: Schema.Number })),
  /** Equally good matches, when the target was a name several resources carry. */
  candidates: Schema.Array(Schema.String),
  hint: Schema.optional(Schema.String),
}) {}

/** `dir` is a directory on the way to a package; `folder` and `file` are a package's own `src` tree. */
export const TreeNodeKind = Schema.Literals([
  'repo',
  'dir',
  'package',
  'entry',
  'folder',
  'file',
  'namespace',
  'symbol',
  'member',
]);
export type TreeNodeKind = typeof TreeNodeKind.Type;

/**
 * What a change does to a declaration: `api` changes what a caller of an exported declaration sees (its
 * signature, or the declaration appearing or going), `impl` only what it does, `docs` only its comments.
 */
export const ChangeKind = Schema.Literals(['api', 'impl', 'docs']);
export type ChangeKind = typeof ChangeKind.Type;

/** Whether a changed entity exists on both sides of a comparison, or on one only. */
export const ChangeStatus = Schema.Literals(['added', 'removed', 'modified']);
export type ChangeStatus = typeof ChangeStatus.Type;

export class TreeNode extends Schema.Class<TreeNode>('code-index/TreeNode')({
  id: Schema.String,
  label: Schema.String,
  kind: TreeNodeKind,
  /** Whether the node can have children; a leaf is never asked for them. */
  branch: Schema.Boolean,
  /** The declaration kind of a symbol (`function`, `interface`, …), or a package's directory name. */
  detail: Schema.optional(Schema.String),
  /** In a comparison, the most a caller sees of the node's change; absent outside one and for a non-code file. */
  change: Schema.optional(ChangeKind),
  /** In a comparison, whether the node was added, removed or changed. */
  status: Schema.optional(ChangeStatus),
  /** `false` for a declaration its module keeps to itself; absent for an export and where it does not apply. */
  exported: Schema.optional(Schema.Boolean),
  /** What the reasoner says it is in this codebase (`schema`, `echo-type`, `operation`, `plugin`), where it says. */
  role: Schema.optional(Schema.String),
  /** `true` for a `dir` that leads to no package, only documents; absent elsewhere. */
  docsOnly: Schema.optional(Schema.Boolean),
}) {}

/**
 * Two versions of the repository to compare: the working tree against a base branch, two refs, or a
 * GitHub pull request. Changes are measured from the merge-base, as a pull request shows them.
 */
export const Comparison = Schema.Union([
  Schema.TaggedStruct('Worktree', { base: Schema.optional(Schema.String) }),
  Schema.TaggedStruct('Refs', { base: Schema.String, head: Schema.String }),
  Schema.TaggedStruct('Pull', { number: Schema.Number }),
]);
export type Comparison = typeof Comparison.Type;

/** What the comparison picker offers: branches by recent commit, and open pull requests. */
export class Refs extends Schema.Class<Refs>('code-index/Refs')({
  /** The branch checked out, if any. */
  current: Schema.optional(Schema.String),
  /** The default base, as `origin/main` names it. */
  base: Schema.String,
  branches: Schema.Array(Schema.String),
  pulls: Schema.Array(
    Schema.Struct({ number: Schema.Number, title: Schema.String, head: Schema.String, base: Schema.String }),
  ),
}) {}

export class TreeChildren extends Schema.Class<TreeChildren>('code-index/TreeChildren')({
  id: Schema.String,
  children: Schema.Array(TreeNode),
}) {}

/** The code behind a repository tree node, as its card in the stack shows it. */
export class TreeSource extends Schema.Class<TreeSource>('code-index/TreeSource')({
  id: Schema.String,
  title: Schema.String,
  /** What the node is: a symbol's declaration kind, or `module`, `package`. */
  subtitle: Schema.String,
  /** The package the code belongs to, by its `package.json` name; absent for a file outside any. */
  packageName: Schema.optional(Schema.String),
  /** Repository-relative path of the file the code comes from. */
  path: Schema.optional(Schema.String),
  /** 1-based line of the excerpt's first line. */
  line: Schema.Number,
  /** The declaration with its implementation, as the file has it from `line`. */
  code: Schema.String,
  /** The declaration without implementation (its doc comment and signature, bodies elided); absent for a module. */
  signature: Schema.optional(Schema.String),
  /** Lines cut from the end, so the card can say the excerpt is partial. */
  truncated: Schema.Boolean,
  /** In a comparison, the code as it was at the base; absent outside one and for an added item. */
  before: Schema.optional(Schema.String),
  /** In a comparison, the signature as it was at the base. */
  beforeSignature: Schema.optional(Schema.String),
  change: Schema.optional(ChangeKind),
  status: Schema.optional(ChangeStatus),
}) {}

/** How one declaration uses another: in its signature (`api`), or only in its implementation (`impl`). */
export const RelationKind = Schema.Literals(['api', 'impl']);
export type RelationKind = typeof RelationKind.Type;

/** The id prefix of a relation to a package export outside the index, by its module IRI: listed, with no code to open. */
export const EXTERNAL = 'ext:';

/** A declaration on the other end of a dependency, as a node `TreeSource` and `TreeLocate` accept. */
export class Relation extends Schema.Class<Relation>('code-index/Relation')({
  node: TreeNode,
  /** `api` when any use is in a signature. */
  via: RelationKind,
  /** Repository-relative path of the file that declares it. */
  path: Schema.String,
}) {}

/** What a declaration uses and what uses it, for the lists under its card. */
export class TreeRelations extends Schema.Class<TreeRelations>('code-index/TreeRelations')({
  dependencies: Schema.Array(Relation),
  dependants: Schema.Array(Relation),
  /** Either list was cut at its limit. */
  truncated: Schema.Boolean,
}) {}

/** A Cmd+P result: the node it names, addressed as the tree addresses it so `TreeLocate` can place it. */
export class SearchHit extends Schema.Class<SearchHit>('code-index/SearchHit')({
  node: TreeNode,
  /** Where it lives, for the result row: a symbol's canonical name and package, or a path. */
  description: Schema.String,
}) {}

/** One message of a comment thread. */
export const ThreadMessage = Schema.Struct({ created: Schema.Number, author: Schema.String, text: Schema.String });

/** A comment thread on a line of code, placed on the line it is on now (`Threads.locate`). */
export class CodeThread extends Schema.Class<CodeThread>('code-index/CodeThread')({
  /** `T-<number>`. */
  id: Schema.String,
  status: Schema.Literals(['open', 'resolved']),
  path: Schema.String,
  /** The file's line (from 1) the thread is on now. */
  line: Schema.Number,
  messages: Schema.Array(ThreadMessage),
}) {}

/** An issue as filed: its id (`C-12`) and when. */
export class IssueRecord extends Schema.Class<IssueRecord>('code-index/Issue')({
  id: Schema.String,
  created: Schema.Number,
}) {}

/** Id of the tree's root, whose children are the repositories. */
export const TREE_ROOT = 'root';

export class RequestFailed extends Schema.TaggedError<RequestFailed>('code-index/RequestFailed')('RequestFailed', {
  message: Schema.String,
}) {}

export class Rpcs extends RpcGroup.make(
  Rpc.make('Info', { success: ServerInfo, error: RequestFailed }),

  Rpc.make('ListProjects', { success: Schema.Array(ProjectRecord), error: RequestFailed }),

  Rpc.make('CreateProject', {
    payload: { title: Schema.optional(Schema.String) },
    success: ProjectRecord,
    error: RequestFailed,
  }),

  /** Deletes a project and its log, stopping any turn it is running; false when there was none. */
  Rpc.make('DeleteProject', {
    payload: { projectId: Schema.String },
    success: Schema.Boolean,
    error: RequestFailed,
  }),

  /** Resolves an IRI or a name (a path, a package, a symbol) to the index resource it names. */
  Rpc.make('Describe', {
    payload: { target: Schema.String },
    success: Entity,
    error: RequestFailed,
  }),

  /** The children of each named tree node; the tree tab asks for a level ahead of what is open. */
  Rpc.make('TreeChildren', {
    /** With `compare`, the tree of what changed between its two versions instead of the indexed tree. */
    payload: { ids: Schema.Array(Schema.String), compare: Schema.optional(Comparison) },
    success: Schema.Array(TreeChildren),
    error: RequestFailed,
  }),

  /** Where a node sits in the tree: ids from below the root down to it, or to its nearest shown ancestor. */
  Rpc.make('TreeLocate', {
    payload: { id: Schema.String },
    success: Schema.optional(Schema.Array(Schema.String)),
    error: RequestFailed,
  }),

  /** Packages, files and exported declarations whose name contains the query, best match first. */
  Rpc.make('Search', {
    payload: { query: Schema.String },
    success: Schema.Array(SearchHit),
    error: RequestFailed,
  }),

  /** The code behind a tree node, for its card; absent for a node with none (a directory). */
  Rpc.make('TreeSource', {
    payload: { id: Schema.String, compare: Schema.optional(Comparison) },
    success: Schema.optional(TreeSource),
    error: RequestFailed,
  }),

  /** What the declaration behind a tree node uses and what uses it; absent for a node that is no declaration. */
  Rpc.make('TreeRelations', {
    payload: { id: Schema.String },
    success: Schema.optional(TreeRelations),
    error: RequestFailed,
  }),

  /**
   * Go to definition: the declaration `name` (an identifier, or a dotted path such as `Effect.gen`) denotes
   * in the code of the card `from`, as a node `TreeSource` and `TreeLocate` accept; absent when none is found.
   */
  Rpc.make('ResolveReference', {
    payload: { from: Schema.String, name: Schema.String },
    success: Schema.optional(TreeNode),
    error: RequestFailed,
  }),

  /** Where a story (or a story file's first story) is published, as a URL; absent when it is not, or unknown. */
  Rpc.make('StoryUrl', {
    payload: { id: Schema.String },
    success: Schema.optional(Schema.String),
    error: RequestFailed,
  }),

  /**
   * Files an issue from the command menu. `state` and `metadata` are JSON the UI composed; the server
   * adds where it runs. `screenshot` is a `data:` URL.
   */
  Rpc.make('SubmitIssue', {
    payload: {
      text: Schema.String,
      state: Schema.String,
      metadata: Schema.String,
      screenshot: Schema.optional(Schema.String),
    },
    success: IssueRecord,
    error: RequestFailed,
  }),

  /** Comment threads on the code: those on one file, or every one; resolved ones too. */
  Rpc.make('ListThreads', {
    payload: { path: Schema.optional(Schema.String) },
    success: Schema.Array(CodeThread),
    error: RequestFailed,
  }),

  /**
   * Starts a thread on a line: `path` and `line` name it, or else the tree node `id` does (a declaration's
   * first line). Anchored to the smallest declaration around the line, so it follows that declaration.
   */
  Rpc.make('StartThread', {
    payload: {
      id: Schema.optional(Schema.String),
      path: Schema.optional(Schema.String),
      line: Schema.optional(Schema.Number),
      text: Schema.String,
    },
    success: CodeThread,
    error: RequestFailed,
  }),

  Rpc.make('ReplyThread', {
    payload: { id: Schema.String, text: Schema.String },
    success: Schema.optional(CodeThread),
    error: RequestFailed,
  }),

  Rpc.make('SetThreadStatus', {
    payload: { id: Schema.String, status: Schema.Literals(['open', 'resolved']) },
    success: Schema.optional(CodeThread),
    error: RequestFailed,
  }),

  /** Branches and open pull requests the tree can compare. */
  Rpc.make('ListRefs', { success: Refs, error: RequestFailed }),

  /** The indexer's status now, then every change — the footer's live line. */
  Rpc.make('WatchIndex', {
    success: IndexState.Status,
    error: RequestFailed,
    stream: true,
  }),

  /**
   * Everything the UI does to a project. A prompt is an event the server answers by running a
   * turn; a `CanvasCleared` or a `TitleSet` is an event and nothing more. The client does not need
   * to know which is which, and the server decides by tag.
   */
  Rpc.make('Dispatch', {
    payload: { projectId: Schema.String, event: Events.Event },
    success: Schema.Void,
    error: RequestFailed,
  }),

  /** The log from `after`, then everything appended after it — replay and live tail in one stream. */
  Rpc.make('Watch', {
    payload: { projectId: Schema.String, after: Schema.optional(Schema.Number) },
    success: Events.Entry,
    error: RequestFailed,
    stream: true,
  }),
) {}

/** Where the RPC endpoint is mounted; the client prepends it and the dev server routes on it. */
export const PATH = '/rpc';
