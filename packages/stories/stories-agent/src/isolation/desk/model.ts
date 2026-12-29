//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

import { DXN, Obj, Type } from '@dxos/echo';
import { SupportStage } from '@dxos/pipeline-support';
import { type Message, Task } from '@dxos/types';

/** Foreign-key source on a delivered message, naming the Desk message it is a copy of. */
export const DESK_MESSAGE_KEY = 'org.dxos.stories.agent.isolation.message';

/** Foreign-key source on a task that waits, or waited, for the operator, naming why. */
export const REASON_KEY = 'org.dxos.stories.agent.isolation.reason';

/** Foreign-key source on a task the fan-out made: one key for each general fact to assess the client against. */
export const ASSESSMENT_KEY = 'org.dxos.stories.agent.isolation.assessment';

/** Foreign-key source on a step done by the Rules analyst, naming the request in the requests space. */
export const REQUEST_KEY = 'org.dxos.stories.agent.isolation.request';

/** The Desk's record of where a message went. */
export class Route extends Type.makeObject<Route>(DXN.make('org.dxos.stories.agent.isolation.type.route', '0.1.0'))(
  Schema.Struct({
    /** Id of the message in the Desk mailbox. */
    message: Schema.String,
    /** The client it was delivered to; absent when no client owns the sender's address. */
    client: Schema.optional(Schema.String),
    /** Whether the rule matched the address or the operator chose the client. */
    by: Schema.optional(Schema.Literals(['rule', 'operator'])),
  }),
) {}

/** Why a task needs a person. */
export const Reason = Schema.Literals([
  'unknown-sender',
  'money-or-contract',
  'incident',
  'no-evidence',
  'low-confidence',
  'failed',
]);
export type Reason = Schema.Schema.Type<typeof Reason>;

export const REASON_LABELS: Record<Reason, string> = {
  'unknown-sender': 'Unknown sender',
  'money-or-contract': 'Money or contract terms',
  'incident': 'Possible incident',
  'no-evidence': 'Nothing on record',
  'low-confidence': 'Low confidence',
  'failed': 'Agent error',
};

/** The kinds of knowledge a client's agent searches itself. */
export type SearchScope = 'client' | 'general';

export const CITATION_SCOPES = ['client', 'general', 'rulebook'] as const;

/** Every kind an answer may rest on: `rulebook` is what the Rules analyst found for the agent. */
export type CitationScope = (typeof CITATION_SCOPES)[number];

/** What an answer relies on, and which kind of knowledge it is. */
export const Citation = Schema.Struct({
  scope: Schema.Literals(CITATION_SCOPES),
  title: Schema.String,
  heading: Schema.String,
  quote: Schema.String,
  /** URI of the document or message, or the id of the general fact. */
  source: Schema.String,
});
export interface Citation extends Schema.Schema.Type<typeof Citation> {}

export const citationLabel = ({ title, heading }: Citation): string => [title, heading].filter(Boolean).join(': ');

const Citations = Schema.Array(Citation);
const isCitations = Schema.is(Citations);

/** The citations a draft carries, in the order it lists them. */
export const citationsOf = (draft: Pick<Message.Message, 'properties'>): readonly Citation[] => {
  const citations: unknown = draft.properties?.citations;
  return isCitations(citations) ? citations : [];
};

export const keyOf = (object: Obj.Unknown, source: string): string | undefined =>
  Obj.getMeta(object).keys.find((key) => key.source === source)?.id;

const isReason = Schema.is(Reason);

export const reasonOf = (task: Task.Task): Reason | undefined => {
  const reason = keyOf(task, REASON_KEY);
  return isReason(reason) ? reason : undefined;
};

/** Id of the message a task was made for, as the client's own mailbox holds it. */
export const messageOf = (task: Task.Task): string | undefined => keyOf(task, SupportStage.MESSAGE_KEY_SOURCE);

/** Draft property telling the agent's proposal from the reply it settled on. */
export const DRAFT_STATE = 'state';

/** The answer that accepts the agent's proposal. */
export const SEND_PROPOSED = 'Use the proposed reply';

/** A task the operator has to answer before it can go on. */
export const isWaiting = (task: Task.Task): boolean =>
  task.status === 'blocked' && Task.getPendingQuestions(task.history).length > 0;
