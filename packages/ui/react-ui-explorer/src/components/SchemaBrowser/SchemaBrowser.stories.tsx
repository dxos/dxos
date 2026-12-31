//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import * as Agent from '@dxos/compute/Agent';
import * as Instructions from '@dxos/compute/Instructions';
import * as Project from '@dxos/compute/Project';
import * as Routine from '@dxos/compute/Routine';
import * as Script from '@dxos/compute/Script';
import * as Skill from '@dxos/compute/Skill';
import * as Spec from '@dxos/compute/Spec';
import * as SpecReview from '@dxos/compute/SpecReview';
import * as Trigger from '@dxos/compute/Trigger';
import { Blob, Collection, Tag, View } from '@dxos/echo';
import { invariant } from '@dxos/invariant';
import * as Button from '@dxos/react-ui/Button';
import * as Panel from '@dxos/react-ui/Panel';
import { withLayout, withRegistry, withTheme } from '@dxos/react-ui/testing';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import { Text } from '@dxos/schema';
import * as Types from '@dxos/types';

import { translations } from '#translations';

import { NARROW_FRAME_TEST_ID, NarrowFrame } from '../../testing/index.ts';
import { SchemaBrowser } from './SchemaBrowser.tsx';

const meta: Meta<typeof SchemaBrowser> = {
  title: 'ui/react-ui-explorer/SchemaBrowser',
  component: SchemaBrowser,
  decorators: [withRegistry, withTheme(), withLayout({ layout: 'fullscreen' })],
  parameters: {
    layout: 'fullscreen',
    translations,
  },
};

export default meta;

type Story = StoryObj<typeof meta>;

/** How far along a link is sampled, and how much of each end is left out, in px. */
const STEP = 2;
const END_CLEARANCE = 6;

export const Default: Story = {
  args: {
    types: [
      Types.Organization.Organization,
      Types.Person.Person,
      Types.Task.Task,
      Types.TaskSet.TaskSet,
      Types.Milestone.Milestone,
      Types.Message.Message,
      Types.Employer.Employer,
      Types.File.File,
    ],
    badges: { 'org.dxos.type.person': 'crm' },
  },
};

/** The article: every type on a canvas that pans and zooms. */
export const Article: Story = {
  ...Default,
  // A box names its type in full at its foot, and has no title to show on hover.
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const boxes = await canvas.findAllByTestId('schema-browser.entity');
    const [person] = boxes.filter((element) => element.dataset.typename === 'org.dxos.type.person');
    await expect(within(person).getByTestId('schema-browser.typename')).toHaveTextContent(/^org\.dxos\.type\.person$/);
    await expect(person).not.toHaveAttribute('title');
    const foot = within(person).getByTestId('schema-browser.typename').getBoundingClientRect();
    await expect(foot.bottom).toBeLessThanOrEqual(person.getBoundingClientRect().bottom + 1);

    // The name of a type in a field goes to that type's box, which the camera brings to the middle of the view.
    const organization = boxes.find((element) => element.dataset.typename === 'org.dxos.type.organization');
    invariant(organization, 'no box for Organization');
    const target = within(person)
      .getAllByTestId('schema-fields.target')
      .find((element) => element.textContent === 'Organization');
    invariant(target, 'no field of Person names Organization');
    await userEvent.click(target);
    // The story's root has no height of its own, so the view is measured.
    const view = canvas.getByTestId('scene-view').getBoundingClientRect();
    const offCenter = () => {
      const box = organization.getBoundingClientRect();
      return Math.max(
        Math.abs(box.left + box.width / 2 - (view.left + view.width / 2)),
        Math.abs(box.top + box.height / 2 - (view.top + view.height / 2)),
      );
    };
    await waitFor(() => expect(offCenter()).toBeLessThan(4), { timeout: 5_000 });
    // With no host to mark a box, the one that was gone to is the one marked.
    await expect(organization.className).toContain('outline-focus');
    await expect(person.className).not.toContain('outline-focus');
  },
};

/** About as many types as a space has with the usual plugins on. */
export const Large: Story = {
  args: {
    types: [
      Agent.Agent,
      Blob.Blob,
      Collection.Collection,
      Instructions.Instructions,
      Project.Project,
      Routine.Routine,
      Script.Script,
      Skill.Skill,
      Spec.Spec,
      SpecReview.SpecReview,
      Tag.Tag,
      Text.Text,
      Trigger.Trigger,
      View.View,
      Types.Account.Account,
      Types.Channel.Channel,
      Types.Employer.Employer,
      Types.Event.Event,
      Types.File.File,
      Types.HasConnection.HasConnection,
      Types.HasRelationship.HasRelationship,
      Types.HasSubject.HasSubject,
      Types.Issue.Issue,
      Types.Message.Message,
      Types.Milestone.Milestone,
      Types.Organization.Organization,
      Types.Outline.Outline,
      Types.Person.Person,
      Types.Pipeline.Pipeline,
      Types.PullRequest.PullRequest,
      Types.RemoteSession.RemoteSession,
      Types.Repo.Repo,
      Types.Task.Task,
      Types.TaskSet.TaskSet,
      Types.Thread.Thread,
      Types.Transcript.Transcript,
      Types.Video.Video,
    ],
  },
  // Links sharing a gutter are set apart inside it, so none runs over a box or along its edge.
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvasElement.querySelectorAll('path[data-link-id]').length).toBeGreaterThan(0));
    const boxes = (await canvas.findAllByTestId('schema-browser.entity')).map((box) => box.getBoundingClientRect());
    const over = [...canvasElement.querySelectorAll<SVGPathElement>('path[data-link-id]')].flatMap((path) => {
      const matrix = path.getScreenCTM();
      if (!matrix) {
        return [];
      }
      // A link's ends stand on the sides of the boxes it joins.
      const clear = END_CLEARANCE / matrix.a;
      const steps = Math.max(0, Math.floor((path.getTotalLength() - 2 * clear) / STEP));
      const covered = Array.from({ length: steps }, (_, index) => path.getPointAtLength(clear + index * STEP))
        .map(({ x, y }) => ({ x: x * matrix.a + matrix.e, y: y * matrix.d + matrix.f }))
        .filter(({ x, y }) =>
          boxes.some((box) => x > box.left - 1 && x < box.right + 1 && y > box.top - 1 && y < box.bottom + 1),
        );
      return covered.length * STEP > END_CLEARANCE ? [path.dataset.linkId] : [];
    });
    await expect(over).toEqual([]);
  },
};

const FEW = [Types.Organization.Organization, Types.Person.Person, Types.Task.Task];
const MORE = [...FEW, Types.TaskSet.TaskSet, Types.Milestone.Milestone, Types.Message.Message, Types.File.File];

/** The width of a box where the boxes list their fields, as `schema-layout` has it. */
const BOX_WIDTH = 256;

const ScopesStory = () => {
  const [types, setTypes] = useState(FEW);
  return (
    <Panel.Root>
      <Panel.Header>
        <Toolbar.Root>
          <Button.Root onClick={() => setTypes((current) => (current === FEW ? MORE : FEW))}>Toggle types</Button.Root>
        </Toolbar.Root>
      </Panel.Header>
      <Panel.Body>
        <SchemaBrowser classNames='h-full' types={types} />
      </Panel.Body>
    </Panel.Root>
  );
};

/** Another set of types is another drawing, in which the box that was framed stays where it was, as large. */
export const Scopes: Story = {
  render: ScopesStory,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const findBox = async (typename: string) => {
      const boxes = await canvas.findAllByTestId('schema-browser.entity');
      const [box] = boxes.filter((element) => element.dataset.typename === typename);
      return box;
    };
    const rectOf = async (typename: string) => {
      const { x, y, width } = (await findBox(typename)).getBoundingClientRect();
      return [x, y, width].map(Math.round);
    };

    const person = 'org.dxos.type.person';
    const fitted = await rectOf(person);
    await userEvent.click(await findBox(person));
    // The camera glides to a framed box at its true size; rounded, the width gets there while the box still moves.
    await waitFor(async () => expect((await findBox(person)).getBoundingClientRect().width).toBeCloseTo(BOX_WIDTH, 2), {
      timeout: 5_000,
    });
    const framed = await rectOf(person);
    await expect(framed).not.toEqual(fitted);

    await userEvent.click(canvas.getByRole('button', { name: 'Toggle types' }));
    await waitFor(async () => expect(await findBox('org.dxos.type.milestone')).toBeDefined());
    // A box of another drawing lands on a fraction of a pixel, which rounds either way.
    await waitFor(async () => {
      const moved = (await rectOf(person)).map((value, index) => Math.abs(value - framed[index]));
      await expect(Math.max(...moved)).toBeLessThanOrEqual(1);
    });
  },
};

/**
 * The companion: a pane too narrow for the canvas shows one type, with the types that refer to it above and those it
 * refers to below; a click on one of those puts it in the middle.
 */
export const Companion: Story = {
  args: {
    layout: 'column',
    classNames: 'h-full',
    selected: 'org.dxos.type.person',
    types: [
      Types.Organization.Organization,
      Types.Person.Person,
      Types.Task.Task,
      Types.TaskSet.TaskSet,
      Types.Milestone.Milestone,
      Types.Message.Message,
      Types.Employer.Employer,
      Types.File.File,
    ],
    counts: { 'org.dxos.type.person': 40, 'org.dxos.type.organization': 8 },
  },
  decorators: [
    (Story) => (
      <NarrowFrame>
        <Story />
      </NarrowFrame>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const column = await canvas.findByTestId('schema-browser.column');
    await expect(column).toHaveAttribute('data-focus', 'org.dxos.type.person');
    await expect(canvas.getAllByTestId('schema-browser.entity')).toHaveLength(1);
    // Nothing is wider than the pane.
    const frame = canvas.getByTestId(NARROW_FRAME_TEST_ID).getBoundingClientRect();
    const box = canvas.getByTestId('schema-browser.entity').getBoundingClientRect();
    await expect(box.left).toBeGreaterThanOrEqual(frame.left);
    await expect(box.right).toBeLessThanOrEqual(frame.right);

    // A person refers to an organization, which a click puts in the middle with the person now above it.
    const outgoing = within(canvas.getByTestId('schema-browser.outgoing')).getAllByTestId('schema-browser.neighbor');
    const [organization] = outgoing.filter((element) => element.dataset.typename === 'org.dxos.type.organization');
    await userEvent.click(organization);
    await waitFor(() => expect(column).toHaveAttribute('data-focus', 'org.dxos.type.organization'));
    const incoming = within(canvas.getByTestId('schema-browser.incoming')).getAllByTestId('schema-browser.neighbor');
    await expect(incoming.map((element) => element.dataset.typename)).toContain('org.dxos.type.person');
  },
};
