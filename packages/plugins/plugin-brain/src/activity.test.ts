//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as TestClock from 'effect/testing/TestClock';
import { expect } from 'vitest';

import { documentBlocks } from '@dxos/pipeline-conversation';

import { type Activity, makeActivityMonitor } from './activity.ts';

const setup = Effect.gen(function* () {
  const runs: Activity[] = [];
  const service = { down: false };
  const monitor = yield* makeActivityMonitor({
    blocksOf: documentBlocks,
    run: (activity) =>
      Effect.suspend(() => {
        runs.push(activity);
        return service.down ? Effect.fail('down') : Effect.void;
      }),
  });
  let text = new String('One.\n\nTwo.');
  return {
    runs,
    service,
    monitor,
    type: (next: string) => {
      const before = text;
      text = new String(next);
      monitor.change(before, text);
    },
    receive: (next: string) => {
      text = new String(next);
    },
  };
});

describe('makeActivityMonitor', () => {
  it.effect('runs once the writer pauses, with what the edits made and removed', () =>
    Effect.gen(function* () {
      const { runs, type } = yield* setup;
      type('One.\n\nTwo');
      yield* TestClock.adjust('4 seconds');
      type('One.\n\nThree.');
      yield* TestClock.adjust('4 seconds');
      expect(runs).toEqual([]);
      yield* TestClock.adjust('1 second');
      expect(runs).toEqual([{ edited: ['Three.'], removed: ['Two.'] }]);
    }),
  );

  it.effect('runs at most twice for a minute of writing with pauses', () =>
    Effect.gen(function* () {
      const { runs, type } = yield* setup;
      for (let index = 0; index < 10; index++) {
        type(`One.\n\nTwo ${index}.`);
        yield* TestClock.adjust('6 seconds');
      }
      expect(runs).toHaveLength(2);
    }),
  );

  it.effect('leaves out what arrived from elsewhere', () =>
    Effect.gen(function* () {
      const { runs, type, receive } = yield* setup;
      receive('Theirs.\n\nTwo.');
      yield* TestClock.adjust('1 minute');
      expect(runs).toEqual([]);
      type('Theirs.\n\nMine.');
      receive('Theirs again.\n\nMine.');
      type('Theirs again.\n\nMine too.');
      yield* TestClock.adjust('5 seconds');
      expect(runs).toEqual([{ edited: ['Mine.', 'Mine too.'], removed: ['Two.', 'Mine.'] }]);
    }),
  );

  it.effect('an edit that changes no paragraph runs nothing', () =>
    Effect.gen(function* () {
      const { runs, type } = yield* setup;
      type('One.\n\n\nTwo.');
      yield* TestClock.adjust('5 seconds');
      expect(runs).toEqual([]);
    }),
  );

  it.effect('what a failed run was given is given to the next run, and to no run after it', () =>
    Effect.gen(function* () {
      const { runs, service, type, monitor } = yield* setup;
      service.down = true;
      type('One.');
      yield* TestClock.adjust('5 seconds');
      expect(runs).toEqual([{ edited: [], removed: ['Two.'] }]);
      service.down = false;
      type('One.\n\nThree.');
      yield* TestClock.adjust('1 minute');
      expect(runs.slice(1)).toEqual([{ edited: ['Three.'], removed: ['Two.'] }]);
      monitor.close();
      yield* TestClock.adjust('1 minute');
      expect(runs).toHaveLength(2);
    }),
  );

  it.effect('closing gives a failed run its activity again', () =>
    Effect.gen(function* () {
      const { runs, service, type, monitor } = yield* setup;
      service.down = true;
      type('One.');
      yield* TestClock.adjust('5 seconds');
      service.down = false;
      monitor.close();
      yield* TestClock.adjust('1 minute');
      expect(runs).toEqual([
        { edited: [], removed: ['Two.'] },
        { edited: [], removed: ['Two.'] },
      ]);
    }),
  );

  it.effect('closing runs what is pending, once', () =>
    Effect.gen(function* () {
      const { runs, type, monitor } = yield* setup;
      type('One.');
      monitor.close();
      yield* TestClock.adjust('1 minute');
      expect(runs).toEqual([{ edited: [], removed: ['Two.'] }]);
    }),
  );
});
