//
// Copyright 2026 DXOS.org
//

/**
 * A real RealtimeKit call on EDGE preview in which the other participants are guests played from the page: Astrid and
 * Kofi are speaker processes on the page's one client, each joins the room through calls-service as a guest of the
 * user's identity under a participant id and name of its own, and each publishes a pre-rendered track as camera and
 * microphone. The call is on the right; on the left the meeting's
 * transcript fills with what RealtimeKit's transcription heard them say.
 *
 * Nothing is faked: the legend reads `Call: real`, and no line names Kai, so the model is never asked.
 *
 * @title Scripted speakers join a real call as guests
 * @mdl packages/plugins/plugin-meeting/PLUGIN.mdl test QA-12
 * @app storybook-react via `VITE_DX_DISABLE_ANIMATIONS=true moon run storybook-react:serve-nodeps -- --port=9012`
 * @template Revenue call (the story's own: one meeting)
 * @driver `--url 'http://localhost:9012/iframe.html?id=stories-stories-meeting-demos-speakers--default&viewMode=story' --ready '[data-testid="product-demo.control"]' --ready-timeout 180000 --chromium-args --autoplay-policy=no-user-gesture-required,--use-fake-ui-for-media-stream,--use-fake-device-for-media-stream`
 *
 * Needs a network and an EDGE preview that serves `/calls/realtimekit/*` and the `test+*@dxos.org` account hatch. The
 * speakers' tracks are the story's own (`autocue/product-demo-tracks.mjs speakers`): the call's first four lines. The
 * transcript is whatever the service heard, so the flow counts lines rather than reading them.
 */

const CONTROL = '[data-testid="product-demo.control"]';
const MEETING = '[data-testid="product-demo.meeting"]';
const CALL = '[data-testid="product-demo.artifact"]';
// The meeting opens on its notes; the transcript is the second of its views.
const TRANSCRIPT_VIEW = `${MEETING} [data-testid="meeting.tab.transcript"]`;
const SOURCE = 'from plugin-meeting/PLUGIN.mdl';
// A row of the call simulator whose speaker has joined the call.
const SPEAKER_IN_CALL =
  '[data-testid="product-demo.speaker"][data-status="live"], [data-testid="product-demo.speaker"][data-status="speaking"]';
const SPEAKERS = ['Astrid Holm', 'Kofi Mensah'];
/** Each transcript row starts with its offset into the meeting. */
const ROW_TIME = /^\d\d:\d\d:\d\d$/;

const rows = (page) => page.locator(MEETING).getByText(ROW_TIME).count();

/** Waits for the control to reach `status`, and fails at once if the story has failed instead. */
const reaches = async (page, status, timeout) => {
  const reached = await page
    .locator(`${CONTROL}[data-status="${status}"], ${CONTROL}[data-status="failed"]`)
    .first()
    .waitFor({ state: 'visible', timeout })
    .then(() => page.locator(CONTROL).getAttribute('data-status'));
  if (reached !== status) {
    throw new Error(`the story is ${reached}, not ${status}`);
  }
};

/** Whether the call has been played: a replay on the same page then skips seeding it and pressing Play. */
const played = ({ page }) =>
  page.locator(`${CONTROL}[data-status="playing"], ${CONTROL}[data-status="done"]`).isVisible();

export const steps = [
  {
    name: 'Prep (off camera): seed the meeting and start a process for each of the two speakers',
    setup: true,
    done: played,
    run: async ({ demo, page }) => {
      await reaches(page, 'ready', 180_000);
      await demo.click({ selector: TRANSCRIPT_VIEW, hud: false });
      await page.locator(CALL).waitFor({ state: 'visible', timeout: 30_000 });
    },
  },
  {
    name: 'Play: join the call, and the speakers join as guests',
    done: played,
    narration:
      'Play joins the meeting’s RealtimeKit room. Astrid and Kofi join it too, each as a guest under its own name.',
    run: async ({ demo, page }) => {
      await demo.caption({ value: 'Join a real call', subtitle: SOURCE, position: 'top' });
      await demo.click({ selector: '[data-testid="product-demo.play"]', label: 'Play the call' });
      await page.locator(SPEAKER_IN_CALL).first().waitFor({ state: 'visible', timeout: 60_000 });
      for (const name of SPEAKERS) {
        await page.locator(CALL).getByText(name).first().waitFor({ state: 'visible', timeout: 90_000 });
      }
      await demo.caption({ value: 'Astrid and Kofi are guests in the call', subtitle: SOURCE, position: 'top' });
    },
  },
  {
    name: 'Read the transcript RealtimeKit heard',
    narration:
      'Each speaker publishes a recorded track. RealtimeKit transcribes it, and the lines land in the meeting.',
    run: async ({ demo, page }) => {
      for (let waited = 0; waited < 60_000 && (await rows(page)) < 2; waited += 500) {
        await page.waitForTimeout(500);
      }
      if ((await rows(page)) < 2) {
        throw new Error(`the transcript stopped at ${await rows(page)} rows`);
      }
      await demo.caption({ value: 'The transcript is what the service heard', subtitle: SOURCE, position: 'top' });
    },
  },
  {
    name: 'The speakers finish',
    narration: 'The tracks end after four lines; the speakers stay in the call, silent.',
    run: async ({ demo, page }) => {
      await reaches(page, 'done', 90_000);
      await demo.sleep({ ms: 4_000 });
    },
  },
];
