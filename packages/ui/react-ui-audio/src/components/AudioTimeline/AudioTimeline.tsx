//
// Copyright 2026 DXOS.org
//

import React, { useEffect, useRef } from 'react';
import { useResizeDetector } from 'react-resize-detector';

import type * as Util from '@dxos/react-ui/Util';
import { mx } from '@dxos/ui-theme';

const BAR_WIDTH = 2;

/** Pixels from one bar to the next. */
const BAR_PITCH = 6;

/** Levels in dBFS drawn as a dot and as a full-height bar; speech peaks sit between them. */
const FLOOR_DB = -50;
const CEILING_DB = -10;

/** A peak amplitude (0..1) as a fraction of the full bar height. */
const toLevel = (peak: number): number => {
  const db = 20 * Math.log10(peak || 1e-6);
  return Math.max(0, Math.min(1, (db - FLOOR_DB) / (CEILING_DB - FLOOR_DB)));
};

export type AudioTimelineProps = Util.ThemedClassName<{
  /** The audio to draw; without one the timeline is a row of dots. */
  track?: MediaStreamTrack;
  /** Milliseconds of audio per bar. */
  interval?: number;
}>;

/**
 * Loudness over time: one bar per interval, the present at the end edge and the past scrolling away from it, with
 * silence as dots. Drawn in the text color. Unlike `Oscilloscope`, which shows the signal at one moment.
 */
export const AudioTimeline = ({ classNames, track, interval = 80 }: AudioTimelineProps) => {
  const { ref: containerRef, width = 0, height = 0 } = useResizeDetector<HTMLDivElement>();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  /** Levels (0..1), newest first; kept across a resize. */
  const levelsRef = useRef<number[]>([]);
  useEffect(() => {
    levelsRef.current = [];
  }, [track, interval]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const graphics = canvas?.getContext('2d');
    if (!canvas || !graphics || width === 0 || height === 0) {
      return;
    }

    const scale = window.devicePixelRatio;
    canvas.width = width * scale;
    canvas.height = height * scale;
    graphics.scale(scale, scale);

    const count = Math.ceil(width / BAR_PITCH) + 1;
    const draw = (offset: number) => {
      graphics.clearRect(0, 0, width, height);
      graphics.fillStyle = getComputedStyle(canvas).color;
      for (let index = 0; index < count; index++) {
        const barHeight = Math.max(BAR_WIDTH, (levelsRef.current[index] ?? 0) * height);
        const x = width - BAR_WIDTH - (index + offset) * BAR_PITCH;
        graphics.beginPath();
        graphics.roundRect(x, (height - barHeight) / 2, BAR_WIDTH, barHeight, BAR_WIDTH / 2);
        graphics.fill();
      }
    };

    if (!track) {
      draw(0);
      return;
    }

    const context = new AudioContext();
    const analyser = context.createAnalyser();
    const samples = new Float32Array(analyser.fftSize);
    context.createMediaStreamSource(new MediaStream([track])).connect(analyser);

    let peak = 0;
    let barStart = performance.now();
    let frame = requestAnimationFrame(function update(now) {
      analyser.getFloatTimeDomainData(samples);
      peak = samples.reduce((max, sample) => Math.max(max, Math.abs(sample)), peak);
      // A hidden page gets no frames, so several bars can be due at once.
      const due = Math.min(count, Math.floor((now - barStart) / interval));
      if (due > 0) {
        levelsRef.current = [...Array.from({ length: due }, () => toLevel(peak)), ...levelsRef.current].slice(0, count);
        barStart = now - ((now - barStart) % interval);
        peak = 0;
      }
      draw(Math.max(0, now - barStart) / interval);
      frame = requestAnimationFrame(update);
    });

    return () => {
      cancelAnimationFrame(frame);
      void context.close();
    };
  }, [track, interval, width, height]);

  return (
    <div ref={containerRef} role='none' className={mx('overflow-hidden text-fg-muted', classNames)}>
      <canvas ref={canvasRef} style={{ width, height }} />
    </div>
  );
};
