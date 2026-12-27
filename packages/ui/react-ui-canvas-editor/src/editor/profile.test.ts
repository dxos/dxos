//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { config2d } from '../dimensions/index.ts';
import { FULL_PROFILE, profileConfig } from './profile.ts';

describe('profileConfig', () => {
  test('a profile that lists no tools keeps the config as it is', () => {
    expect(profileConfig(config2d, FULL_PROFILE)).toBe(config2d);
  });

  test("a profile's tools are the only ones left, in the config's order", () => {
    const narrowed = profileConfig(config2d, { tools: ['node:ellipse', 'select', 'node:rect', 'node:missing'] });
    expect(narrowed.tools.map((tool) => tool.id)).toEqual(['select', 'node:rect', 'node:ellipse']);
  });
});
