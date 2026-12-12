//
// Copyright 2026 DXOS.org
//

/**
 * On a revenue call, the speakers name people and companies. The meeting's transcript is on the left; as each line
 * lands, the Annotate nouns routine links the names the space knows, and the object named last shows on the right
 * above the routine's runs. Names the space does not hold are marked but not linked.
 *
 * The call is simulated, as the story's legend says; the routine matches names with no model, and it, the annotations
 * and the transcript are real.
 *
 * @title The transcript links the people and companies it names
 * @mdl packages/plugins/plugin-meeting/PLUGIN.mdl test QA-10
 * @app storybook-react via `VITE_DX_DISABLE_ANIMATIONS=true moon run storybook-react:serve-nodeps -- --port=9012`
 * @template Alien Labs
 * @driver `--url 'http://localhost:9012/iframe.html?id=stories-stories-meeting-demos-entities--default&viewMode=story' --ready '[data-testid="product-demo.control"][data-status="ready"]' --ready-timeout 180000`
 *
 * The speakers' tracks are the hosted ones the story's `tracks.json` names; the recording has no sound.
 */

const CONTROL = '[data-testid="product-demo.control"]';
const MEETING = '[data-testid="product-demo.meeting"]';
const ARTIFACT_LABEL = '[data-testid="product-demo.artifact.label"]';
const TRACE = '[data-testid="product-demo.trace"]';
// The meeting opens on its notes; the transcript is the second of its three views.
const TRANSCRIPT_VIEW = `${MEETING} [data-testid="meeting.tab.transcript"]`;
const SOURCE = 'from plugin-meeting/PLUGIN.mdl';
// A row of the call simulator whose speaker has joined the call.
const SPEAKER_IN_CALL =
  '[data-testid="product-demo.speaker"][data-status="live"], [data-testid="product-demo.speaker"][data-status="speaking"]';

/** Waits for `text` to show inside the panel at `scope`. */
const seen = (page, scope, text, timeout) =>
  page.locator(scope).getByText(text).first().waitFor({ state: 'visible', timeout });

/** Waits for the right panel to name `quote` as the span linked last, and `name` as its object. */
const linked = (page, quote, name, timeout = 60_000) =>
  page.locator(ARTIFACT_LABEL).getByText(`“${quote}” is ${name}`).waitFor({ state: 'visible', timeout });

/** Whether the call has been played: a replay on the same page then skips seeding it and pressing Play. */
const played = ({ page }) =>
  page.locator(`${CONTROL}[data-status="playing"], ${CONTROL}[data-status="done"]`).isVisible();

export const steps = [
  {
    name: 'Prep (off camera): seed Alien Labs and show the transcript',
    setup: true,
    done: played,
    run: async ({ demo, page }) => {
      await page.locator(`${CONTROL}[data-status="ready"]`).waitFor({ state: 'visible', timeout: 180_000 });
      await demo.click({ selector: TRANSCRIPT_VIEW, hud: false });
      await page.locator(TRACE).waitFor({ state: 'visible', timeout: 30_000 });
    },
  },
  {
    name: 'Play the call',
    done: played,
    narration: 'A revenue review call. Each line is transcribed into the meeting on the left.',
    run: async ({ demo, page }) => {
      await demo.caption({ value: 'Play the call', subtitle: SOURCE, position: 'top' });
      await demo.click({ selector: '[data-testid="product-demo.play"]', label: 'Play the call' });
      await page.locator(SPEAKER_IN_CALL).first().waitFor({ state: 'visible', timeout: 60_000 });
      await seen(page, MEETING, 'is still our largest account', 60_000);
    },
  },
  {
    name: 'Names the space knows become links',
    narration: 'The routine links each person and company the space knows. The one linked last opens on the right.',
    run: async ({ demo, page }) => {
      await linked(page, 'Grace Liu', 'Grace Liu');
      await demo.caption({ value: 'Names the space knows become links', subtitle: SOURCE, position: 'top' });
      await seen(page, MEETING, 'was not happy after the cache incident', 60_000);
      await linked(page, 'Nadia Petrov', 'Nadia Petrov');
    },
  },
  {
    name: 'A name the space does not hold is not linked',
    narration: 'Imani Castellan and Redwood Clinic are not in the space, so they are marked but link to nothing.',
    run: async ({ demo, page }) => {
      await seen(page, MEETING, 'is waiting on it', 60_000);
      await linked(page, 'Ted', 'Ted Kowalski');
      await demo.caption({ value: 'Names the space does not hold stay unlinked', subtitle: SOURCE, position: 'top' });
      await demo.sleep({ ms: 3_000 });
    },
  },
  {
    name: 'The call ends with every known name linked',
    narration: 'A first name without its accent still finds Tomás Vidal, and the routine’s runs are listed below it.',
    run: async ({ demo, page }) => {
      await seen(page, MEETING, 'about the invoice on', 60_000);
      await linked(page, 'Tomas', 'Tomás Vidal');
      await page.locator(`${CONTROL}[data-status="done"]`).waitFor({ state: 'visible', timeout: 60_000 });
      await demo.caption({ value: 'Every name the space knows is linked', subtitle: SOURCE, position: 'top' });
      await demo.sleep({ ms: 5_000 });
    },
  },
];
