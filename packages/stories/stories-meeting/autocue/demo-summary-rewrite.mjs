//
// Copyright 2026 DXOS.org
//

/**
 * Four people review a launch while the Meeting notes routine keeps an outline of the call. The transcript is on the
 * left, the call in the middle, the outline on the right. The model reads the recent lines interleaved with the outlines it wrote after them, and answers with the whole outline.
 *
 * The call is simulated, as the story's legend says: the speakers are rendered tracks, and their lines arrive as the
 * call's transcription. The model that writes the outline is the real one, on EDGE preview, so its wording differs
 * from take to take.
 *
 * @title A live outline of a call, rewritten by the model after every line
 * @mdl packages/plugins/plugin-meeting/PLUGIN.mdl test QA-17
 * @app storybook-react via `VITE_DX_DISABLE_ANIMATIONS=true moon run storybook-react:serve-nodeps -- --port=9012`
 * @template Alien Labs
 * @driver `--url 'http://localhost:9012/iframe.html?id=stories-stories-meeting-demos-summary--rewrite-real-model&viewMode=story' --ready '[data-testid="product-demo.control"][data-status="ready"]' --ready-timeout 240000`
 *
 * The speakers' tracks are the hosted ones the story's `tracks.json` names.
 */

import { makeSteps } from './summary-steps.mjs';

export const steps = makeSteps({
  label: 'rewritten on every batch',
  how: 'the model rewrites the whole outline on every batch of lines',
});
