//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import type * as Skill from '@dxos/compute/Skill';
import * as MountSkill from '@dxos/plugin-orm/MountSkill';
import { Issue, Organization, Person, PullRequest, Repo } from '@dxos/types';

/** Identifies the skill that searches GitHub through the mounted types. */
export const key = 'org.dxos.skill.github.search';

/** Reads GitHub itself through the space's query; {@link GitHubSkill} acts on what the space has stored. */
export const make = (): Skill.Skill =>
  MountSkill.make({
    key,
    name: 'GitHub search',
    description:
      'Find repositories, issues, pull requests, users and organizations on GitHub. Use when the user asks what ' +
      'exists on GitHub, and not for a pull request to import into the space.',
    about: 'GitHub hosts source-code repositories and the issues and pull requests of each.',
    kinds: [
      { type: Repo.Repo, noun: 'a repository' },
      { type: Issue.Issue, noun: 'an issue' },
      { type: PullRequest.PullRequest, noun: 'a pull request' },
      { type: Person.Person, noun: 'a user' },
      { type: Organization.Organization, noun: 'an organization' },
    ],
    notes: [
      'GitHub matches whole words, in any case: a part of a word finds nothing.',
      'A query with a typename and no text reads what belongs to the connected account, and not all of GitHub.',
      'GitHub gives the first 1,000 results of a search and no more, so a truncated answer is never the whole set: ' +
        'narrow the text before you count rows or say that something is absent.',
      'The same types hold what the space has stored, so a row may be a stored object: a stored one can be updated.',
      'GitHub allows about 30 searches a minute. When a query fails as limited, wait before the next one.',
    ],
  });
