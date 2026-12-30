//
// Copyright 2026 DXOS.org
//

import React from 'react';

import type * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { useObject } from '@dxos/echo-react';
import { PullRequestApproval } from '@dxos/react-ui-task';
import * as Card from '@dxos/react-ui/Card';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import * as Tag from '@dxos/react-ui/Tag';
import { type Issue, PullRequest, type Repo } from '@dxos/types';

import { GitHubNamespace } from '../namespace.ts';

type Subject = Repo.Repo | Issue.Issue | PullRequest.PullRequest;

/**
 * What the card reads off any of the three types: each field is present on some of them and
 * optional here, so one render path shows whatever the subject carries.
 */
type Fields = {
  owner: string;
  name?: string;
  repo?: string;
  number?: number;
  state?: PullRequest.State;
  author?: string;
  additions?: number;
  deletions?: number;
  defaultBranch?: string;
  description?: string;
  url?: string;
  headSha?: string;
  reviews?: PullRequest.Reviews;
};

const stateHue: Record<PullRequest.State, Tag.TagHue> = {
  open: 'green',
  closed: 'red',
  merged: 'purple',
  draft: 'neutral',
};

/**
 * Card content for a repository, pull request or issue: reference, state or branch, author, diff size, description and
 * the link out. Each row leads with an icon in the card's start rail, so the text lines up with the title.
 */
export const GitHubCard = ({ subject }: AppSurface.ObjectCardProps<Subject>) => {
  const { t } = Hooks.useTranslation(GitHubNamespace.key);
  const [object] = useObject(subject);
  const fields: Fields = object;
  const { owner, name, repo, number, state, author, additions, deletions, defaultBranch, description, url } = fields;

  return (
    <Card.Body>
      <Card.Row
        icon='ph--github-logo--regular'
        trailing={
          state ? (
            <Tag.Tag hue={stateHue[state]}>{state}</Tag.Tag>
          ) : defaultBranch ? (
            <Tag.Tag hue='neutral'>{defaultBranch}</Tag.Tag>
          ) : undefined
        }
      >
        <Card.Text variant='muted'>{[`${owner}/${name ?? repo}`, number].filter(Boolean).join('#')}</Card.Text>
      </Card.Row>
      {PullRequest.instanceOf(subject) && state && (
        <Card.Row>
          <PullRequestApproval
            state={state}
            reviewed={fields.reviews !== undefined}
            approval={PullRequest.getApproval(fields)}
          />
        </Card.Row>
      )}
      {author && (
        <Card.Row icon='ph--user--regular'>
          <Card.Text variant='muted'>{author}</Card.Text>
        </Card.Row>
      )}
      {(additions !== undefined || deletions !== undefined) && (
        <Card.Row icon='ph--plus-minus--regular'>
          <Layout.Flex gap='sm' align='center'>
            {additions !== undefined && <span className='text-green-500'>+{additions}</span>}
            {deletions !== undefined && <span className='text-red-500'>−{deletions}</span>}
          </Layout.Flex>
        </Card.Row>
      )}
      {description && (
        <Card.Row icon='ph--text-align-left--regular'>
          <Card.Text lines={3} variant='muted'>
            {description}
          </Card.Text>
        </Card.Row>
      )}
      {url && (
        <Card.Row icon='ph--arrow-square-out--regular'>
          <a className='dx-link-accent' href={url} target='_blank' rel='noopener noreferrer'>
            {t('open-on-github.label')}
          </a>
        </Card.Row>
      )}
    </Card.Body>
  );
};
