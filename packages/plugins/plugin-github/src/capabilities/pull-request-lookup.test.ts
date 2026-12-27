//
// Copyright 2026 DXOS.org
//

import { describe, test, vi } from 'vitest';

import { type PullRequestReference } from '../github-link.ts';
import { type LookedUpPullRequest, createPullRequestLookup } from './pull-request-lookup.ts';

const reference = (number: number, owner = 'dxos'): PullRequestReference => ({ owner, repo: 'dxos', number });

describe('createPullRequestLookup', () => {
  const setup = (intervalMs = 60_000) => {
    const reads: number[][] = [];
    let state: LookedUpPullRequest['state'] = 'open';
    const lookup = createPullRequestLookup({
      collectMs: 5,
      intervalMs,
      read: async (references) => {
        reads.push(references.map(({ number }) => number));
        return references.map((reference) => ({ ...reference, state }));
      },
    });
    return { lookup, reads, merge: () => (state = 'merged') };
  };

  test('the links of a page share one read, and one written twice is read once', async ({ expect }) => {
    const { lookup, reads } = setup();
    const seen: string[] = [];
    const stops = [reference(1), reference(2), reference(1, 'DXOS')].map((reference) =>
      lookup(reference, ({ state }) => seen.push(state)),
    );
    await vi.waitFor(() => expect(seen).toHaveLength(3));
    expect(reads).toEqual([[1, 2]]);
    stops.forEach((stop) => stop());
  });

  test('a mounted link follows a merge, and an unmounted one is no longer read', async ({ expect }) => {
    const { lookup, reads, merge } = setup(20);
    const seen: string[] = [];
    const stop = lookup(reference(1), ({ state }) => seen.push(state));
    await vi.waitFor(() => expect(seen).toContain('open'));
    merge();
    await vi.waitFor(() => expect(seen).toContain('merged'));
    stop();

    const later = reads.length;
    const stopOther = lookup(reference(2), () => {});
    // The read in flight when the link went may still name it; the ones after it do not.
    await vi.waitFor(() => expect(reads.slice(later + 1).length).toBeGreaterThan(1));
    expect(reads.slice(later + 1).flat()).not.toContain(1);
    stopOther();
  });
});
