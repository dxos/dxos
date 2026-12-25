//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { describe, test } from 'vitest';

import * as ActivationEvents from '@dxos/app-framework/ActivationEvents';
import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import { DXN, Obj } from '@dxos/echo';

import { CommentCapabilities, CommentOperation } from '#types';

import { createSubscriptionHarness, preloadSubscriptionHarness } from '../testing/subscription-fixtures.ts';

await preloadSubscriptionHarness();

describe('CommentOperation.Create', () => {
  // The draft's input takes focus as it mounts, which it cannot in a tab that is still hidden.
  test('shows the comments before it adds the draft', async ({ expect }) => {
    const shown: { subject: string | null; drafts: number }[] = [];
    const countDrafts = Effect.gen(function* () {
      const { drafts } = yield* Capabilities.getAtomValue(CommentCapabilities.State);
      return Object.values(drafts).flat().length;
    });
    const deck = Plugin.define(Plugin.makeMeta({ key: DXN.make('example.com.plugin.deck'), name: 'Deck' })).pipe(
      Plugin.addModule({
        id: 'operations',
        provides: [Capabilities.OperationHandler],
        activatesOn: ActivationEvents.Startup,
        activate: () =>
          Effect.succeed([
            Capability.contribute(
              Capabilities.OperationHandler,
              OperationHandlerSet.make(
                Operation.withHandler(
                  LayoutOperation.UpdateCompanion,
                  Effect.fnUntraced(function* ({ subject }) {
                    shown.push({ subject, drafts: yield* countDrafts });
                  }),
                ),
              ),
            ),
          ]),
      }),
      Plugin.make,
    );
    const { harness, subject } = await createSubscriptionHarness({}, [deck()]);

    await harness.invoke(CommentOperation.Create, { subject });

    expect(shown).toEqual([{ subject: '~comments', drafts: 0 }]);
    const { drafts } = harness.get(Capabilities.AtomRegistry).get(harness.get(CommentCapabilities.State));
    expect(drafts[Obj.getURI(subject)]).toHaveLength(1);
  });
});
