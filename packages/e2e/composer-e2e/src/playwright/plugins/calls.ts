//
// Copyright 2026 DXOS.org
//

import { type Page } from '@playwright/test';

const PLUGIN_ID = 'org.dxos.plugin.calls';

/** What a page's DOM and media elements say about its call. */
export type CallSnapshot = {
  /** The text of the toast a failed join raises, while it shows. */
  joinError?: string;
  inCall: boolean;
  /** The name on each remote participant's tile. */
  remotes: string[];
  /** Whether a remote tile's video decoded new frames between two samples. */
  videoPlaying: boolean;
  /** Whether a live remote audio track carries a signal, and not only silence. */
  audioArrives: boolean;
  /** Whether an element that carries such a signal also plays it, which a rejected `play()` leaves it not doing. */
  audioHeard: boolean;
};

export const Calls = {
  /** The call buttons, by testid. */
  START: 'thread.channel.call',
  MICROPHONE: 'call.toolbar.microphone',
  CAMERA: 'call.toolbar.camera',
  LEAVE: 'call.toolbar.leave',

  PLUGIN_ID,

  /** Turns the plugin on, since it is off outside a dev environment; runs in the page and answers what was refused. */
  enable: async (ids: string[]): Promise<unknown> => {
    const result = await globalThis.composer?.invoke?.('org.dxos.operation.registry.enablePlugins', { ids });
    return typeof result === 'object' && result !== null && 'rejected' in result ? result.rejected : result;
  },

  /**
   * Starts the call and waits until it has connected. The UI says so at once, whereas the app asks calls-service for the
   * room's meeting a second time only after RealtimeKit has let it in.
   */
  start: async (page: Page): Promise<void> => {
    const answered = (method: string, path: RegExp) =>
      page.waitForResponse(
        (response) =>
          response.request().method() === method && response.ok() && path.test(new URL(response.url()).pathname),
        { timeout: 60_000 },
      );
    const connected = answered('POST', /\/realtimekit\/meetings\/[^/]+\/participants$/).then(() =>
      answered('GET', /\/realtimekit\/meetings$/),
    );
    await Promise.all([connected, page.getByTestId(Calls.START).click()]);
  },

  /** Reads the call off the page it runs in, so it closes over nothing and serves Playwright and WebDriver pages alike. */
  read: async (): Promise<CallSnapshot> => {
    const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    const byTestId = (id: string) => [...document.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)];

    const videos = byTestId('calls.participant.remote').flatMap((tile) => [...tile.querySelectorAll('video')]);
    const before = videos.map((video) => video.currentTime);

    let audioArrives = false;
    let audioHeard = false;
    const context = new AudioContext();
    try {
      const sources = byTestId('calls.audio').flatMap((audio) => {
        if (!(audio instanceof HTMLAudioElement)) {
          return [];
        }
        const stream = audio.srcObject;
        if (!(stream instanceof MediaStream) || !stream.getAudioTracks().some((track) => track.readyState === 'live')) {
          return [];
        }
        const analyser = context.createAnalyser();
        context.createMediaStreamSource(stream).connect(analyser);
        return [{ audio, analyser }];
      });
      // Chromium's fake microphone beeps once a second, so one reading can fall in a gap.
      const end = Date.now() + 1_500;
      do {
        await wait(50);
        const sounding = sources.filter(({ analyser }) => {
          const samples = new Float32Array(analyser.fftSize);
          analyser.getFloatTimeDomainData(samples);
          return samples.some((sample) => Math.abs(sample) > 0.01);
        });
        audioArrives ||= sounding.length > 0;
        audioHeard ||= sounding.some(({ audio }) => !audio.paused && !audio.muted && audio.volume > 0);
      } while (!audioHeard && Date.now() < end);
    } finally {
      await context.close();
    }
    await wait(500);

    return {
      joinError: document.querySelector<HTMLElement>('[data-testid$=".join-failed"]')?.innerText,
      inCall: byTestId('call.toolbar.leave').length > 0,
      remotes: byTestId('calls.participant.remote').map(
        (tile) => tile.querySelector<HTMLElement>('[data-testid="calls.participant.name"]')?.innerText ?? '',
      ),
      videoPlaying: videos.some((video, index) => video.videoWidth > 0 && video.currentTime > before[index]),
      audioArrives,
      audioHeard,
    };
  },

  /** One word for how far a call with `peer` got, so a poll that times out says where it stopped. */
  describe: ({ inCall, remotes, videoPlaying, audioArrives, audioHeard }: CallSnapshot, peer: string): string => {
    if (!inCall) {
      return 'not in the call';
    }
    if (remotes.length !== 1 || remotes[0] !== peer) {
      return `in the call with [${remotes.join(', ')}], not only ${peer}`;
    }
    if (!videoPlaying) {
      return `sees ${peer}, no video arrives`;
    }
    if (!audioHeard) {
      return `sees ${peer}, ${audioArrives ? 'sound arrives but does not play' : 'no sound arrives'}`;
    }
    return `sees and hears ${peer}`;
  },
};
