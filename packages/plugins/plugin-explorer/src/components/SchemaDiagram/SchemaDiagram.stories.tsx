//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';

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
import { withLayout, withRegistry, withTheme } from '@dxos/react-ui/testing';
import { Text } from '@dxos/schema';
import * as Types from '@dxos/types';

import { translations } from '#translations';

import { SchemaDiagram } from './SchemaDiagram.tsx';

const meta: Meta<typeof SchemaDiagram> = {
  title: 'plugins/plugin-explorer/components/SchemaDiagram',
  component: SchemaDiagram,
  decorators: [withRegistry, withTheme(), withLayout({ layout: 'fullscreen' })],
  parameters: {
    layout: 'fullscreen',
    translations,
  },
};

export default meta;

type Story = StoryObj<typeof meta>;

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
};
