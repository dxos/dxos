//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { GITHUB_API, type GitHubService, makeGitHubService } from './github.ts';

const size = { orgs: 4, users: 12, repositories: 60, issues: 400 };

const send = (service: GitHubService, path: string, headers: Record<string, string> = {}): Promise<Response> =>
  service.fetch(new Request(`${GITHUB_API}/${path}`, { headers }));

const statusOf = async (service: GitHubService, path: string): Promise<number> => (await send(service, path)).status;

describe('the GitHub of the tests', () => {
  test('refuses what the live service refuses', async ({ expect }) => {
    const service = makeGitHubService(size);
    for (const path of [
      'search/repositories',
      'search/repositories?q=',
      'search/repositories?q=nosuch:1',
      'search/repositories?q=stars:many',
      'search/repositories?q=graph OR sync',
      'search/repositories?q=language:"Go',
      'search/repositories?q=graph&sort=name',
      'search/repositories?q=graph&order=up',
      'search/repositories?q=graph&per_page=101',
      'search/repositories?q=graph&page=0',
      'search/repositories?q=graph&per_page=100&page=11',
      'search/repositories?q=user:nobody',
      'search/issues?q=graph',
      'search/issues?q=is:issue state:merged',
      'search/users?q=type:robot',
    ]) {
      expect(await statusOf(service, path), path).toBe(422);
    }
    expect(await statusOf(service, 'search/repositories?q=graph&nosuch=1')).toBe(400);
    for (const path of ['nosuch', 'users/nobody', 'users/nobody/repos', 'orgs/user-1', 'repos/org-0/nosuch']) {
      expect(await statusOf(service, path), path).toBe(404);
    }
  });

  test('a search matches whole words in any case, and leaves out forks unless asked', async ({ expect }) => {
    const service = makeGitHubService(size);
    const count = async (q: string): Promise<number> =>
      (await (await send(service, `search/repositories?q=${encodeURIComponent(q)}`)).json()).total_count;
    expect(await count('GRAPH in:name')).toBe(await count('graph in:name'));
    expect(await count('grap in:name')).toBe(0);
    expect(await count('fork:true stars:>=0')).toBe(60);
    expect(await count('stars:>=0')).toBeLessThan(60);
    expect(await count('stars:10..20')).toBe((await count('stars:>=10')) - (await count('stars:>20')));
    expect(await count('-language:Go stars:>=0')).toBe((await count('stars:>=0')) - (await count('language:go')));
  });

  test('pages are named by the Link header, up to the cap', async ({ expect }) => {
    const service = makeGitHubService(size, { maxResults: 60 });
    const first = await send(service, 'search/issues?q=is:issue&per_page=20');
    expect(first.headers.get('link')).toContain('page=2>; rel="next"');
    expect(first.headers.get('link')).toContain('page=3>; rel="last"');
    const last = await send(service, 'search/issues?q=is:issue&per_page=20&page=3');
    expect(last.headers.get('link')).toBeNull();
    const body = await last.json();
    expect(body.items).toHaveLength(20);
    expect(body.total_count).toBe(300);
  });

  test('a token is asked for when the service has one', async ({ expect }) => {
    const service = makeGitHubService(size, { token: 'not-a-real-token' });
    expect(await statusOf(service, 'user/repos')).toBe(401);
    const answered = await send(service, 'user/repos', { authorization: 'Bearer not-a-real-token' });
    expect(answered.status).toBe(200);
  });
});
