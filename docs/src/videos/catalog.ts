//
// Copyright 2026 DXOS.org
//

/**
 * The Composer demo videos the site shows: autocue bundles on dx.pub, picked from the index of every flow and bundle
 * in `.agents/skills/autocue/DEMOS.md`. Each meets the autocue skill's "Takes the website shows": recorded in
 * Composer, dark, with no countdown, intro or outro. `featured` ones are on `/composer`; `/plugins` shows each
 * listed plugin's demos under it.
 */

export const DX_PUB = 'https://dx.pub/demo/';

export type Topic = 'Agents' | 'Meetings' | 'Automation' | 'Collaboration' | 'Editors';

export type DemoVideo = {
  /** The bundle: `https://dx.pub/demo/<slug>/`. */
  slug: string;
  /** The demo's id in the bundle; its files are `<demo>/video.mp4` and `<demo>/poster.jpg`. */
  demo: string;
  title: string;
  summary: string;
  seconds: number;
  topic: Topic;
  /** Ids of the plugins in `docs/src/content/plugins` it shows, in order; one that names no listed plugin is not on `/plugins`. */
  plugins: readonly string[];
  featured?: boolean;
};

export const posterUrl = (video: DemoVideo) => `${DX_PUB}${video.slug}/${video.demo}/poster.jpg`;
export const videoUrl = (video: DemoVideo) => `${DX_PUB}${video.slug}/${video.demo}/video.mp4`;
/** The bundle's player, opened on this demo: chapters, the spec it follows, and the prompt that records it again. */
export const pageUrl = (video: DemoVideo) => `${DX_PUB}${video.slug}/#${video.demo}`;
export const manifestUrl = (video: DemoVideo) => `${DX_PUB}${video.slug}/autocue.json`;

/** `m:ss`. */
export const duration = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.round(seconds) % 60).padStart(2, '0')}`;

export const VIDEOS: readonly DemoVideo[] = [
  // Featured, in the order `/composer` shows them.
  {
    slug: '2026-12-14-inbox-triage',
    demo: 'composer-app-inbox-triage',
    title: 'Triage an inbox',
    summary:
      'Sort an inbox by priority, file each request as a task, then hand the most urgent one to an agent that drafts the reply and asks before it sends.',
    seconds: 53,
    topic: 'Agents',
    plugins: ['inbox'],
    featured: true,
  },
  {
    slug: '2026-12-14-meeting-four-person-call',
    demo: 'plugin-meeting-from-a-calendar-event-to-a-four-p',
    title: 'Run a meeting from a calendar event',
    summary:
      'Create a meeting from a calendar event, join a four-person call with a live transcript, follow a colleague to the whiteboard he is sketching on, and write the action items.',
    seconds: 91,
    topic: 'Collaboration',
    plugins: ['meetings'],
    featured: true,
  },
  {
    slug: '2026-12-14-canvas-draw-and-nest',
    demo: 'plugin-canvas-draw-and-nest',
    title: 'Draw a diagram',
    summary: 'Draw and label shapes, connect them, then open a frame and draw a detail scene inside it.',
    seconds: 60,
    topic: 'Editors',
    plugins: ['canvas'],
    featured: true,
  },
  {
    slug: '2026-12-14-projects-plan-a-project',
    demo: 'plugin-projects-plan-a-project',
    title: 'Plan a project',
    summary:
      'Create a project, brief its agent, break the work into tasks and assign them, then hand a task to a coding session and select more for the agent.',
    seconds: 66,
    topic: 'Agents',
    plugins: ['projects'],
    featured: true,
  },
  {
    slug: '2026-12-14-routine-pipeline-stages',
    demo: 'plugin-script-routines-in-composer-ask-inspect-e',
    title: 'Routines, from a chat',
    summary:
      'Ask the Inbox for a routine and the agent writes a pipeline that files a task for every email with a question. Inspect each stage, switch it on, then add stages one at a time.',
    seconds: 283,
    topic: 'Automation',
    plugins: ['agents'],
  },
  {
    slug: '2026-11-17-findings-in-composer',
    demo: 'plugin-brain-findings-from-memory-in-composer',
    title: 'Findings from memory',
    summary:
      "Sixty days of a Discord community, crawled into facts. Asked what is interesting, the assistant queries the space's memory in SPARQL beside the chat and makes sheets, a deck and a summary.",
    seconds: 198,
    topic: 'Agents',
    plugins: ['agents'],
  },
  {
    slug: '2026-12-08-service-discovery-composer',
    demo: 'composer-app-service-discovery-in-composer',
    title: 'Service discovery',
    summary:
      'With a $2 budget, the assistant plans a weekend in Victoria, BC from services it was never written against. It finds a Google Maps scraper through the service broker, and each paid call shows its cost.',
    seconds: 142,
    topic: 'Agents',
    plugins: ['agents'],
    featured: true,
  },
  {
    slug: '2026-12-14-support-pipeline-composer',
    demo: 'composer-app-grow-a-support-pipeline-in-composer',
    title: 'Grow a support pipeline',
    summary:
      'Start with a pipeline that matches senders to people and companies, then ask for facts, then triage. Each message shows the stages it went through.',
    seconds: 60,
    topic: 'Automation',
    plugins: ['agents'],
  },
  {
    slug: '2026-11-19-discord-dxos-back-index',
    demo: 'composer-app-back-index-the-dxos-discord',
    title: 'Back-index a Discord server',
    summary:
      "Index a year of the DXOS Discord on EDGE, query the facts it puts in the space's memory, and have the agent report what they say.",
    seconds: 89,
    topic: 'Automation',
    plugins: ['agents'],
  },
  {
    slug: '2026-12-08-kai-discord-project-take-9',
    demo: 'plugin-agent-kai-on-discord-a-project',
    title: 'Kai on Discord',
    summary:
      'Mention Kai in a Discord channel and it plans a team offsite in the thread, turns the plan into a project of tasks, and links it. The project opens in Composer with every task.',
    seconds: 120,
    topic: 'Agents',
    plugins: ['agents', 'projects'],
    featured: true,
  },
  {
    slug: '2026-12-09-collaboration',
    demo: 'composer-app-cursors-in-documents-and-canvases',
    title: 'Cursors in documents and canvases',
    summary:
      "Alice and Bob see each other's named carets in a document and pointers on a canvas. The pointer stays on its shape when Bob zooms in.",
    seconds: 39,
    topic: 'Collaboration',
    plugins: ['markdown', 'canvas'],
  },

  // Agents.

  // Meetings.

  // Automation.

  // Collaboration.
  {
    slug: '2026-12-09-collaboration',
    demo: 'plugin-space-follow-peer',
    title: 'Follow a peer',
    summary:
      'Bob follows Alice: his deck opens what she opens and scrolls with her. Then it shows each way a follow ends.',
    seconds: 80,
    topic: 'Collaboration',
    plugins: ['markdown'],
  },
  {
    slug: '2026-12-09-collaboration',
    demo: 'plugin-space-jump-to-a-peer',
    title: 'Jump to a peer',
    summary: "From Bob's avatar, Alice jumps to his selection far down a document, then to the agenda he moved to.",
    seconds: 25,
    topic: 'Collaboration',
    plugins: ['markdown'],
  },

  // Editors.
  {
    slug: '2026-12-14-kanban-tasks-board',
    demo: 'plugin-kanban-tasks-board',
    title: 'Turn tasks into a board',
    summary:
      'Make a board over a space’s tasks, take its columns from their status, then drag work from stage to stage.',
    seconds: 26,
    topic: 'Editors',
    plugins: ['kanban'],
  },
  {
    slug: '2026-12-14-presenter-lay-out-a-deck',
    demo: 'plugin-presenter-lay-out-a-deck',
    title: 'Lay out a deck',
    summary:
      'Make a presentation slide by slide, each in its own layout: a cover, a fact, two columns and a quote. Then present it.',
    seconds: 55,
    topic: 'Editors',
    plugins: ['presenter'],
  },
  {
    slug: '2026-12-14-presenter-build-a-deck',
    demo: 'plugin-presenter-build-a-deck',
    title: 'Build a deck from your objects',
    summary: 'Make a presentation whose slides embed a drawing and a board from the space, live, then present it.',
    seconds: 38,
    topic: 'Editors',
    plugins: ['presenter'],
  },
  {
    slug: '2026-12-14-tables-reading-list',
    demo: 'plugin-table-reading-list',
    title: 'Build a table',
    summary: 'Create a table, add a typed number column, enter a few rows and sort them by that column.',
    seconds: 30,
    topic: 'Editors',
    plugins: ['tables'],
  },
  {
    slug: '2026-12-14-kanban-sales-pipeline',
    demo: 'plugin-kanban-sales-pipeline',
    title: 'Move leads through a pipeline',
    summary:
      'Drag organizations between sales stages on a board, then open the same organizations as a table with their new stages.',
    seconds: 14,
    topic: 'Editors',
    plugins: ['kanban', 'tables'],
  },
  {
    slug: '2026-12-14-sheets-budget-chain',
    demo: 'plugin-sheet-budget',
    title: 'Work out a budget',
    summary:
      'Enter costs in a sheet, total them, work out what remains of the budget, and chart them. Then change one cost and watch the change run through every formula and the chart.',
    seconds: 55,
    topic: 'Editors',
    plugins: ['sheets'],
  },
  {
    slug: '2026-12-14-sender-tally-pipeline',
    demo: 'plugin-script-pipelines-count-the-inbox-into-a-s',
    title: 'Count the inbox into a sheet',
    summary:
      "Asked in the sales inbox's chat, the agent builds a pipeline that counts each sender's email into a sheet, and the sheet fills as new mail arrives.",
    seconds: 83,
    topic: 'Automation',
    plugins: ['inbox', 'sheets'],
  },
  {
    slug: '2026-12-14-sheet-custom-functions',
    demo: 'plugin-sheet-custom-functions-in-a-sheet',
    title: 'Custom functions in a sheet',
    summary:
      'Write a script, give it a name, and call it from sheet cells like any built-in function. Change the currency in the header and every converted cell follows.',
    seconds: 53,
    topic: 'Editors',
    plugins: ['sheets'],
  },
];

export const FEATURED = VIDEOS.filter((video) => video.featured);
