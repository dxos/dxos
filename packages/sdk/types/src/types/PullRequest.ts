//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

import { Annotation, DXN, Format, Obj, Ref, Type } from '@dxos/echo';

import * as Issue from './Issue.ts';
import * as Repo from './Repo.ts';
// Lazily referenced below: `Task` imports this module, so an eager `Task.Task` read here would see it uninitialized.
import * as Task from './Task.ts';

export const State = Schema.Literals(['open', 'closed', 'merged', 'draft']);
export type State = Schema.Schema.Type<typeof State>;

/** Rollup of every check run and commit status on the head commit. */
export const CheckState = Schema.Literals(['pending', 'success', 'failure', 'neutral']);
export type CheckState = Schema.Schema.Type<typeof CheckState>;

/** The verdict branch protection reads from the pull request's reviews. */
export const ReviewDecision = Schema.Literals(['approved', 'changes_requested', 'review_required']);
export type ReviewDecision = Schema.Schema.Type<typeof ReviewDecision>;

/** One person's standing answer to the pull request: their newest approval or request for changes. */
export const Verdict = Schema.Struct({
  /** Login of the person. */
  login: Schema.String,
  state: Schema.Literals(['approved', 'changes_requested']),
  /** When they gave it. */
  at: Format.DateTime,
  /** Head commit it was given on; absent when it is known to predate the head commit seen since. */
  commit: Schema.optional(Schema.String),
  /** Set on an approval when nothing shows whether it covers the head commit; it then names no `commit`. */
  unconfirmed: Schema.optional(Schema.Boolean),
  /** The review or comment on the host. */
  url: Schema.optional(Schema.String),
});
export interface Verdict extends Schema.Schema.Type<typeof Verdict> {}

/**
 * A proposed change to a repository. Host-agnostic like `Repo` and `Issue`, and named by
 * `owner`/`repo`/`number` for the same reason: a preview built from a URL alone is complete.
 */
export class PullRequest extends Type.makeObject<PullRequest>(DXN.make('org.dxos.type.pullRequest', '0.1.0'))(
  Schema.Struct({
    /** Account the repository belongs to, e.g. `dxos`. */
    owner: Schema.String.pipe(
      Schema.annotate({ title: 'Owner' }),
      Annotation.GeneratorAnnotation.set('internet.username'),
    ),

    /** Repository name without its owner, e.g. `dxos`. */
    repo: Schema.String.pipe(
      Schema.annotate({ title: 'Repository' }),
      Annotation.GeneratorAnnotation.set('company.buzzNoun'),
    ),

    /** Number within the repository, shared with issues, e.g. `123` in `dxos/dxos#123`. */
    number: Schema.Number.pipe(Schema.annotate({ title: 'Number' })),

    title: Schema.String.pipe(
      Schema.annotate({ title: 'Title' }),
      Annotation.GeneratorAnnotation.set('lorem.sentence'),
    ),

    /** Canonical web URL — stored rather than derived, since only the host knows its URL shape. */
    url: Format.URL.pipe(Schema.annotate({ title: 'URL' }), Schema.optional),

    state: State.pipe(Schema.annotate({ title: 'State' })),

    /** Login of the account that opened it. */
    author: Schema.String.pipe(Schema.annotate({ title: 'Author' }), Schema.optional),

    description: Format.Text.pipe(Schema.annotate({ title: 'Description' }), Schema.optional),

    /** Branch the change is proposed against, e.g. `main`. */
    baseBranch: Schema.String.pipe(Schema.annotate({ title: 'Base branch' }), Schema.optional),

    /** Branch carrying the change. */
    headBranch: Schema.String.pipe(Schema.annotate({ title: 'Head branch' }), Schema.optional),

    additions: Schema.Number.pipe(Schema.annotate({ title: 'Additions' }), Schema.optional),

    deletions: Schema.Number.pipe(Schema.annotate({ title: 'Deletions' }), Schema.optional),

    /** When it was opened on the host; absent on a pull request stored before the host reported it. */
    createdAt: Schema.optional(Format.DateTime.annotate({ title: 'Created' })),

    /** When the host last saw activity on it — a push, a review, a comment. */
    updatedAt: Schema.optional(Format.DateTime.annotate({ title: 'Updated' })),

    /** The repository it belongs to; absent on a preview, set by sync and by import. `repo` stays the name string. */
    repository: Schema.optional(Ref.Ref(Repo.Repo).annotate({ title: 'Repository' })),

    /** Commit at the head branch's tip; {@link checks} describes this commit. */
    headSha: Schema.optional(Schema.String.annotate({ title: 'Head commit' })),

    /** Rollup of every check run and status on `headSha`; absent when the commit has none. */
    checks: Schema.optional(CheckState.annotate({ title: 'Checks' })),

    reviewDecision: Schema.optional(ReviewDecision.annotate({ title: 'Review' })),

    /** Each person's newest approval or request for changes, reviews and approval comments alike; absent until read. */
    verdicts: Schema.optional(Schema.Array(Verdict).annotate({ title: 'Verdicts' })),

    /** `updatedAt` of the pull request when {@link verdicts} was read; a later `updatedAt` means they may have changed. */
    verdictsAsOf: Schema.optional(Format.DateTime.annotate({ title: 'Verdicts as of' })),

    /** Issues the host closes when it merges. */
    closes: Schema.optional(
      Schema.Array(Schema.suspend((): Ref.RefSchema<Task.Task> => Ref.Ref(Task.Task))).annotate({ title: 'Closes' }),
    ),
  }).pipe(
    Schema.annotate({ title: 'Pull request', description: 'A proposed change to a repository.' }),
    Annotation.LabelAnnotation.set(['title']),
    Annotation.IconAnnotation.set({ icon: 'ph--git-pull-request--regular', hue: 'green' }),
    Annotation.UserType.set(),
  ),
) {}

/** Factory wrapper around `Obj.make` for {@link PullRequest}. */
export const make = (props: Obj.MakeProps<typeof PullRequest>): PullRequest => Obj.make(PullRequest, props);

/** Returns true when value is a PullRequest object. */
export const instanceOf = (value: unknown): value is PullRequest => Obj.instanceOf(PullRequest, value);

/** `owner/repo#123` — the same reference form as an issue, since the numbers share one sequence. */
export const reference = Issue.reference;

/** Where a pull request stands with the people who answered it. */
export type Approval = {
  /**
   * `outdated` is approved, but with commits nobody who approved has seen: a reader who lands on an
   * approval must not take it for `approved`. `unconfirmed` is approved, but nothing shows whether for
   * the head commit. One standing request for changes outweighs every approval.
   */
  state: 'approved' | 'unconfirmed' | 'outdated' | 'changes_requested';
  /** The verdicts that make it so, newest first. */
  verdicts: readonly Verdict[];
};

/** The pull request's {@link Approval}, or undefined when nobody has approved it or asked for changes. */
export const getApproval = ({
  verdicts = [],
  headSha,
}: Pick<PullRequest, 'verdicts' | 'headSha'>): Approval | undefined => {
  const standing = (state: Verdict['state']) =>
    verdicts
      .filter((verdict) => verdict.state === state)
      .sort((left, right) => Date.parse(right.at) - Date.parse(left.at));
  const changes = standing('changes_requested');
  if (changes.length > 0) {
    return { state: 'changes_requested', verdicts: changes };
  }
  const approvals = standing('approved');
  if (approvals.length === 0) {
    return undefined;
  }
  const current = approvals.some(({ commit }) => commit !== undefined && commit === headSha);
  const unconfirmed = headSha === undefined || approvals.some((verdict) => verdict.unconfirmed);
  return { state: current ? 'approved' : unconfirmed ? 'unconfirmed' : 'outdated', verdicts: approvals };
};

const APPROVAL_LABEL: Record<Approval['state'], string> = {
  approved: 'Approved',
  unconfirmed: 'Approval unconfirmed',
  outdated: 'Approved, new commits since',
  changes_requested: 'Changes requested',
};

/** The approval in a few words, for a tag beside its icon. */
export const approvalLabel = ({ state }: Approval): string => APPROVAL_LABEL[state];

/** Who answered and when, as one sentence: what an approval's icon says on hover and to a screen reader. */
export const describeApproval = (approval: Approval): string => {
  const people = approval.verdicts.map(({ login, at }) => {
    const date = new Date(at);
    return Number.isNaN(date.getTime())
      ? login
      : `${login}, ${date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`;
  });
  return `${approvalLabel(approval)}: ${people.join('; ')}`;
};
