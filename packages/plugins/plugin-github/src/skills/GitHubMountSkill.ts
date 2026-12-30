//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Skill from '@dxos/compute/Skill';
import * as MountSkill from '@dxos/plugin-orm/MountSkill';
import { Issue, Organization, Person, PullRequest, Repo } from '@dxos/types';
import { trim } from '@dxos/util';

import { GitHubOperation } from '#types';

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
    operations: [GitHubOperation.QueryGraphql],
    guide: trim`
      # Several types in one question
      - Use the ${Skill.toolName(GitHubOperation.QueryGraphql)} tool when the answer joins types: the issues of
        some repositories, with who opened each. It takes one GraphQL query and returns the tree.
      - The root fields are repo, issue, pullRequest, person and organization. Each takes where, orderBy, limit and
        offset: repo(where: { language: { eq: "Go" }, stars: { gte: 100 } }, orderBy: [{ field: stars, direction:
        DESC }], limit: 5). A filter is one of eq, neq, gt, gte, lt, lte and in.
      - A ref is a field of its own: organization { name } on a repo, repository { owner name } on an issue.
      - What refers to an object is a list on it: issueByRepository and pullRequestByRepository on a repo,
        repoByOrganization on an organization. They take the same arguments as a root field.
      - Who opened an issue or a pull request is issueAuthor { target { nickname } } and pullRequestAuthor.
      - Always pass a limit, at the root and on each list: every object the query reaches is a request to GitHub.
      - A path in truncated names a list that may hold fewer rows than there are: ask for fewer parents, or for
        that parent alone.
      - A misspelled field comes back in errors with the names that exist, so correct the query and ask again.
    `,
  });
