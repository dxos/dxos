//
// Copyright 2026 DXOS.org
//

import { type Mock, describe, test, vi } from 'vitest';

import type * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import { type Database } from '@dxos/echo';
import { SpaceId } from '@dxos/keys';
import { EdgeStatus_ConnectionState } from '@dxos/protocols/buf/dxos/client/services_pb';

import { createReplicationMonitors, isReplicationOnline } from './replication-monitors.ts';

describe('createReplicationMonitors', () => {
  const setup = () => {
    const removed: Mock = vi.fn();
    const register = vi.fn((): AppCapabilities.ProgressMonitor => ({
      advance: vi.fn(),
      set: vi.fn(),
      total: vi.fn(),
      phase: vi.fn(),
      plan: vi.fn(),
      estimate: vi.fn(),
      note: vi.fn(),
      done: vi.fn(),
      fail: vi.fn(),
      remove: removed,
    }));
    const spaceId = SpaceId.random();
    return { monitors: createReplicationMonitors({ register }), register, removed, spaceId };
  };

  test('going offline removes a running monitor, and coming back restores it', ({ expect }) => {
    const { monitors, register, removed, spaceId } = setup();
    monitors.update(spaceId, 'Notes', backlog(3));
    expect(register).toHaveBeenCalledTimes(1);

    monitors.setOnline(false);
    expect(removed).toHaveBeenCalledTimes(1);
    expect(monitors.needsRead(spaceId)).toBe(false);

    monitors.setOnline(true);
    expect(register).toHaveBeenCalledTimes(2);
    expect(monitors.needsRead(spaceId)).toBe(true);
  });

  test('a backlog reported while offline shows only once online', ({ expect }) => {
    const { monitors, register, spaceId } = setup();
    monitors.setOnline(false);
    monitors.update(spaceId, 'Notes', backlog(3));
    expect(register).not.toHaveBeenCalled();

    monitors.setOnline(true);
    expect(register).toHaveBeenCalledTimes(1);
  });

  test('a removed space does not return when the connection does', ({ expect }) => {
    const { monitors, register, spaceId } = setup();
    monitors.update(spaceId, 'Notes', backlog(3));
    monitors.setOnline(false);
    monitors.remove(spaceId);
    monitors.setOnline(true);
    expect(register).toHaveBeenCalledTimes(1);
  });

  test('a failed read hides the monitor but is retried, and the next answer shows it again', ({ expect }) => {
    const { monitors, register, removed, spaceId } = setup();
    monitors.update(spaceId, 'Notes', backlog(3));
    monitors.markUnknown(spaceId);
    expect(removed).toHaveBeenCalledTimes(1);
    expect(monitors.needsRead(spaceId)).toBe(true);

    monitors.update(spaceId, 'Notes', backlog(2));
    expect(register).toHaveBeenCalledTimes(2);

    monitors.markUnknown(spaceId);
    monitors.update(spaceId, 'Notes', backlog(0));
    expect(monitors.needsRead(spaceId)).toBe(false);
  });

  test('a backlog no read has confirmed is not shown when the connection returns', ({ expect }) => {
    const { monitors, register, spaceId } = setup();
    monitors.update(spaceId, 'Notes', backlog(3));
    monitors.markUnknown(spaceId);
    monitors.setOnline(false);
    expect(monitors.needsRead(spaceId)).toBe(false);
    monitors.setOnline(true);
    expect(register).toHaveBeenCalledTimes(1);
    expect(monitors.needsRead(spaceId)).toBe(true);
  });
});

describe('isReplicationOnline', () => {
  test('only a reported disconnection is offline', ({ expect }) => {
    expect(isReplicationOnline(undefined)).toBe(true);
    expect(isReplicationOnline({ state: EdgeStatus_ConnectionState.CONNECTED })).toBe(true);
    expect(isReplicationOnline({ state: EdgeStatus_ConnectionState.NOT_CONNECTED })).toBe(false);
  });
});

const backlog = (unsyncedDocumentCount: number): Database.SyncState => ({
  localDocumentCount: 0,
  remoteDocumentCount: 0,
  totalDocumentCount: 10,
  unsyncedDocumentCount,
  blocksToPull: '0',
  blocksToPush: '0',
  totalBlocks: '0',
});
