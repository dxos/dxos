//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { buildArchive, histogram } from '@dxos/app-toolkit/testing';
import * as EffectEx from '@dxos/effect/EffectEx';

import * as FollowUpsSpace from './FollowUpsSpace.ts';

describe('Follow-ups template', () => {
  test(
    'builds an archive with the inbox, an empty task list and an empty funnel',
    { timeout: 120_000 },
    async ({ expect }) => {
      const { json } = await EffectEx.runPromise(buildArchive(FollowUpsSpace.make()));
      const counts = histogram(json);
      const countOf = (typename: string) =>
        Object.entries(counts)
          .filter(([type]) => type.includes(typename))
          .reduce((total, [, count]) => total + count, 0);

      expect(countOf('type.mailbox')).toBe(1);
      expect(countOf('type.message')).toBe(FollowUpsSpace.EMAIL_SEEDS.length);
      expect(countOf('type.taskSet')).toBe(1);
      // `type.task` also matches the task set, so equal counts mean the set holds no tasks.
      expect(countOf('type.task')).toBe(countOf('type.taskSet'));
      expect(countOf('type.kanban')).toBe(1);
    },
  );
});
