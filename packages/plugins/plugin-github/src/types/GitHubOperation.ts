//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

import { AiService } from '@dxos/ai';
import * as Capability from '@dxos/app-framework/Capability';
import * as Credential from '@dxos/compute/Credential';
import * as Operation from '@dxos/compute/Operation';
import * as Trace from '@dxos/compute/Trace';
import { Database, DXN, Obj, Ref } from '@dxos/echo';
// Referenced in the emitted .d.ts of the operations (via `ConnectorSpec`'s schemas); importing it
// lets TypeScript name it (TS2883).
// eslint-disable-next-line unused-imports/no-unused-imports
import { Connection } from '@dxos/link';
import * as ConnectorSpec from '@dxos/plugin-connector/ConnectorSpec';
import * as PageAction from '@dxos/plugin-crx/PageAction';
import { PullRequest, Repo } from '@dxos/types';

import * as Walkthrough from './Walkthrough.ts';

/**
 * Discovery only — list GitHub repositories the connection's token can see.
 * Returns one descriptor per repo across all the user's orgs (and personal
 * account). Read-only: NEVER materializes local objects — materialization is
 * handled by the connector's `materializeTarget` when a `Cursor` is created.
 *
 * Orgs and their members are NOT presented as sync targets — they are
 * auto-synced as part of the sync of any repo they own.
 */
export const GetGitHubRepositories = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.github.getRepositories'),
    name: 'Get GitHub Repositories',
    description: 'List GitHub repositories reachable from a connection without materializing local objects.',
    icon: 'ph--github-logo--regular',
  },
  input: ConnectorSpec.GetSyncTargetsInput,
  output: ConnectorSpec.GetSyncTargetsOutput,
  services: [Credential.CredentialsService],
});

/**
 * Find or create the `Repo` a cursor binds as its `spec.target`, and the `TaskSet` that mirrors the
 * repository's issues. Both carry the repo's GitHub foreign id (`remoteTarget.id`), so it is
 * idempotent across re-selection.
 */
export const MaterializeGitHubTarget = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.github.materializeTarget'),
    name: 'Materialize GitHub Target',
    description: 'Find or create the Repo bound to a selected GitHub repository, and the TaskSet mirroring its issues.',
    icon: 'ph--github-logo--regular',
  },
  input: ConnectorSpec.MaterializeTargetInput,
  output: ConnectorSpec.MaterializeTargetOutput,
});

/**
 * Per-target options. `maxDaysBack` caps how far back issues/PRs are pulled
 * (mirrors the Gmail mailbox `daysBack`). Default — when unset — is "sync
 * everything ever opened or edited."
 */
export const SyncOptions = Schema.Struct({
  maxDaysBack: Schema.Number.annotate({
    title: 'Sync history (days)',
    description: 'Pull issues and PRs updated within this many days. Leave empty to sync everything.',
  }).pipe(Schema.optional),
});

export interface SyncOptions extends Schema.Schema.Type<typeof SyncOptions> {}

/** What one run of {@link SyncGitHubRepositories} did, across the connection's bindings. */
export const SyncResult = Schema.Struct({
  bindings: Schema.Number,
  /** Bindings whose delta answered 304. */
  notModified: Schema.Number,
  /** GitHub requests made, across bindings. */
  requests: Schema.Number,
  pulled: Schema.Struct({ issues: Schema.Number, pullRequests: Schema.Number }),
  pushed: Schema.Struct({ issues: Schema.Number, repos: Schema.Number }),
  /** File bindings (spec/FILE-SYNC.mdl): files pulled into objects, objects pushed as files, files skipped. */
  files: Schema.Struct({ pulled: Schema.Number, pushed: Schema.Number, skipped: Schema.Number }).pipe(Schema.optional),
});

export interface SyncResult extends Schema.Schema.Type<typeof SyncResult> {}

/**
 * Poll every repository bound to a connection (one cursor per repo), as spec/SYNC.mdl describes:
 * one conditional delta of issues and pull requests updated since the binding's watermark, one
 * GraphQL batch for the pull requests among them (and open ones whose checks are pending), the
 * three-way merge and push for issues, and the cursor advance. A quiet repository costs one request.
 */
export const SyncGitHubRepositories = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.github.syncRepositories'),
    name: 'Sync GitHub Repositories',
    description: 'Poll every bound GitHub repository for changed issues and pull requests.',
    icon: 'ph--arrows-clockwise--regular',
  },
  input: ConnectorSpec.SyncInput,
  output: SyncResult,
  // Capabilities carry the contributed file mappings a file binding runs.
  services: [Trace.TraceService, Credential.CredentialsService, Capability.Service],
}).pipe(Operation.visible);

/**
 * Turn on two-way file sync (spec/FILE-SYNC.mdl) for a repository the connection already syncs: adds
 * a file binding next to its item binding. Files a contributed mapping claims (Deus specs, say) become
 * objects, and Composer edits to them are committed to a write branch with one pull request.
 */
export const EnableGitHubFileSync = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.github.enableFileSync'),
    name: 'Enable GitHub File Sync',
    description:
      'Start syncing the files of a repository the space already syncs from GitHub (such as .mdl specs, which ' +
      'become Spec objects) with objects in the space, both ways. Composer edits go to a write branch with one pull request.',
    icon: 'ph--files--regular',
  },
  input: Schema.Struct({
    repository: Ref.Ref(Repo.Repo).annotate({
      description: 'The org.dxos.type.repo object to sync; it must already be bound by the GitHub connection.',
    }),
    branch: Schema.String.pipe(Schema.optional).annotate({
      description: "Branch read from; the repository's default branch when absent.",
    }),
    writeBranch: Schema.String.pipe(Schema.optional).annotate({
      description: 'Branch Composer edits are committed to; composer/<spaceId> when absent. Never the read branch.',
    }),
    mappings: Schema.Array(Schema.String).pipe(Schema.optional).annotate({
      description: 'File mapping ids to run, e.g. org.dxos.plugin.code.spec; every contributed mapping when absent.',
    }),
    paths: Schema.Array(Schema.String).pipe(Schema.optional).annotate({
      description: 'Repository-relative globs that narrow every mapping, e.g. packages/plugins/**.',
    }),
  }),
  output: Schema.Struct({
    /** The file binding's id. */
    binding: Schema.String,
    /** False where the repository already had a file binding, which is then returned unchanged. */
    created: Schema.Boolean,
  }),
  types: [Repo.Repo],
  services: [Database.Service],
}).pipe(Operation.visible, Operation.mutation('write'));

/**
 * Import a pull request named by a github.com URL or `owner/repo#123` into the space, so it can be
 * opened, reviewed and walked through without waiting for a sync of the whole repository. Its
 * repository comes in with it as a `Repo`, which a project or chat can then name to have it checked out.
 *
 * Idempotent by coordinates — a pull request or repository the space already holds is returned as it
 * stands rather than duplicated.
 */
export const ImportPullRequest = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.github.importPullRequest'),
    name: 'Import Pull Request',
    description: 'Add a pull request to the space, named by its URL or as owner/repo#number.',
    icon: 'ph--git-pull-request--regular',
  },
  services: [Database.Service, Credential.CredentialsService],
  input: Schema.Struct({
    /** A github.com pull request URL, or `owner/repo#123`. */
    reference: Schema.String,
  }),
  output: Schema.Struct({
    pullRequest: Ref.Ref(PullRequest.PullRequest),
    /** The repository the pull request belongs to; absent where GitHub did not describe it. */
    repo: Schema.optional(Ref.Ref(Repo.Repo)),
    /** False where the space already held the pull request, which is then returned unchanged. */
    imported: Schema.Boolean,
  }),
  types: [PullRequest.PullRequest, Repo.Repo],
}).pipe(Operation.visible, Operation.mutation('write'));

/**
 * Import the pull request the browser extension is looking at, named by the page's own URL.
 *
 * Separate from {@link ImportPullRequest} because the extension bridge invokes every page action
 * with the fixed `{ snapshot, target }` shape and reads an `{ id }` back. Nothing is extracted from
 * the page: the URL in the snapshot's source names the pull request, and GitHub is the authority on
 * everything else.
 */
export const ImportPullRequestFromSnapshot = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.github.importPullRequestFromSnapshot'),
    name: 'Open pull request in Composer',
    description: "Import the pull request a browser page shows, named by that page's URL.",
    icon: 'ph--git-pull-request--regular',
  },
  input: Schema.Struct({
    snapshot: PageAction.Snapshot,
    target: Database.Database.annotate({ description: 'The database to add the pull request to.' }),
  }),
  output: Schema.Struct({
    id: Schema.String,
  }),
  types: [PullRequest.PullRequest],
}).pipe(Operation.mutation('write'));

/**
 * Generate a walkthrough of a pull request: one markdown document narrating the change in reading
 * order, with its diff chunks spliced in from the patch itself.
 *
 * Idempotent by commit — a walkthrough already generated for the pull request's head is returned
 * unchanged unless `force` says otherwise, since the answer cannot have changed.
 */
export const GenerateWalkthrough = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.github.generateWalkthrough'),
    name: 'Generate Walkthrough',
    description: "Narrate a pull request as one markdown document, with the change's diffs embedded in it.",
    icon: 'ph--path--regular',
  },
  input: Schema.Struct({
    pullRequest: Ref.Ref(PullRequest.PullRequest),
    /** Regenerate even where a walkthrough for this head already exists. */
    force: Schema.Boolean.pipe(Schema.optional),
  }),
  output: Schema.Struct({
    walkthrough: Ref.Ref(Walkthrough.Walkthrough),
    /** Whether the model ran, as against an existing walkthrough being returned unchanged. */
    generated: Schema.Boolean,
    /** Hunks the prose accounts for, over the patch's total. */
    covered: Schema.Number,
    total: Schema.Number,
  }),
  types: [Walkthrough.Walkthrough, PullRequest.PullRequest],
  // `AiService` must be declared, not merely provided: the invoker builds the runtime from THIS list
  // and `Layer.orDie` clears a layer's error channel, never its requirement.
  services: [Trace.TraceService, AiService.AiService, Credential.CredentialsService],
}).pipe(Operation.visible);

/**
 * Submit an approving review on a pull request, as the space's GitHub connection.
 *
 * Falls back to a marked conversation comment where GitHub refuses the review — the author's own
 * pull request, or a token with no review permission — so the approval is still recorded and still
 * detectable by an agent deciding whether the pull request is good to land.
 */
export const SubmitPullRequestApproval = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.github.submitPullRequestApproval'),
    name: 'Submit Pull Request Approval',
    description: 'Submit an approving review on a pull request, or record the approval as a comment.',
    icon: 'ph--check-circle--regular',
  },
  input: Schema.Struct({
    pullRequest: Ref.Ref(PullRequest.PullRequest),
    /** Optional review summary. */
    body: Schema.String.pipe(Schema.optional),
    /** Head commit the approver looked at, which the approval is recorded for; the stored head when left out. */
    commit: Schema.String.pipe(Schema.optional),
  }),
  output: Schema.Struct({
    /** Set where the approving review was accepted. */
    reviewId: Schema.Number.pipe(Schema.optional),
    /** Set instead where the approval was recorded as a comment. */
    commentId: Schema.Number.pipe(Schema.optional),
    url: Schema.String.pipe(Schema.optional),
    /** Whether the approval is a comment rather than a review. */
    commented: Schema.Boolean,
  }),
  types: [PullRequest.PullRequest],
  services: [Credential.CredentialsService],
});

/** Post a conversation comment on a pull request, as the space's GitHub connection. */
export const AddPullRequestComment = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.github.addPullRequestComment'),
    name: 'Add Pull Request Comment',
    description: 'Post a comment on a pull request.',
    icon: 'ph--chat-text--regular',
  },
  input: Schema.Struct({
    pullRequest: Ref.Ref(PullRequest.PullRequest),
    body: Schema.String,
  }),
  output: Schema.Struct({
    commentId: Schema.Number,
    url: Schema.String.pipe(Schema.optional),
  }),
  types: [PullRequest.PullRequest],
  services: [Credential.CredentialsService],
});

/** Post a review comment on one line of a pull request's diff, as the space's GitHub connection. */
export const AddPullRequestReviewComment = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.github.addPullRequestReviewComment'),
    name: 'Add Pull Request Review Comment',
    description: 'Post a review comment on a line of a pull request diff.',
    icon: 'ph--chat-centered-text--regular',
  },
  input: Schema.Struct({
    pullRequest: Ref.Ref(PullRequest.PullRequest),
    body: Schema.String,
    /** Head SHA the line numbers refer to; a walkthrough's `commit`. */
    commit: Schema.String,
    path: Schema.String,
    line: Schema.Number,
    /** `LEFT` for the removed side, `RIGHT` for added and context lines. */
    side: Schema.Literals(['LEFT', 'RIGHT']),
  }),
  output: Schema.Struct({
    commentId: Schema.Number,
    url: Schema.String.pipe(Schema.optional),
  }),
  types: [PullRequest.PullRequest],
  services: [Credential.CredentialsService],
});

/**
 * Re-read a stored pull request from GitHub and write back whatever has changed — its title, state,
 * description, branches and size — so the object in the space does not go stale between syncs.
 */
export const SyncPullRequest = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.github.syncPullRequest'),
    name: 'Sync Pull Request',
    description: 'Refresh a stored pull request from GitHub.',
    icon: 'ph--arrows-clockwise--regular',
  },
  input: Schema.Struct({
    pullRequest: Ref.Ref(PullRequest.PullRequest),
  }),
  output: Schema.Struct({
    /** Names of the fields that changed; empty where the stored pull request was already current. */
    updated: Schema.Array(Schema.String),
  }),
  types: [PullRequest.PullRequest],
  services: [Credential.CredentialsService],
}).pipe(Operation.mutation('write'));

/**
 * Read where pull requests stand without storing them, for links to ones the space does not hold. Answers
 * nothing without a GitHub connection, whose anonymous quota a page of links would use up, and leaves out
 * the ones the connection does not reach.
 */
export const GetPullRequestStates = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.github.getPullRequestStates'),
    name: 'Get Pull Request States',
    description: 'Read the state and approvals of pull requests the space does not store.',
    icon: 'ph--git-pull-request--regular',
  },
  services: [Database.Service, Credential.CredentialsService],
  input: Schema.Struct({
    pullRequests: Schema.Array(Schema.Struct({ owner: Schema.String, repo: Schema.String, number: Schema.Number })),
  }),
  output: Schema.Struct({
    pullRequests: Schema.Array(
      Schema.Struct({
        owner: Schema.String,
        repo: Schema.String,
        number: Schema.Number,
        state: PullRequest.State,
        headSha: Schema.String.pipe(Schema.optional),
        reviews: PullRequest.Reviews.pipe(Schema.optional),
      }),
    ),
  }),
});

/**
 * Refresh the space's unmerged pull requests from GitHub.
 *
 * Run on a schedule by the space's refresh trigger (see `ensureRefreshTrigger`), so pull requests the
 * user is not looking at still track their state; one unreachable pull request does not fail the rest.
 */
export const RefreshPullRequests = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.github.refreshPullRequests'),
    name: 'Refresh Pull Requests',
    description: 'Refresh every open pull request in the space from GitHub.',
    icon: 'ph--arrows-clockwise--regular',
  },
  services: [Database.Service, Credential.CredentialsService],
  input: Schema.Struct({
    /** Reads the pull requests of repositories a sync keeps current too, for a reader who asks for GitHub's answer now. */
    all: Schema.Boolean.pipe(Schema.optional),
  }),
  output: Schema.Struct({
    /** Open pull requests read from GitHub. */
    checked: Schema.Number,
    /** Of those, the ones whose stored fields changed. */
    updated: Schema.Number,
    /** Of those, the ones GitHub could not be read for. */
    failed: Schema.Number,
    /** Pull requests left out, since one run reads only so many. */
    skipped: Schema.Number,
  }),
  types: [PullRequest.PullRequest],
}).pipe(Operation.mutation('write'));

/** Aggregate outcome of a commit's check runs; `none` when the commit has no checks at all. */
export const CiState = Schema.Literals(['success', 'failure', 'pending', 'none']);
export type CiState = Schema.Schema.Type<typeof CiState>;

export const CheckCounts = Schema.Struct({
  total: Schema.Number,
  passed: Schema.Number,
  failed: Schema.Number,
  pending: Schema.Number,
});
export interface CheckCounts extends Schema.Schema.Type<typeof CheckCounts> {}

/**
 * Where the reviews stand, from each reviewer's latest verdict: any outstanding request for changes
 * outweighs approvals, and `none` means nobody has approved or asked for changes.
 * `outdated` is approved, but commits nobody who approved has seen came after, so it is not one to land on.
 */
export const ReviewState = Schema.Literals(['approved', 'outdated', 'changes_requested', 'none']);
export type ReviewState = Schema.Schema.Type<typeof ReviewState>;

/** How one check run ended, folded to what a reader acts on; `skipped` is neither passing nor failing. */
export const CheckOutcome = Schema.Literals(['success', 'failure', 'pending', 'skipped', 'neutral']);
export type CheckOutcome = Schema.Schema.Type<typeof CheckOutcome>;

/** One check run on the head commit, as the article lists it. */
export const CheckRun = Schema.Struct({
  /** GitHub's id for the run; two runs can share a name and a URL. */
  id: Schema.Number.pipe(Schema.optional),
  name: Schema.String,
  outcome: CheckOutcome,
  /** GitHub's own `conclusion` (`timed_out`, `cancelled`, …), kept for the label when it says more than the outcome. */
  conclusion: Schema.String.pipe(Schema.optional),
  /** Where the run's logs live: the provider's page when it has one, else GitHub's. */
  url: Schema.String.pipe(Schema.optional),
  startedAt: Schema.String.pipe(Schema.optional),
  completedAt: Schema.String.pipe(Schema.optional),
});
export interface CheckRun extends Schema.Schema.Type<typeof CheckRun> {}

/** Read a pull request's live state and the CI outcome of its head commit from GitHub. */
export const GetPullRequestStatus = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.github.getPullRequestStatus'),
    name: 'Get Pull Request Status',
    description: "Read a pull request's state, its review verdict and the CI status of its head commit.",
    icon: 'ph--git-pull-request--regular',
  },
  input: Schema.Struct({
    pullRequest: Ref.Ref(PullRequest.PullRequest),
  }),
  output: Schema.Struct({
    state: PullRequest.State,
    title: Schema.String,
    commit: Schema.String.pipe(Schema.optional),
    /** The live description, which may have changed since the pull request was imported. */
    body: Schema.String.pipe(Schema.optional),
    ci: CiState,
    checks: CheckCounts,
    runs: Schema.Array(CheckRun),
    /** Where reviews and approval comments stand together. */
    review: ReviewState,
    /** People whose latest verdict is an approval. */
    approvals: Schema.Number,
    /** Who made `review` so; absent when it is `none`, or when the reviews could not be read. */
    approval: PullRequest.Approval.pipe(Schema.optional),
    /** Whether the reviews were read; without that `review` says nothing. */
    reviewed: Schema.Boolean,
    /** When GitHub last changed the pull request, which tells this answer from an older stored one. */
    updatedAt: Schema.String.pipe(Schema.optional),
  }),
  types: [PullRequest.PullRequest],
  services: [Credential.CredentialsService],
});

/**
 * Read a pull request's whole change as a unified diff, with the head commit it was taken at so a
 * line comment on it anchors to the lines the reader saw.
 */
export const GetPullRequestDiff = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.github.getPullRequestDiff'),
    name: 'Get Pull Request Diff',
    description: "Read a pull request's changed files as a unified diff.",
    icon: 'ph--git-diff--regular',
  },
  input: Schema.Struct({
    pullRequest: Ref.Ref(PullRequest.PullRequest),
  }),
  output: Schema.Struct({
    commit: Schema.String.pipe(Schema.optional),
    diff: Schema.String,
  }),
  types: [PullRequest.PullRequest],
  services: [Credential.CredentialsService],
});

/**
 * Ask the space in GraphQL for its GitHub types, the mounted GitHub among them. One query reads nested objects,
 * where the space's query tool reads one type at a time.
 */
export const QueryGraphql = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.github.queryGraphql'),
    name: 'Query GitHub in GraphQL',
    description:
      'Read repositories, issues, pull requests, users and organizations with one GraphQL query, nested objects ' +
      'included.',
    icon: 'ph--graph--regular',
  },
  input: Schema.Struct({
    query: Schema.String.annotate({
      description: 'A GraphQL query, e.g. { repo(where: { language: { eq: "Go" } }, limit: 5) { owner name stars } }.',
    }),
  }),
  output: Schema.Struct({
    /** The result tree, as far as it could be read. */
    data: Schema.Unknown.pipe(Schema.optional),
    /** What is wrong with the query, or with one of its fields. */
    errors: Schema.Array(Schema.String).pipe(Schema.optional),
    /** The nested lists that may hold fewer rows than there are, each by its path in the query. */
    truncated: Schema.Array(Schema.String).pipe(Schema.optional),
  }),
  types: [Repo.Repo, PullRequest.PullRequest],
  services: [Database.Service],
});

/**
 * Progress key for {@link GenerateWalkthrough}, derived from the pull request rather than passed, so
 * the UI can watch a run it did not start. The absolute URI form is required: a hydration-dependent
 * one would not match the key the producer mints.
 */
export const createWalkthroughProgressKey = (pullRequest: PullRequest.PullRequest): string =>
  Obj.getURI(pullRequest, { prefer: 'absolute' }).toString() + '#walkthrough';
