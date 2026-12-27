//
// Copyright 2026 DXOS.org
//
// @vitest-environment happy-dom

import { renderHook, waitFor } from '@testing-library/react';
import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Atom from 'effect/reactivity/Atom';
import * as Stream from 'effect/Stream';
import { describe, expect, test } from 'vitest';

import * as Process from '@dxos/compute/Process';
import { SpaceId } from '@dxos/keys';

import { useRemoteProcessRefresh } from './useRemoteProcessRefresh.ts';

describe('useRemoteProcessRefresh', () => {
  // The panel's process tree learns of a process on EDGE only when the space is listed; nothing else lists it for a
  // process another service started (calls-service's meeting participant).
  test('lists the shown space at once and again while it stays shown', async () => {
    const space = SpaceId.random();
    const { manager, listed } = makeManager();
    const { unmount } = renderHook(() => useRemoteProcessRefresh(manager, space, Duration.millis(10)));

    await waitFor(() => expect(listed.length).toBeGreaterThanOrEqual(3));
    expect(new Set(listed)).toEqual(new Set([space]));

    unmount();
    const count = listed.length;
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(listed.length).toBe(count);
  });

  test('keeps refreshing after a list fails', async () => {
    const space = SpaceId.random();
    const { manager, listed } = makeManager({ failFirst: true });
    const { unmount } = renderHook(() => useRemoteProcessRefresh(manager, space, Duration.millis(10)));

    await waitFor(() => expect(listed.length).toBeGreaterThanOrEqual(2));
    unmount();
  });
});

/** A manager that records the spaces it is asked to list. */
const makeManager = ({ failFirst = false }: { failFirst?: boolean } = {}) => {
  const listed: (string | undefined)[] = [];
  const unused = () => Effect.die('not used');
  const manager: Process.Manager = {
    current: unused(),
    processTree: Effect.succeed([]),
    processTreeAtom: Atom.make(() => []),
    list: (filter) =>
      Effect.suspend(() => {
        listed.push(filter?.space);
        return failFirst && listed.length === 1 ? Effect.die(new Error('host unreachable')) : Effect.succeed([]);
      }),
    subscribeToTraceMessages: () => Stream.empty,
    spawn: unused,
    handles: unused,
    attach: unused,
    grant: unused,
  };
  return { manager, listed };
};
