//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

import * as Script from '@dxos/compute/Script';
import { Database, Ref } from '@dxos/echo';
import * as Mailbox from '@dxos/plugin-inbox/Mailbox';
import type * as RoutineCapabilities from '@dxos/plugin-routine/RoutineCapabilities';
import * as Wire from '@dxos/plugin-routine/Wire';

import { FunctionError } from '../skills/functions/errors.ts';

/** The input every mailbox pipeline template asks for: the mailbox whose new mail it reads. */
export const MailboxInput = Schema.Struct({
  mailbox: Ref.Ref(Mailbox.Mailbox).annotate({ title: 'Mailbox' }),
});

export type MailboxPipelineOptions = {
  readonly id: string;
  readonly label: string;
  readonly icon: string;
  /** What the routine does, shown on it; names any rule that decides which mail it skips. */
  readonly description: string;
  /** The script's source, one of `TEMPLATE_SCRIPTS`. */
  readonly source: string;
  /** The template's input, which names the mailbox as `mailbox`; defaults to {@link MailboxInput}. */
  readonly inputSchema?: RoutineCapabilities.Template['inputSchema'];
  /**
   * The rest of the script's input beside the mailbox, e.g. the sheet or board it writes, made in memory when the
   * user chose none; the create flow saves what the trigger's input refers to when it adds the routine.
   */
  readonly input?: (input: Record<string, unknown>) => Effect.Effect<Record<string, unknown>, Error, Database.Service>;
};

/**
 * A routine template that scaffolds a pipeline over a mailbox's feed: a script the user can read and change, and a
 * feed trigger that hands it each batch of new mail. The create flow gives the routine its position Cursor
 * (`ensurePipelineCursor`), as Create pipeline does. The routine starts disabled, as Create pipeline leaves one, so
 * the user turns it on once they have looked at it.
 */
export const makeMailboxPipeline = ({
  id,
  label,
  icon,
  description,
  source,
  inputSchema = MailboxInput,
  input: extraInput = () => Effect.succeed({}),
}: MailboxPipelineOptions): RoutineCapabilities.Template => ({
  id,
  label,
  icon,
  inputSchema,
  scaffold: ({ name, input }) =>
    Effect.gen(function* () {
      if (!Ref.isRef(input?.mailbox)) {
        return yield* Effect.fail(new FunctionError({ message: `${label} needs a mailbox.` }));
      }
      const mailbox = yield* Database.resolve(input.mailbox, Mailbox.Mailbox);
      // The feed spec requires the live feed object; Database.load is a read-only lookup.
      const feed = yield* Database.load(mailbox.feed);
      const routineName = name ?? `${label} — ${mailbox.name ?? 'Mailbox'}`;
      return Wire.makePipelineRoutine({
        name: routineName,
        description,
        script: Script.make({ name: routineName, source }),
        feed,
        input: { mailbox: Ref.make(mailbox), ...(yield* extraInput(input)) },
      });
    }),
});
