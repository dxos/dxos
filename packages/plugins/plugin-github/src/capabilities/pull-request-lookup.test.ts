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
      lookup(reference, (found) => found && seen.push(found.state)),
    );
    await vi.waitFor(() => expect(seen).toHaveLength(3));
    expect(reads).toEqual([[1, 2]]);
    stops.forEach((stop) => stop());
  });

  test('a mounted link follows a merge, and an unmounted one is no longer read', async ({ expect }) => {
    const { lookup, reads, merge } = setup(20);
    const seen: string[] = [];
    const stop = lookup(reference(1), (found) => found && seen.push(found.state));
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

  test('an answer is withdrawn once a read no longer gives it', async ({ expect }) => {
    let reachable = true;
    const lookup = createPullRequestLookup({
      collectMs: 5,
      intervalMs: 20,
      read: async (references) => (reachable ? references.map((reference) => ({ ...reference, state: 'open' })) : []),
    });
    const seen: (string | undefined)[] = [];
    const stop = lookup(reference(1), (found) => seen.push(found?.state));
    await vi.waitFor(() => expect(seen).toContain('open'));
    reachable = false;
    await vi.waitFor(() => expect(seen.at(-1)).toBeUndefined());
    stop();
  });

  test('a link that mounts on a fresh answer is read again when it expires', async ({ expect }) => {
    const { lookup, reads } = setup(100);
    let answer = () => {};
    const answered = new Promise<void>((resolve) => (answer = resolve));
    // Unmounted by its own answer, so the read ends with nothing mounted and nothing scheduled.
    const stop = lookup(reference(1), () => {
      stop();
      answer();
    });
    await answered;
    await vi.waitFor(() => expect(reads).toHaveLength(1));
    const stopAgain = lookup(reference(1), () => {});
    await vi.waitFor(() => expect(reads.length).toBeGreaterThan(1));
    stopAgain();
  });
});
