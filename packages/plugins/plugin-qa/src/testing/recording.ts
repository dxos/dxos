//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

const FRAME = { width: 640, height: 360 };
const COLORS = ['#1e3a5f', '#1f4d3a', '#4a2f5c', '#5c3a1e'];

/** How long each chapter of a drawn recording lasts. */
export const CHAPTER_MS = 1000;

const draw = (canvas: HTMLCanvasElement, chapters: readonly string[], progress: number) => {
  const context = canvas.getContext('2d');
  if (context) {
    const chapter = Math.min(chapters.length - 1, Math.floor(progress * chapters.length));
    context.fillStyle = COLORS[chapter % COLORS.length];
    context.fillRect(0, 0, FRAME.width, FRAME.height);
    context.fillStyle = '#fff';
    context.font = '32px sans-serif';
    context.fillText(`${chapter + 1}. ${chapters[chapter]}`, 40, FRAME.height / 2);
    context.fillRect(0, FRAME.height - 6, FRAME.width * progress, 6);
  }
};

const makeCanvas = () => Object.assign(document.createElement('canvas'), FRAME);

/** A still of the recording, `progress` of the way through. */
export const drawStill = (chapters: readonly string[], progress: number): string => {
  const canvas = makeCanvas();
  draw(canvas, chapters, progress);
  return canvas.toDataURL('image/png');
};

/** Records a canvas, so a story has a video to seek and the repository has no binary. */
export const recordVideo = (chapters: readonly string[]) =>
  Effect.callback<string>((resume) => {
    const canvas = makeCanvas();
    draw(canvas, chapters, 0);
    const recorder = new MediaRecorder(canvas.captureStream(20));
    const chunks: Blob[] = [];
    const started = performance.now();
    const timer = setInterval(() => {
      const progress = (performance.now() - started) / (chapters.length * CHAPTER_MS);
      if (progress >= 1) {
        clearInterval(timer);
        recorder.stop();
      } else {
        draw(canvas, chapters, progress);
      }
    }, 40);
    recorder.ondataavailable = ({ data }) => chunks.push(data);
    recorder.onstop = () => resume(Effect.succeed(URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType }))));
    recorder.start();
    return Effect.sync(() => clearInterval(timer));
  });
