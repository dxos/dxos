//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import * as Instructions from '@dxos/compute/Instructions';
import * as Routine from '@dxos/compute/Routine';
import * as Trigger from '@dxos/compute/Trigger';
import { DXN, Feed, Filter, Obj, Ref } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import { type Space } from '@dxos/react-client/echo';
import { useClientStory, withClientProvider } from '@dxos/react-client/testing';
import { Loading, withLayout, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import { isRunInstructions, makeRoutine } from '../../util/index.ts';
import { RoutineForm } from './RoutineForm.tsx';

// Exposes the live automation to the play function (module scope is shared with the story render)
// so it can assert the primary trigger's spec kind.
let liveAutomation: Routine.Routine | undefined;

const DefaultStory = () => {
  const { space } = useClientStory();
  const [automation] = useQuery(space?.db, Filter.type(Routine.Routine));
  if (space?.db && automation) {
    liveAutomation = automation;
  }
  if (!space || !automation) {
    return <Loading />;
  }

  return <RoutineForm db={space.db} routine={automation} />;
};

const withSeededSpace = (seed: (space: Space) => void) =>
  withClientProvider({
    createIdentity: true,
    createSpace: true,
    types: [Routine.Routine, Trigger.Trigger, Instructions.Instructions, Feed.Feed],
    onCreateSpace: async ({ space }) => seed(space),
  });

const meta = {
  title: 'plugins/plugin-routine/components/RoutineForm',
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'column' })],
  parameters: {
    translations,
  },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

/** No trigger yet: the trigger section shows the variant picker (nothing selected). */
export const Empty: Story = {
  decorators: [
    withSeededSpace((space) => {
      space.db.add(Routine.make({ name: 'Morning Report', triggers: [] }));
    }),
  ],
};

// Reads the automation's primary trigger spec kind. `Routine.triggers` is typed `Ref.Ref(Obj.Unknown)`,
// so the target is narrowed before reading its spec.
const primaryTriggerKind = (): string | undefined => {
  const target = liveAutomation?.triggers?.[0]?.target;
  return target && Obj.instanceOf(Trigger.Trigger, target) ? target.spec?.kind : undefined;
};

// The spec is written via Obj.update on the next tick, so poll until it settles.
const waitForKind = async (expected: string | undefined): Promise<void> => {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (primaryTriggerKind() === expected) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`expected spec.kind=${expected}, got ${primaryTriggerKind()}`);
};

/**
 * Builds a play story that drives the picker to create a trigger of a single kind: selecting the card creates
 * the automation's primary trigger with that kind's spec, asserted to round-trip to the expected `spec.kind`.
 * `name` regex anchors the card's title (its accessible name also includes the description).
 */
const createKindStory = (kind: Trigger.Spec['kind'], name: RegExp): Story => ({
  decorators: [
    withSeededSpace((space) => {
      space.db.add(Routine.make({ name: 'Morning Report', triggers: [] }));
    }),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const card = await canvas.findByRole('option', { name }, { timeout: 10_000 });
    await userEvent.click(card);
    await waitForKind(kind);
    await expect(primaryTriggerKind()).toBe(kind);
  },
});

/** Create a Schedule (timer) trigger via the picker. */
export const CreateScheduleTrigger: Story = createKindStory('timer', /^Schedule/);

/** Create a Feed trigger via the picker. */
export const CreateFeedTrigger: Story = createKindStory('feed', /^Feed/);

/** Create a Query (subscription) trigger via the picker. */
export const CreateQueryTrigger: Story = createKindStory('subscription', /^Query/);

// Webhook and Email kinds are gated off in `TriggerKindSelector` (disabled options), so the picker cannot
// create them; these stories are excluded from the CI test run (`tags: ['!test']`) until the kinds are enabled.

/** Create a Webhook trigger via the picker. */
export const CreateWebhookTrigger: Story = { ...createKindStory('webhook', /^Webhook/), tags: ['!test'] };

/** Create an Email trigger via the picker. */
export const CreateEmailTrigger: Story = { ...createKindStory('email', /^Email/), tags: ['!test'] };

// Shaped like a connector's sync routine: the operation is a registry key, not a persisted object.
const syncOperation = Ref.fromURI(DXN.make('org.example.operation.sync'));

const primaryTrigger = (): Trigger.Trigger | undefined => {
  const target = liveAutomation?.triggers?.[0]?.target;
  return target && Obj.instanceOf(Trigger.Trigger, target) ? target : undefined;
};

/** Switching the action to Instructions and back restores the operation, and the trigger stays bound to it. */
export const OperationRoundTrip: Story = {
  decorators: [
    withSeededSpace((space) => {
      const trigger = Trigger.make({ enabled: true, spec: Trigger.specTimer('*/10 * * * *') });
      space.db.add(makeRoutine({ name: 'Sync', spec: { kind: 'runnable', runnable: syncOperation }, trigger }));
    }),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const instructionsToggle = await canvas.findByText('Instructions', {}, { timeout: 10_000 });
    await userEvent.click(instructionsToggle);
    await waitFor(() => expect(isRunInstructions(primaryTrigger()?.runnable)).toBe(true));
    // The kind switch remounts the form after the data changes; a click on the outgoing tree's toggle is lost.
    await waitFor(() => expect(instructionsToggle.isConnected).toBe(false));
    // A second remount can still replace the tree the click landed on, so click until the switch is saved; a
    // click on the already selected kind is ignored.
    await waitFor(
      async () => {
        await userEvent.click(canvas.getByText('Operation'));
        await expect(primaryTrigger()?.runnable?.uri).toBe(syncOperation.uri);
      },
      { timeout: 10_000, interval: 250 },
    );
    await expect(liveAutomation && Routine.runnableRef(liveAutomation)?.uri).toBe(syncOperation.uri);
    await expect(canvas.queryByTestId('routine-form.action-unset')).toBeNull();
  },
};

/** Switching an enabled routine with no operation to restore leaves it with nothing to run, which the editor flags. */
export const ActionUnsetWarning: Story = {
  decorators: [
    withSeededSpace((space) => {
      const trigger = Trigger.make({ enabled: true, spec: Trigger.specTimer('*/10 * * * *') });
      space.db.add(makeRoutine({ name: 'Digest', instructions: Instructions.make({}), trigger }));
    }),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByText('Operation', {}, { timeout: 10_000 }));
    await expect(await canvas.findByTestId('routine-form.action-unset')).toBeInTheDocument();
  },
};
