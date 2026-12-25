//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { getLinkMenuItems } from './link-menu.ts';

const OPTION = { uri: 'echo:///AAAAAAAA', label: 'Q4 roadmap', icon: 'ph--note--regular', iconHue: 'nope' };

describe('getLinkMenuItems', () => {
  test('offers what the search finds', async () => {
    const queries: string[] = [];
    const items = await getLinkMenuItems(' Q4 ', async (text) => {
      queries.push(text);
      return [OPTION];
    });
    expect(queries).toEqual(['Q4']);
    expect(items).toMatchObject([{ id: OPTION.uri, label: OPTION.label, icon: OPTION.icon, iconHue: undefined }]);
  });

  test('a number is a reply, not a search', async () => {
    expect(await getLinkMenuItems('1', async () => [OPTION])).toEqual([]);
  });

  test('a superseded search offers nothing', async () => {
    expect(await getLinkMenuItems('Q4', async () => undefined)).toEqual([]);
  });
});
