//
// Copyright 2026 DXOS.org
//

import { afterEach, beforeEach, describe, test, vi } from 'vitest';

import { Obj } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import { PullRequest } from '@dxos/types';
import { type AnchorTarget } from '@dxos/ui-editor';

import { createPullRequestLinkWatcher } from './markdown-extension.ts';

const MERGED_ICON = 'ph--git-merge--regular';
const OPEN_COLOUR = /green/;

describe('pull request pill', () => {
  let builder: EchoTestBuilder;

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
  });

  afterEach(async () => {
    await builder.close();
  });

  const setup = async () => {
    const { db, graph } = await builder.createDatabase();
    graph.registry.add([PullRequest.PullRequest]);
    const store = (props: Partial<Obj.MakeProps<typeof PullRequest.PullRequest>> = {}) =>
      db.add(PullRequest.make({ owner: 'dxos', repo: 'dxos', number: 1, title: 'One', state: 'open', ...props }));
    /** What a mounted chip for `owner/dxos#1` shows, following the watcher as the editor does. */
    const mount = (owner = 'dxos') => {
      const pill: { current: AnchorTarget } = { current: {} };
      const stop = createPullRequestLinkWatcher(db)({ owner, repo: 'dxos', number: 1 }, (target) => {
        pill.current = target;
      });
      return { pill, stop };
    };
    return { db, store, mount };
  };

  test('a merge reaches a mounted pill', async ({ expect }) => {
    const { db, store, mount } = await setup();
    const pullRequest = store();
    await db.flush();
    const { pill, stop } = mount();
    Obj.update(pullRequest, (pullRequest) => {
      pullRequest.state = 'merged';
    });
    await vi.waitFor(() => expect(pill.current.icon).toBe(MERGED_ICON));
    stop();
  });

  test('a link written in another letter case shows the stored state', async ({ expect }) => {
    const { db, store, mount } = await setup();
    store({ state: 'merged' });
    await db.flush();
    const { pill, stop } = mount('DXOS');
    await vi.waitFor(() => expect(pill.current.icon).toBe(MERGED_ICON));
    stop();
  });

  test('of several stored objects the one GitHub updated last is shown', async ({ expect }) => {
    const { db, store, mount } = await setup();
    const states = ['open', 'merged', 'open'] as const;
    states.forEach((state) =>
      store({ state, updatedAt: state === 'merged' ? '2026-10-03T00:00:00Z' : '2026-10-01T00:00:00Z' }),
    );
    await db.flush();
    const { pill, stop } = mount();
    await vi.waitFor(() => expect(pill.current.icon).toBe(MERGED_ICON));
    stop();
  });

  test('a pull request nobody has read does not claim to be open', async ({ expect }) => {
    const { mount } = await setup();
    const { pill, stop } = mount();
    expect(pill.current.iconClassNames).not.toMatch(OPEN_COLOUR);
    stop();
  });
});
