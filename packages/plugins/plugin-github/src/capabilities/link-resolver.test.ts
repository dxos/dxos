//
// Copyright 2026 DXOS.org
//

import { afterEach, beforeEach, describe, expect, test } from 'vitest';

import { Obj, Ref } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import { AccessToken, Connection } from '@dxos/link';
import { MANAGED_ACCESS_TOKEN } from '@dxos/protocols';
import { SpaceMember_Role } from '@dxos/react-client/echo';
import { PullRequest } from '@dxos/types';

import { GITHUB_APP_PROVIDER_ID, GITHUB_PROVIDER_ID, GITHUB_SOURCE } from '../constants.ts';
import { type GitHubApi } from '../services/index.ts';
import { connectionTokens, resolvePullRequestPreview } from './link-resolver.ts';
import { roleCanWrite } from './writable.ts';

describe('connectionTokens', () => {
  let builder: EchoTestBuilder;

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
  });

  afterEach(async () => {
    await builder.close();
  });

  // A preview tries each connection in turn, then anonymous: one whose token cannot be resolved is
  // skipped rather than costing the others (and the anonymous attempt) their turn.
  test('skips a connection whose token cannot be resolved', async () => {
    const { db, graph } = await builder.createDatabase();
    graph.registry.add([AccessToken.AccessToken, Connection.Connection]);
    for (const [token, connectorId] of [
      [MANAGED_ACCESS_TOKEN, GITHUB_APP_PROVIDER_ID],
      ['gho_user', GITHUB_PROVIDER_ID],
    ]) {
      const accessToken = db.add(Obj.make(AccessToken.AccessToken, { source: GITHUB_SOURCE, token }));
      db.add(Obj.make(Connection.Connection, { connectorId, accessToken: Ref.make(accessToken) }));
    }

    // No service broker: the custodied token has no credentials service to ask.
    const tokens = await EffectEx.runPromise(connectionTokens(db, undefined));

    expect(tokens).toEqual(['gho_user']);
  });
});

describe('resolvePullRequestPreview', () => {
  let builder: EchoTestBuilder;

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
  });

  afterEach(async () => {
    await builder.close();
  });

  const link = {
    owner: 'DXOS',
    repo: 'dxos',
    kind: 'pull' as const,
    number: 1,
    url: 'https://github.com/DXOS/dxos/pull/1',
  };
  const pull = { id: 1, number: 1, title: 'One', state: 'closed', merged_at: '2026-10-02T10:00:00Z' };

  test('hovering brings the stored pull request up to date only where the space may be written', async () => {
    const { db, graph } = await builder.createDatabase();
    graph.registry.add([PullRequest.PullRequest]);
    const stored = db.add(PullRequest.make({ owner: 'dxos', repo: 'dxos', number: 1, title: 'One', state: 'open' }));
    await db.flush();

    const preview = await EffectEx.runPromise(resolvePullRequestPreview(link, pull, { db, canWrite: false }));
    expect(preview.state).toBe('merged');
    expect(stored.state).toBe('open');

    await EffectEx.runPromise(resolvePullRequestPreview(link, pull, { db, canWrite: true }));
    expect(stored.state).toBe('merged');
  });

  test.for([true, false])(
    'the preview carries the stored approval of the same head (writable: %s)',
    async (canWrite) => {
      const { db, graph } = await builder.createDatabase();
      graph.registry.add([PullRequest.PullRequest]);
      const sha = 'a'.repeat(40);
      const at = '2026-10-02T10:00:00Z';
      const stored = db.add(
        PullRequest.make({
          ...{ owner: 'dxos', repo: 'dxos', number: 1, title: 'One', state: 'open', headSha: sha },
          updatedAt: at,
          reviews: {
            headSha: sha,
            updatedAt: at,
            complete: true,
            verdicts: [{ login: 'ada', state: 'approved', at, commit: sha }],
          },
        }),
      );
      await db.flush();
      const open = { id: 1, number: 1, title: 'One', state: 'open', head: { ref: 'one', sha } };

      const approvalOf = async (pull: GitHubApi.GitHubPull) =>
        PullRequest.getApproval(await EffectEx.runPromise(resolvePullRequestPreview(link, pull, { db, canWrite })))
          ?.state;
      const before = JSON.stringify(stored);

      expect(await approvalOf({ ...open, updated_at: at })).toBe('approved');
      expect(await approvalOf({ ...open, updated_at: '2026-10-02T11:00:00Z' })).toBe('unconfirmed');
      const pushed = { ref: 'one', sha: 'b'.repeat(40) };
      expect(await approvalOf({ ...open, title: 'Two', head: pushed, updated_at: at })).toBe('outdated');
      expect(JSON.stringify(stored) === before).toBe(!canWrite);
    },
  );

  test('a reader may not write', () => {
    expect(roleCanWrite(SpaceMember_Role.READER)).toBe(false);
    expect(roleCanWrite(SpaceMember_Role.EDITOR)).toBe(true);
    expect(roleCanWrite(undefined)).toBe(true);
  });
});
