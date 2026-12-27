//
// Copyright 2025 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

import * as Capability from '@dxos/app-framework/Capability';
import * as Operation from '@dxos/compute/Operation';
import { DXN } from '@dxos/keys';
import { ContentBlock } from '@dxos/types';

const COLLABORATION_OPERATION = 'org.dxos.app-framework.collaboration.operation';

/**
 * A text splice `[from, from+del) → insert`. Accept/Reject return the splice that undoes them (see
 * {@link RestoreText}), so the undo registry can reverse a partial cherry-pick.
 */
const TextSplice = Schema.Struct({
  from: Schema.Number,
  del: Schema.Number,
  insert: Schema.String,
});

export const AcceptProposal = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.appToolkit.acceptProposal'),
    name: 'Accept Proposal',
    description: 'Accept a proposal from a collaborator.',
    icon: 'ph--check--regular',
  },
  services: [Capability.Service],
  input: Schema.Struct({
    subject: Schema.Any,
    anchor: Schema.String,
    proposal: ContentBlock.Proposal,
  }),
  output: Schema.Void,
});

/**
 * Accept an individual change at an anchored region. With `branch`, the handler recomputes the latest
 * diff between the subject's current branch and `branch`, finds the hunk at `anchor`, and applies the
 * compare branch's current text into the current branch (a partial cherry-pick) — so the latest
 * version is applied, not a snapshot. Without one, it replaces the anchored text with `change.after`
 * in place, only while that text still reads `change.before` (a suggestion made in a comment).
 */
export const AcceptChange = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.appToolkit.acceptChange'),
    name: 'Accept Change',
    description: 'Accept an individual change from a branch.',
    icon: 'ph--check--regular',
  },
  // The handler operates on the passed `subject` object directly (its ambient database) and requires
  // no injected service, so it is invocable from any context — the UI operation invoker (which lacks
  // Database.Service) as well as the agent runtime.
  services: [],
  input: Schema.Struct({
    subject: Schema.Any,
    anchor: Schema.String,
    branch: Schema.optional(Schema.String),
    change: Schema.optional(ContentBlock.Change),
  }),
  // The splice that undoes the accept (restores the base text on the subject); absent on a no-op, which for an
  // in-place change means its text has changed since the suggestion was made.
  output: Schema.Struct({ undo: Schema.optional(TextSplice) }),
});

/**
 * Reject an individual change from a branch: revert the hunk at `anchor` (a range in the base
 * subject) on the author's `branch` back to the base text, so the suggestion disappears. The reject
 * counterpart to {@link AcceptChange} — accept splices the branch's version into the base, reject
 * splices the base back into the branch.
 */
export const RejectChange = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.appToolkit.rejectChange'),
    name: 'Reject Change',
    description: 'Reject an individual change from a branch.',
    icon: 'ph--x--regular',
  },
  services: [],
  input: Schema.Struct({
    subject: Schema.Any,
    anchor: Schema.String,
    branch: Schema.String,
  }),
  // The splice that undoes the reject (re-applies the suggested text on the branch); absent on a no-op.
  output: Schema.Struct({ undo: Schema.optional(TextSplice) }),
});

/**
 * Apply a text splice to a subject's content (main), or to one of its branches when `branch` is set.
 * Used as the inverse operation for {@link AcceptChange}/{@link RejectChange} undo.
 */
export const RestoreText = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.appToolkit.restoreText'),
    name: 'Restore Text',
    description: 'Apply a text splice to a document or one of its branches.',
    icon: 'ph--arrow-counter-clockwise--regular',
  },
  services: [],
  input: Schema.Struct({
    subject: Schema.Any,
    branch: Schema.optional(Schema.String),
    from: Schema.Number,
    del: Schema.Number,
    insert: Schema.String,
  }),
  output: Schema.Void,
});
