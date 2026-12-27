//
// Copyright 2026 DXOS.org
//

import * as LanguageModel from 'effect/ai/LanguageModel';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';

import { AiService } from '@dxos/ai';
import { Database, Obj, Ref } from '@dxos/echo';
import { Stage } from '@dxos/pipeline';
import { type Message, type Organization } from '@dxos/types';
import { trim } from '@dxos/util';

import { MODEL_HAIKU } from '../../model-policy.ts';
import { type SenderOrganization, organizationOf, transcript } from './mail.ts';

/** From `InboxStage.correspondence`: all the mail with a set of addresses, oldest first. */
export type MailOf = (addresses: ReadonlySet<string>) => readonly Message.Message[];

/**
 * Calls `judge` once per organization per run, for the new messages whose sender belongs to one, and again when a
 * contact an earlier stage saved in the same run adds to the organization's people (and so to its mail). Skips, before
 * `judge` runs, a sender with no organization and an organization already judged with the same people.
 */
const perOrganization = <E, R>(
  id: string,
  judge: (sender: SenderOrganization) => Effect.Effect<void, E, R>,
): Stage.Stage<Message.Message, Message.Message, E, R | Database.Service> => {
  // Each organization's people when the stage last judged it.
  const judged = new Map<string, string>();
  return Stage.map(id, (message: Message.Message) =>
    Effect.gen(function* () {
      const sender = yield* organizationOf(message);
      if (sender === undefined) {
        return message;
      }
      const people = [...sender.members].sort().join(',');
      if (judged.get(sender.organization.id) === people) {
        return message;
      }
      judged.set(sender.organization.id, people);
      yield* judge(sender);
      return message;
    }),
  );
};

//
// Research documents.
//

/** What an organization's research document says; the stage adds the organization's name and its mail. */
export const PROFILE_PROMPT = trim`
  Write a research note about the organization named below for the owner of this mailbox, from the email below that
  the owner exchanged with people there. Use exactly these three sections, each opening with its heading line:

  ## Overview
  Two or three sentences: who they are, what they do, and why they write to the owner.
  ## Relationship
  Where things stand between the owner and them now: what was asked, proposed, agreed or paid. When messages
  disagree, prefer the most recent.
  ## Open items
  One "- " bullet per thing someone is waiting on, saying who owes it and any deadline. Write "None." when nothing
  is open.

  State only what the email says; do not invent facts. No preamble, no title, nothing outside the three sections.
`;

/** One `## heading` section of a research document. */
export type Section = { readonly heading: string; readonly body: string };

/** The `## heading` sections of a model's answer, skipping any text before the first and any empty section. */
export const sectionsOf = (text: string): Section[] =>
  text
    .split(/^##\s+/m)
    .slice(1)
    .map((chunk) => {
      const [heading, ...body] = chunk.split('\n');
      return { heading: heading.trim(), body: body.join('\n').trim() };
    })
    .filter((section) => section.body.length > 0);

/**
 * Keeps one research document per sending organization: writes it from all the mail with the organization's people,
 * with one model call per organization per run, and hands the sections to `save`, which upserts the document (e.g.
 * with the CRM's Research organization operation, which finds the document an earlier run made and replaces its
 * sections) and answers whether it created one. An organization gets a model call only in a run that read new mail
 * from its people, so a document is written once and updated as mail arrives.
 */
export const research = <E, R>({
  mailOf,
  save,
  prompt = PROFILE_PROMPT,
  model = MODEL_HAIKU,
}: {
  readonly mailOf: MailOf;
  readonly save: (
    organization: Organization.Organization,
    sections: readonly Section[],
  ) => Effect.Effect<boolean, E, R>;
  readonly prompt?: string;
  readonly model?: string;
}): Stage.Stage<Message.Message, Message.Message, E, R | Database.Service | AiService.AiService> =>
  perOrganization('research-organization', ({ organization, members }) =>
    Effect.gen(function* () {
      const text = yield* LanguageModel.generateText({
        prompt: `${prompt}\n\nORGANIZATION: ${organization.name ?? ''}\n\n${transcript(mailOf(members))}`,
      }).pipe(
        Effect.provide(AiService.languageModel(model).pipe(Layer.orDie)),
        Effect.map(({ text }) => text),
        // One organization the model cannot write about must not end the run; its next mail tries again.
        Effect.catch(() => Effect.succeed('')),
      );
      const sections = sectionsOf(text);
      if (sections.length > 0 && (yield* save(organization, sections))) {
        yield* Stage.created();
      }
    }),
  );

//
// Sales funnel.
//

/** The columns of a sales-funnel board, in order; {@link LOST} is the only one a card moves back to. */
export const FUNNEL_STAGES = ['Lead', 'Contacted', 'Qualified', 'Proposal', 'Won', 'Lost'] as const;

/** The column for a deal the mail says is lost. */
export const LOST = 'Lost';

/**
 * The fields of a Kanban (`org.dxos.type.kanban`) the funnel reads and writes: an items board, whose `spec.items` holds
 * each organization on it and whose `arrangement.columns[stage].ids` places each card. Declared here because the
 * Kanban's plugin is not a dependency of this package.
 */
export type FunnelBoard = Obj.Unknown & {
  readonly arrangement: {
    readonly order: readonly string[];
    readonly columns: { readonly [stage: string]: { readonly ids: readonly string[] } };
  };
  readonly spec:
    | { readonly kind: 'view' }
    | { readonly kind: 'items'; readonly items: readonly Ref.Ref<Obj.Unknown>[] };
};

const FUNNEL_PROMPT = trim`
  Which stage of my sales funnel is the organization named below in, judging by the mail between us below? Lead: they
  wrote but nothing is under way. Contacted: we are talking about working together. Qualified: they have a real need
  and the means to buy. Proposal: a quote, proposal or contract is on the table. Won: they bought, signed or pay me, or
  I already work for them. Lost: the mail clearly says they will not go ahead. Answer with the stage name only.
`;

/** A board's stage for an answer, or undefined when the answer names none of its columns. */
const stageOf = (stages: readonly string[], answer: string): string | undefined => {
  const name = answer
    .trim()
    .replace(/[.*"'`]/g, '')
    .toLowerCase();
  return stages.find((stage) => stage.toLowerCase() === name);
};

/**
 * Keeps each sending organization as a card on a sales-funnel board, in the column its mail suggests, with one model
 * call per organization per run. A card moves only forward through the board's columns, except to {@link LOST}, which
 * the model answers only when the mail clearly says so. Adds an organization the board does not hold (and counts it);
 * skips, before calling the model, a sender with no organization and a card already Won or Lost. Leaves a board that
 * is not an items board alone.
 */
export const funnel = ({
  board,
  mailOf,
  model = MODEL_HAIKU,
}: {
  readonly board: FunnelBoard;
  readonly mailOf: MailOf;
  readonly model?: string;
}): Stage.Stage<Message.Message, Message.Message, never, Database.Service | AiService.AiService> =>
  perOrganization('sales-funnel', ({ organization, members }) =>
    Effect.gen(function* () {
      const { spec, arrangement } = board;
      if (spec.kind !== 'items') {
        return;
      }
      const stages = arrangement.order;
      const current = stages.find((stage) => arrangement.columns[stage]?.ids.includes(organization.id));
      if (current === LOST || current === stages.filter((stage) => stage !== LOST).at(-1)) {
        return;
      }
      const answer = yield* LanguageModel.generateText({
        prompt: [
          FUNNEL_PROMPT,
          `Stages, in order: ${stages.join(', ')}.`,
          '',
          `ORGANIZATION: ${organization.name ?? ''}`,
          '',
          transcript(mailOf(members)),
        ].join('\n'),
      }).pipe(
        Effect.provide(AiService.languageModel(model).pipe(Layer.orDie)),
        Effect.map(({ text }) => text),
        Effect.catch(() => Effect.succeed('')),
      );
      const proposed = stageOf(stages, answer);
      const onBoard = spec.items.some(
        (item) =>
          Ref.hasEntityId(organization.id)(item) || item.uri === Obj.getURI(organization, { prefer: 'absolute' }),
      );
      const forward =
        proposed !== undefined &&
        (current === undefined || proposed === LOST || stages.indexOf(proposed) > stages.indexOf(current));
      // A card goes on the board in its first column when the model names no stage, so every sender's company shows.
      const target = forward ? proposed : current === undefined ? stages[0] : undefined;
      if (target === undefined && onBoard) {
        return;
      }
      Obj.update(board, (board) => {
        if (board.spec.kind !== 'items') {
          return;
        }
        if (!onBoard) {
          board.spec.items.push(Ref.make(organization));
        }
        if (target !== undefined) {
          for (const column of Object.values(board.arrangement.columns)) {
            const index = column.ids.indexOf(organization.id);
            if (index >= 0) {
              column.ids.splice(index, 1);
            }
          }
          board.arrangement.columns[target] ??= { ids: [] };
          board.arrangement.columns[target].ids.push(organization.id);
        }
      });
      if (!onBoard) {
        yield* Stage.created();
      }
    }),
  );
