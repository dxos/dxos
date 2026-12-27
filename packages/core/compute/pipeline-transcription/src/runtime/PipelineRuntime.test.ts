//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { describe, test } from 'vitest';

import * as EffectEx from '@dxos/effect/EffectEx';

import { makeCorrectionStage, makeSummarizationStage } from '../stages/index.ts';
import { SAMPLE_MEETING, scriptedSource } from '../testing/index.ts';
import { type Stage } from '../types/index.ts';
import { captureCommit } from './dispatch.ts';
import { PipelineRuntime, type TelemetryEvent } from './PipelineRuntime.ts';

describe('PipelineRuntime', () => {
  test('runs correction per utterance and summarizes on silence', async ({ expect }) => {
    const { commit, annotations } = captureCommit();
    await EffectEx.runPromise(
      PipelineRuntime.run({
        source: scriptedSource(SAMPLE_MEETING),
        stages: [makeCorrectionStage(), makeSummarizationStage()],
        commit,
      }),
    );

    expect(annotations).toContainEqual({
      _tag: 'correction',
      utterance: 'scripted-0',
      text: 'So i think we should ship munich on friday.',
    });
    expect(annotations).toContainEqual(expect.objectContaining({ _tag: 'outline', through: 'scripted-2' }));
  });

  test('honours disabled stage config', async ({ expect }) => {
    const { commit, annotations } = captureCommit();
    await EffectEx.runPromise(
      PipelineRuntime.run({
        source: scriptedSource(SAMPLE_MEETING),
        stages: [makeCorrectionStage()],
        configs: [{ id: 'correct', enabled: false }],
        commit,
      }),
    );
    expect(annotations).toHaveLength(0);
  });

  test('latest-wins coalesces stale work under load without interrupting', async ({ expect }) => {
    const telemetry: TelemetryEvent[] = [];
    // A slow stage over three synchronously-delivered utterances: sliding overflow replaces stale queued
    // work with the latest (rather than interrupting the in-flight run), so fewer than three runs
    // commit and every reported outcome is a clean commit (no interrupt/error signal).
    const slow: Stage<{ window: any[] }> = {
      id: 'slow',
      trigger: 'per-utterance',
      concurrency: 'latest-wins',
      run: () => Effect.sleep('50 millis').pipe(Effect.as([])),
    };
    const { commit } = captureCommit();
    const source = scriptedSource([{ text: 'one' }, { text: 'two' }, { text: 'three' }], { silence: false });
    await EffectEx.runPromise(
      PipelineRuntime.run({ source, stages: [slow], commit, onTelemetry: (event) => telemetry.push(event) }),
    );
    const committed = telemetry.filter((event) => event.outcome === 'committed');
    expect(committed.length).toBeGreaterThan(0);
    expect(committed.length).toBeLessThan(3);
    expect(telemetry.every((event) => event.outcome === 'committed')).toBe(true);
  });
});
