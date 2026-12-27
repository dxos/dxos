//
// Copyright 2026 DXOS.org
//

/**
 * Availability Poll: the development loop at the spec and feature level. The template holds a finished spec staged as
 * four milestones, a `feat` block per feature, design docs, and no tasks. Ask the project's chat to plan a milestone
 * from the spec, delegate the tasks it files and watch the Gantt chart and the Board: Prototype as each task runs its
 * feature in the sandbox, Operational once the milestone's scenario passes there and the Worker is deployed. A person
 * accepts the reviewed tasks. Then change a requirement on its feature's card in the spec and watch the feature fail,
 * get fixed and recover. Flight options stay planned for the viewer. After each milestone the take pulls the agent's
 * code from the sandbox, serves it on this machine with `wrangler dev`, runs the milestone's scenario against it and
 * shows its pages, all in windows drawn over the app. Then it opens the spec review the agent's check recorded, a
 * verdict per requirement, before the person signs off.
 *
 * @title Availability Poll: from a spec to a Worker, milestone by milestone
 * @mdl packages/plugins/plugin-debug/PLUGIN.mdl test QA-11
 * @app composer-app dev server on :4173 (`DX_DEV=true DX_PWA=false VITE_DX_DISABLE_ANIMATIONS=true moon run
 *   composer-app:serve`), talking to EDGE preview, whose AI and sandbox services serve the model below
 * @template Availability Poll
 *
 * The agent checks its work on `wrangler dev` in the sandbox and deploys with `wrangler deploy --temporary` once a
 * milestone's scenario passes, so no Cloudflare login is needed; the claim URL it prints is a bearer credential, so the
 * take never opens a chat after the first deploy. `DX_POLL_BUILDS` is where the pulled code is built (default
 * `~/.cache/availability-poll-builds`), and `DX_POLL_NODE_MODULES` an installed `node_modules` to seed each build with.
 * The pulled code installs, builds and serves under macOS's `sandbox-exec`, so the take records on macOS.
 * The sandboxes are EDGE's: the agent serves its Worker with ExposePort, which local sandboxes do not offer.
 */

import { execFile, spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, openSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const TEMPLATE = 'Availability Poll';
const PROJECT = 'Availability Poll';

/** `DX_MODEL` picks another of the settings' remote models by label. */
const MODEL = process.env.DX_MODEL ?? 'Claude Sonnet 5';

const M1 = { id: 'M-1', features: ['Create a poll', 'Mark availability', 'Heat map and best slot'] };
const M2 = { id: 'M-2', features: ['New poll page', 'Poll page'] };
const HEATMAP = 'Heat map and best slot';
const DESIGN_DOC = 'One Durable Object per poll';

const POLL_PAGE = 'Poll page';
const ACCENT = 'F-5.7';
const ACCENT_PREFIX = "The page's accent colour is";
// Typed into the requirement's editor, so no brackets or backticks for it to pair.
const NEW_ACCENT =
  "The page's accent colour is pink: marked cells, the heat map's five shades and the best cell's outline use the theme's pink token --color-pink-bg in place of --color-accent-bg.";

// Plans have left out the milestone's check, or its links, which the instructions ask for, so the prompt names both.
const planPrompt = (milestone) =>
  `Plan ${milestone} from the spec: a task per feature, then Check ${milestone} linked to each of those features.`;
// A revalidation has stopped at recording a diverged verdict, so the prompt names the steps the instructions give.
const REVALIDATE_PROMPT = `I changed ${ACCENT} on "${POLL_PAGE}". Revalidate it; if it fails, set the feature to failing and file the fix task.`;

const FINISHED = ['done', 'review'];

/** Agent stretches play at this factor, with the trimmer's fast-forward badge on screen. */
const FAST = 60;

/** A beat for the viewer after a visible change. */
const BEAT = 1_500;

/** The planning chat plays a little faster than life, so its tool calls can still be read. */
const PLAN_SPEED = 4;

const TASK_ROW = '[data-testid="deck.plank"] [data-testid="taskList.item"]';
const taskRow = (title) => `${TASK_ROW}:has([data-testid="taskList.item.title"]:text-is("${title}"))`;
const PROJECT_NODE = `[data-testid="deck.sidebar"] [data-testid="spacePlugin.object"]:has(:text-is("${PROJECT}")) >> nth=0`;
const ARTIFACTS = '[data-testid="projectsPlugin.artifacts"]';
const DECK_COMPANION = '[data-testid="deck.companion"]';
const PROMPT = `${DECK_COMPANION} [data-testid="assistant.prompt"] .cm-content`;

/** Where the take's own space id is kept in the page, and in session storage so a reload keeps it. */
const TAKE_SPACE = '__availabilityPollSpace';

const visible = (locator, timeout) =>
  locator
    .first()
    .waitFor({ state: 'visible', timeout })
    .then(
      () => true,
      () => false,
    );

/** Closes the companion if one is open, so the project gets the full width. */
const closeCompanion = async (page) => {
  const close = page.locator('[data-testid="plankHeading.closeCompanion"]').first();
  if (await visible(close, 3_000)) {
    await close.click({ timeout: 2_000 }).catch(() => {});
  }
};

/** Expands Projects until the project's row shows; a new space re-renders its tree while its content loads. */
const showProject = async (page) => {
  const trigger = page.locator('[data-testid="org.dxos.type.project.section"] [data-part="branch-trigger"]').first();
  const row = page.locator(PROJECT_NODE);
  for (let attempt = 0; attempt < 6; attempt++) {
    if (await visible(row, 2_000)) {
      return;
    }
    await trigger.waitFor({ state: 'visible', timeout: 15_000 });
    await trigger.click();
  }
  await row.waitFor({ state: 'visible', timeout: 5_000 });
};

/**
 * The take's work as plain data, read from ECHO: each task with its id, status, its milestone's name, whether it is
 * assigned and how many spec items it implements, and each `feat` block of the project's specs by title, with its
 * status and requirements. Only the take's space: a reused profile keeps earlier ones. `ok` is false when the read
 * failed, so a check never takes an unread list for an empty one.
 */
const snapshot = (page) =>
  page
    .evaluate(async (key) => {
      const space = dxos
        .spaces()
        .find((candidate) => candidate.id === (globalThis[key] ??= sessionStorage.getItem(key) ?? undefined));
      if (!space) {
        return { ok: false, tasks: [], features: {} };
      }
      const query = (typename) => space.db.query(dxos.Filter.type(dxos.DXN.make(typename))).run();
      // A link names a spec's item: a feature (`F-1`) or one of its requirements (`F-1.2`), which counts as the feature.
      const links = {};
      for (const link of await query('org.dxos.relation.implementsItem').catch(() => [])) {
        const source = dxos.Relation.getSource(link)?.id;
        const feature = `${dxos.Relation.getTarget(link)?.id}#${link.item.split('.')[0]}`;
        links[source] = [...new Set([...(links[source] ?? []), feature])];
      }
      const tasks = await Promise.all(
        (await query('org.dxos.type.task')).map(async (task) => ({
          id: task.id,
          title: task.title,
          status: task.status,
          // An unread milestone fails the read: a task missing from its milestone would let a sign-off pass without it.
          milestone: task.milestone ? (await task.milestone.load()).name : '',
          assigned: task.assignee !== undefined,
          features: links[task.id] ?? [],
        })),
      );
      // Each feature is a `feat` block of a spec's text: its title on the header line, then indented fields.
      const features = {};
      const [project] = await query('org.dxos.type.project').catch(() => []);
      for (const ref of project?.specs ?? []) {
        const spec = await ref.load().catch(() => undefined);
        const text = (await spec?.content?.load?.().catch(() => undefined))?.content ?? '';
        for (const block of text.split(/^(?=feat F-)/m).slice(1)) {
          const [, key, title] = block.match(/^feat (F-\d+): (.*)$/m) ?? [];
          if (title) {
            features[title] = {
              key: `${spec.id}#${key}`,
              status: block.match(/^ {2}status: (.*)$/m)?.[1],
              requirements: [...block.matchAll(/^ {2}req (F-[\d.]+): (.*)$/gm)].map(([, id, text]) => ({ id, text })),
            };
          }
        }
      }
      return { ok: true, tasks, features };
    }, TAKE_SPACE)
    .catch(() => ({ ok: false, tasks: [], features: {} }));

const tasksOf = (state, milestone) => state.tasks.filter((task) => task.milestone.startsWith(milestone));
const allOperational = (state, names) => names.every((name) => state.features[name]?.status === 'operational');
/** Whether the milestone has tasks and every one is `done`. */
const signedOff = (state, milestone) => {
  const tasks = tasksOf(state, milestone);
  return state.ok && tasks.length > 0 && tasks.every((task) => task.status === 'done');
};
/** Whether the milestone has shipped: it has tasks, each finished, and every feature is operational. */
const shipped = (milestone) => (state) => {
  const tasks = tasksOf(state, milestone.id);
  return (
    state.ok &&
    tasks.length > 0 &&
    tasks.every((task) => FINISHED.includes(task.status)) &&
    allOperational(state, milestone.features)
  );
};

/** Opens a tab of the project's plank: `overview`, `tasks`, or `document`, the Specs tab's cards for each block. */
const openProjectTab = async (demo, page, tab) => {
  const spec = tab === 'document';
  const selector = `[data-testid="projectsPlugin.tab.${spec ? 'spec' : tab}"]`;
  await showProjectTabs(demo, page, selector);
  await closeCompanion(page);
  if (!spec) {
    await demo.click({ selector: `${selector} >> nth=0`, label: tab[0].toUpperCase() + tab.slice(1) });
    return;
  }
  if ((await page.locator(selector).first().getAttribute('aria-selected')) !== 'true') {
    await demo.click({ selector: `${selector} >> nth=0`, label: 'Specs' });
  }
  await page.locator(SCROLLER).first().waitFor({ state: 'visible', timeout: 15_000 });
};

/** Brings the project's plank up, at the project's own level, with its tabs showing. */
const showProjectTabs = async (demo, page, selector) => {
  // A feature's level or an artifact opened from the project sits under the project's breadcrumb, whose first link is
  // the project; the sidebar row does not navigate back. Other planks, such as Home, have breadcrumbs too.
  const crumb = `[data-testid="deck.plank"] nav[aria-label="Navigation history"] button[data-part="link"]:text-is("${PROJECT}")`;
  if (await visible(page.locator(crumb), 1_000)) {
    await demo.click({ selector: `${crumb} >> nth=0`, label: PROJECT });
  } else if (!(await visible(page.locator(selector), 2_000))) {
    await showProject(page);
    await demo.click({ selector: PROJECT_NODE, label: PROJECT });
  }
  await page.locator(selector).first().waitFor({ state: 'visible', timeout: 15_000 });
};

const DOCUMENT = '[data-testid="projectsPlugin.spec.document"]';
const SCROLLER = `${DOCUMENT} [data-testid="spec-article.spec"]`;
/** A block's card in the spec, by its label: `F-3`; a scenario's, such as `T-1`, by its name. */
const card = (label) =>
  `${DOCUMENT} [data-testid="spec-block"]:has([data-testid="spec-block.label"]:text-is("${label}"), [data-testid="spec-block.name"]:text-is("${label}"))`;

/**
 * Brings a block's card (`label`) or the prose that starts with `text` to the top of the spec. The spec draws only the
 * cards near the view, so until the target is drawn it heads for where the editor estimates the target's line to be.
 * `smooth` scrolls a screen or so at a time, which the viewer can follow; otherwise it cuts there and holds the target in
 * place for `hold` ms, since a write to the spec redraws its cards.
 */
const reveal = async (page, { label, text }, { smooth = false, hold = smooth ? 0 : 10_000 } = {}) => {
  const source = text ?? (label.startsWith('F-') ? `feat ${label}:` : `scenario ${label}:`);
  const found = await page.evaluate(
    async ({ selector, label, text, source, smooth, hold }) => {
      const scroller = document.querySelector(selector);
      const view = scroller?.querySelector('.cm-content')?.cmTile?.root?.view;
      if (!view) {
        return false;
      }
      const find = () =>
        label
          ? [...scroller.querySelectorAll('[data-testid="spec-block"]')].find(
              (block) =>
                block
                  .querySelector('[data-testid="spec-block.label"], [data-testid="spec-block.name"]')
                  ?.textContent.trim() === label,
            )
          : [...scroller.querySelectorAll('.cm-line, .cm-line *')].find(
              (element) =>
                element.textContent.trimStart().startsWith(text) &&
                ![...element.children].some((child) => child.textContent.trimStart().startsWith(text)),
            );
      // Below a caption at the top of the plank.
      const top = () => scroller.getBoundingClientRect().top + 120;
      const offset = () => {
        const element = find();
        if (element) {
          return element.getBoundingClientRect().top - top();
        }
        const at = view.state.doc.toString().indexOf(source);
        return at < 0 ? undefined : view.documentTop + view.lineBlockAt(at).top - top();
      };
      const wait = () =>
        smooth
          ? new Promise((resolve) => setTimeout(resolve, 600))
          : new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      globalThis.__autocueUnpin?.();
      let placed = false;
      for (let pass = 0; pass < 60; pass++) {
        const distance = offset();
        if (distance === undefined) {
          return false;
        }
        if (Math.abs(distance) < 4) {
          placed = true;
          break;
        }
        const step = smooth
          ? Math.sign(distance) * Math.min(Math.abs(distance), scroller.clientHeight * 1.2)
          : distance;
        const before = scroller.scrollTop;
        scroller.scrollBy({ top: step, behavior: smooth ? 'smooth' : 'instant' });
        await wait();
        if (scroller.scrollTop === before) {
          // At the end of the spec: as close as it gets.
          placed = find() !== undefined;
          break;
        }
      }
      if (placed && hold > 0) {
        const until = Date.now() + hold;
        let request;
        const keep = () => {
          const distance = find() && offset();
          if (distance !== undefined && Math.abs(distance) >= 4) {
            scroller.scrollBy({ top: distance, behavior: 'instant' });
          }
          if (Date.now() < until) {
            request = requestAnimationFrame(keep);
          }
        };
        request = requestAnimationFrame(keep);
        globalThis.__autocueUnpin = () => cancelAnimationFrame(request);
      }
      return placed;
    },
    { selector: SCROLLER, label, text, source, smooth, hold },
  );
  if (!found) {
    throw new Error(`${label ?? text} not found in the spec`);
  }
  await page.waitForTimeout(500);
};

/** A feature's key in the spec, by its title. */
const FEATURE_KEYS = {
  'Create a poll': 'F-1',
  'Mark availability': 'F-2',
  'Heat map and best slot': 'F-3',
  'New poll page': 'F-4',
  'Poll page': 'F-5',
};

/** Cuts to a feature's card in the spec, whose tag shows its status. */
const jumpToFeature = (page, name) => reveal(page, { label: FEATURE_KEYS[name] });

/**
 * Opens a group of the Spec companion (`structure`, `review`) beside the Specs tab. The companion button reopens the
 * last tab, which after a delegation is the build chat and its claim URL, so the operation opens the group directly.
 */
const openSpecCompanion = async (demo, page, group) => {
  await openProjectTab(demo, page, 'document');
  await page.evaluate(
    (subject) => composer.invoke('org.dxos.operation.appToolkit.updateCompanion', { subject }),
    `~spec-${group}`,
  );
  await page
    .locator(`${DECK_COMPANION} [data-testid="deck.companion.tab.spec-${group}"][aria-selected="true"]`)
    .first()
    .waitFor({ state: 'visible', timeout: 15_000 });
  // The pointer that closed the last companion leaves a tooltip over this one's toolbar.
  const plank = await page.locator('[data-testid="deck.plank"]').first().boundingBox();
  await page.mouse.move(plank.x + plank.width / 2, plank.y + plank.height / 2);
};

/** Picks a view of the open Spec companion group, unless it is the one showing. */
const openSpecView = async (demo, page, group, view, label) => {
  const body = `${DECK_COMPANION} [data-testid="spec-companion.${group}"]`;
  await page.locator(body).first().waitFor({ state: 'visible', timeout: 15_000 });
  if ((await page.locator(body).first().getAttribute('data-view')) !== view) {
    await demo.click({ selector: `${DECK_COMPANION} [data-testid="spec-companion.view.${view}"] >> nth=0`, label });
  }
  await page.locator(`${body}[data-view="${view}"]`).first().waitFor({ state: 'visible', timeout: 15_000 });
};

const COLUMN = (status) => `${DECK_COMPANION} [data-testid="board-column"][data-status="${status}"]`;

/**
 * The spec's features on the Board, a column per status, scrolled to `status`'s column; the companion fits little more
 * than one.
 */
const showBoard = async (demo, page, status = 'planned') => {
  await openSpecCompanion(demo, page, 'structure');
  await openSpecView(demo, page, 'structure', 'kanban', 'Board');
  await page.locator(COLUMN(status)).first().waitFor({ state: 'visible', timeout: 15_000 });
  await page
    .locator(COLUMN(status))
    .first()
    .evaluate((column) => column.scrollIntoView({ inline: 'start', block: 'nearest', behavior: 'smooth' }));
  await page.waitForTimeout(800);
};

/** The M-1 feature the reviews show, kept in the page so a later step's run finds it. */
const SHOWN_FEATURE = '__availabilityPollShownFeature';

/** Delegating makes the build chat the project's chat; this gives the project a new, empty one. */
const freshChat = (page) =>
  page.evaluate(async (key) => {
    const space = dxos
      .spaces()
      .find((candidate) => candidate.id === (globalThis[key] ??= sessionStorage.getItem(key) ?? undefined));
    const [project] = await space.db.query(dxos.Filter.type(dxos.DXN.make('org.dxos.type.project'))).run();
    await composer.invoke(
      'org.dxos.operation.assistant.setCurrentChat',
      { companionTo: project },
      { spaceId: space.id },
    );
  }, TAKE_SPACE);

/** Types `text` into the project's chat, in the plank's Assistant companion, and sends it. */
const ask = async (demo, page, text) => {
  await openProjectTab(demo, page, 'tasks');
  if (!(await visible(page.locator(DECK_COMPANION), 2_000))) {
    await demo.click({
      selector: '[data-testid="deck.plank"] [data-testid="plankHeading.companion"] >> nth=0',
      label: 'Companion',
    });
  }
  const tab = `${DECK_COMPANION} [data-testid="deck.companion.tab.assistant-chat"]`;
  await page.locator(tab).first().waitFor({ state: 'visible', timeout: 15_000 });
  await demo.click({ selector: `${tab} >> nth=0`, label: 'Assistant' });
  await page.locator(PROMPT).first().waitFor({ state: 'visible', timeout: 15_000 });
  // A build chat reports its deploy's claim URL, a credential; a take that shows one is not published.
  if (/claim/i.test(await page.locator(DECK_COMPANION).first().innerText())) {
    throw new Error('The project chat shows a claim URL');
  }
  await demo.click({ selector: `${PROMPT} >> nth=0`, hud: false });
  await page.keyboard.type(text, { delay: 35 });
  await page.waitForTimeout(BEAT / 2);
  await page.keyboard.press('Enter');
};

/**
 * Polls the take's work until `done` holds, sped up by `factor`, failing with the last snapshot after `minutes`.
 */
const waitFor = async (demo, page, done, minutes, label, factor = FAST) => {
  await demo.speed({ factor });
  const deadline = Date.now() + minutes * 60_000;
  for (;;) {
    const state = await snapshot(page);
    if (await done(state)) {
      break;
    }
    if (Date.now() > deadline) {
      await demo.speed({ factor: 1 });
      throw new Error(`${label} not finished in ${minutes} minutes: ${JSON.stringify(state)}`);
    }
    await page.waitForTimeout(10_000);
  }
  await demo.speed({ factor: 1 });
};

/**
 * Whether the agent has filed the milestone's tasks and linked them: a linked task for each of the milestone's
 * features, and the check task, which the agent links last, linked to every one of them.
 */
const planned = (milestone) => (state) => {
  const tasks = tasksOf(state, milestone.id);
  const check = tasks.find((task) => /^check/i.test(task.title));
  const others = tasks.filter((task) => task !== check);
  const keys = milestone.features.map((name) => state.features[name]?.key);
  // Each feature needs a task of its own: one task linked to every feature does not plan them.
  const distinct = (index, used) =>
    index === keys.length ||
    others.some(
      (task) => !used.has(task) && task.features.includes(keys[index]) && distinct(index + 1, new Set([...used, task])),
    );
  return (
    state.ok &&
    check !== undefined &&
    keys.every((key) => key !== undefined && check.features.includes(key)) &&
    distinct(0, new Set()) &&
    others.every((task) => task.features.length > 0)
  );
};

/** Ticks the named rows and assigns them to the agent as one chat. */
const delegate = async (demo, page, titles) => {
  await openProjectTab(demo, page, 'tasks');
  for (const title of titles) {
    await page.locator(taskRow(title)).first().waitFor({ state: 'visible', timeout: 15_000 });
    await demo.click({ selector: `${taskRow(title)} >> [data-testid="taskList.item.checkbox"]`, label: title });
  }
  await demo.click({ selector: '[data-testid="projectsPlugin.delegateTasks"]', label: 'Delegate to agent' });
  await page.getByTestId('projectsPlugin.pipeline.chart').first().waitFor({ state: 'visible', timeout: 30_000 });
  await closeCompanion(page);
};

/** Delegates every open task of the milestone. */
const delegateMilestone = async (demo, page, milestone) => {
  const titles = tasksOf(await snapshot(page), milestone)
    .filter((task) => !FINISHED.includes(task.status))
    .map((task) => task.title);
  await delegate(demo, page, titles);
};

/** The Tasks tab scrolled to the Gantt chart. */
const showGantt = async (demo, page) => {
  await openProjectTab(demo, page, 'tasks');
  await page
    .getByTestId('projectsPlugin.pipeline.chart')
    .first()
    .scrollIntoViewIfNeeded()
    .catch(() => {});
};

/**
 * Holds the camera on the task list and Gantt chart while the milestone's tasks run, captioning each task as it
 * finishes. Ends once every task is finished and every feature operational, on the Board's Operational column.
 */
const watchMilestone = async (demo, page, milestone, minutes) => {
  await showGantt(demo, page);
  let seen;
  await waitFor(
    demo,
    page,
    async (state) => {
      const tasks = tasksOf(state, milestone.id);
      const done = tasks.filter((task) => FINISHED.includes(task.status)).map((task) => task.title);
      const added = seen ? done.filter((title) => !seen.includes(title)) : [];
      seen = done;
      const finished = shipped(milestone)(state);
      if (added.length > 0 && !finished) {
        await demo.speed({ factor: 1 });
        await demo.caption({ value: `${added.join(' · ')}: in review`, position: 'top' });
        await page.waitForTimeout(BEAT * 2);
        await demo.speed({ factor: FAST });
      }
      return finished;
    },
    minutes,
    `${milestone.id}'s tasks and features`,
  );
  await demo.caption({ value: `Every ${milestone.id} task in review`, position: 'top' });
  await page.waitForTimeout(BEAT * 2);
  await showBoard(demo, page, 'operational');
  await page.waitForTimeout(BEAT);
};

/**
 * A person signs off every task of the milestone in review at once, through the operation the status control's Done
 * runs, so the list goes from all in review to all done in one beat. The caption shows once the list is on screen.
 */
const acceptMilestone = async (demo, page, milestone, caption) => {
  await openProjectTab(demo, page, 'tasks');
  if (caption) {
    await demo.caption(caption);
  }
  const state = await snapshot(page);
  const ids = tasksOf(state, milestone)
    .filter((task) => task.status === 'review')
    .map((task) => task.id);
  if (!state.ok || ids.length === 0) {
    throw new Error(`${milestone} has no task in review to sign off: ${JSON.stringify(state)}`);
  }
  await page.waitForTimeout(BEAT * 2);
  await page.evaluate(
    async ({ key, ids }) => {
      const space = dxos
        .spaces()
        .find((candidate) => candidate.id === (globalThis[key] ??= sessionStorage.getItem(key) ?? undefined));
      const tasks = await space.db.query(dxos.Filter.type(dxos.DXN.make('org.dxos.type.task'))).run();
      for (const task of tasks.filter((task) => ids.includes(task.id))) {
        await composer.invoke('org.dxos.operation.tasks.accept', { task: dxos.Ref.make(task) }, { spaceId: space.id });
      }
    },
    { key: TAKE_SPACE, ids },
  );
  await page.waitForFunction(
    async ({ key, ids }) => {
      const space = dxos
        .spaces()
        .find((candidate) => candidate.id === (globalThis[key] ??= sessionStorage.getItem(key) ?? undefined));
      const tasks = await space.db.query(dxos.Filter.type(dxos.DXN.make('org.dxos.type.task'))).run();
      return ids.every((id) => tasks.find((task) => task.id === id)?.status === 'done');
    },
    { key: TAKE_SPACE, ids },
    { timeout: 15_000 },
  );
  await page.waitForTimeout(BEAT);
};

/**
 * The review the milestone's check recorded, in the Spec companion's Review view, then one feature's card in the spec,
 * whose tag shows its status: after M-1, its feature with the most requirements left untested; after M-2, that feature
 * again and the Poll page.
 */
const readReview = async (demo, page, milestone) => {
  await openSpecCompanion(demo, page, 'review');
  await openSpecView(demo, page, 'review', 'review', 'Review');
  await page.getByTestId('verdict-card').first().waitFor({ state: 'visible', timeout: 15_000 });
  await demo.caption({
    value: `The agent's review of ${milestone.id}`,
    subtitle: 'A verdict for each requirement and the scenario',
    hold: BEAT * 4,
  });
  // The current status takes each item's verdict from its newest review, so the counts cover every milestone so far.
  const verdicts = await page
    .getByTestId('verdict-card')
    .evaluateAll((cards) =>
      cards.map((card) => ({ id: card.getAttribute('data-verdict'), status: card.getAttribute('data-status') })),
    );
  const done = verdicts.filter(({ status }) => status === 'done').length;
  const open = verdicts.length - done;
  await demo.caption(
    open > 0
      ? {
          value: `${done} done, ${open} untested`,
          subtitle: 'Untested: built, but no check covers it yet',
          hold: BEAT * 3,
        }
      : { value: `All ${done} verdicts done`, subtitle: 'A check covers every requirement', hold: BEAT * 3 },
  );
  await page.waitForTimeout(BEAT);
  // Requirement F-n.m belongs to feature F-n.
  const untested = (name) =>
    verdicts.filter(({ id, status }) => status !== 'done' && id?.startsWith(`${FEATURE_KEYS[name]}.`)).length;
  const show = async (name, subtitle) => {
    await jumpToFeature(page, name);
    const open = untested(name);
    await demo.caption({
      value: open > 0 ? `${name}: ${open} untested` : `${name}: every requirement done`,
      subtitle: subtitle(open),
      hold: BEAT * 4,
    });
    await page.waitForTimeout(BEAT * 4);
  };
  if (milestone.id === M1.id) {
    const feature = M1.features.reduce((best, name) => (untested(name) > untested(best) ? name : best), HEATMAP);
    await page.evaluate(([key, feature]) => sessionStorage.setItem(key, feature), [SHOWN_FEATURE, feature]);
    await show(feature, () => 'Operational all the same: its scenario passed on the Worker');
  } else {
    const feature = (await page.evaluate((key) => sessionStorage.getItem(key), SHOWN_FEATURE)) ?? HEATMAP;
    await show(feature, (open) =>
      open > 0 ? "M-2's check covers the pages, not M-1's features" : "M-2's check covers what M-1's left untested",
    );
    await show(POLL_PAGE, (open) =>
      open > 0 ? 'Operational: T-2 passed on the Worker' : `${ACCENT}: the accent colour is the theme's blue`,
    );
  }
  await closeCompanion(page);
};

/** Wheels the plank's content down `notches` at a time, `delay` ms apart, so the camera follows the scroll. */
const wheel = async (page, selector, notches, { delay = 120 } = {}) => {
  const box = await page.locator(selector).first().boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  for (let notch = 0; notch < notches; notch++) {
    await page.mouse.wheel(0, 120);
    await page.waitForTimeout(delay);
  }
};

const BUILDS = process.env.DX_POLL_BUILDS ?? join(homedir(), '.cache', 'availability-poll-builds');
const LOCAL_PORT = 8799;
const LOCAL = `http://127.0.0.1:${LOCAL_PORT}`;

/**
 * The environment the agent's code installs, builds and runs in: only what those need, and a home of its own, so it
 * sees none of the driver's credentials, in variables or in the files under the driver's home (a Cloudflare login, an
 * `.npmrc` token). npm's cache and proto's tools are shared, so installs stay offline and `node` resolves.
 */
const localEnv = () => {
  const home = join(BUILDS, '.home');
  mkdirSync(home, { recursive: true });
  const env = {
    HOME: home,
    npm_config_cache: process.env.npm_config_cache ?? join(homedir(), '.npm'),
    PROTO_HOME: process.env.PROTO_HOME ?? join(homedir(), '.proto'),
  };
  for (const name of ['LANG', 'PATH', 'SHELL', 'TERM', 'TMPDIR', 'USER']) {
    if (process.env[name] !== undefined) {
      env[name] = process.env[name];
    }
  }
  return env;
};

/**
 * `command` under macOS's `sandbox-exec`, which keeps the agent's code out of the driver's home: a new `HOME` alone
 * does not stop a script reading `~/.npmrc` by its path. It may write only its build directory and npm's cache, and
 * read proto's tools and `~/.prototools`; it may still look up any path, so resolving one through the home does not fail.
 */
const sandboxed = (command, args) => {
  if (process.platform !== 'darwin') {
    throw new Error("Trying the agent's code locally needs macOS's sandbox-exec to keep it out of the driver's home");
  }
  const { npm_config_cache: cache, PROTO_HOME: proto } = localEnv();
  mkdirSync(cache, { recursive: true });
  const path = (dir) => JSON.stringify(realpathSync(dir));
  const profile = [
    '(version 1)',
    '(allow default)',
    `(deny file-read* file-write* (subpath ${path(homedir())}))`,
    `(allow file-read* file-write* (subpath ${path(BUILDS)}) (subpath ${path(cache)}))`,
    // proto's shims read its user config beside the home's tool versions.
    `(allow file-read* (subpath ${path(proto)}) (literal ${JSON.stringify(join(realpathSync(homedir()), '.prototools'))}))`,
    '(allow file-read-metadata)',
  ].join('\n');
  return ['/usr/bin/sandbox-exec', ['-p', profile, command, ...args]];
};

const run = (command, args, cwd) =>
  promisify(execFile)(...sandboxed(command, args), {
    cwd,
    env: localEnv(),
    maxBuffer: 64 * 1024 * 1024,
    timeout: 600_000,
  });

/** Runs a shell command in the take's sandbox, through the same operation the agent uses. */
const sandboxExec = (page, command) =>
  page.evaluate(
    async ({ key, command }) => {
      const space = dxos
        .spaces()
        .find((candidate) => candidate.id === (globalThis[key] ??= sessionStorage.getItem(key) ?? undefined));
      const sandboxes = await space.db.query(dxos.Filter.type(dxos.DXN.make('org.dxos.type.sandbox'))).run();
      const sandbox = sandboxes.find((candidate) => candidate.name === 'availability-poll');
      return composer.invoke(
        'org.dxos.operation.sandbox.exec',
        { sandbox: dxos.Ref.make(sandbox), command, timeout: 290_000 },
        { spaceId: space.id },
      );
    },
    { key: TAKE_SPACE, command },
  );

/** Bytes of the archive read per exec; a sandbox caps an exec's output, so a whole tree in one read comes back empty. */
const PULL_CHUNK = 256 * 1024;

/** Copies the agent's working tree out of the sandbox, without its installs, builds and history, into a new directory. */
const pullBuild = async (page, milestone) => {
  const archive = '/tmp/poll-build.tgz';
  const packed = await sandboxExec(
    page,
    `cd /workspace/poll && tar czf ${archive} --exclude=./node_modules --exclude=./.wrangler --exclude=./dist ` +
      `--exclude=./.git . && wc -c < ${archive}`,
  );
  const size = Number(packed.stdout.trim());
  if (packed.exitCode !== 0 || !(size > 0)) {
    throw new Error(
      `The sandbox's working tree could not be packed (${packed.exitCode}): ${String(packed.stderr ?? '').slice(0, 400)}`,
    );
  }
  const chunks = [];
  for (let offset = 0; offset < size; offset += PULL_CHUNK) {
    const expected = Math.min(PULL_CHUNK, size - offset);
    let chunk;
    // An exec can succeed with empty output; read the chunk again rather than fail the take.
    for (let attempt = 0; attempt < 3 && chunk?.length !== expected; attempt++) {
      const { stdout, exitCode } = await sandboxExec(
        page,
        `dd if=${archive} bs=${PULL_CHUNK} skip=${offset / PULL_CHUNK} count=1 2>/dev/null | base64 -w0`,
      );
      if (exitCode !== 0) {
        throw new Error(`The sandbox's archive could not be read at ${offset} (${exitCode})`);
      }
      chunk = Buffer.from(String(stdout ?? '').trim(), 'base64');
    }
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  if (bytes.length !== size) {
    throw new Error(`Read ${bytes.length} of the archive's ${size} bytes`);
  }
  const dir = join(BUILDS, `${milestone}-${Date.now()}`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}.tgz`, bytes);
  await run('tar', ['xzf', `${dir}.tgz`, '-C', dir]);
  rmSync(`${dir}.tgz`);
  if (!existsSync(join(dir, 'package.json'))) {
    throw new Error(`The sandbox's /workspace/poll has no package.json; see ${dir}`);
  }
  return dir;
};

/**
 * The local `wrangler dev`, kept between steps so the next milestone's build replaces it. The driver imports this
 * script afresh for every `run`, so the handle lives on `globalThis`, where a later run's import finds it.
 */
const serving = (globalThis[Symbol.for('autocue.availabilityPoll.serving')] ??= { process: undefined, hooked: false });

/** Signals the served Worker's process group; `exited` settles once its process has gone. */
const stopServing = () => {
  const child = serving.process;
  serving.process = undefined;
  if (!child || child.exitCode !== null || child.signalCode !== null) {
    return Promise.resolve();
  }
  const exited = new Promise((resolve) => child.once('exit', resolve));
  try {
    process.kill(-child.pid, 'SIGTERM');
  } catch {}
  return exited;
};
if (!serving.hooked) {
  serving.hooked = true;
  process.on('exit', stopServing);
}

const answers = () =>
  fetch(LOCAL, { signal: AbortSignal.timeout(2_000) }).then(
    (response) => response.ok,
    () => false,
  );

/** Installs and builds the pulled code, then serves it with `wrangler dev` until it answers. */
const serveBuild = async (dir) => {
  await Promise.race([stopServing(), new Promise((resolve) => setTimeout(resolve, 10_000))]);
  // workerd can hold the port a moment after wrangler exits.
  for (let attempt = 0; attempt < 10 && (await answers()); attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  // A take whose driver was killed leaves its `wrangler dev` holding the port, which would answer for this build.
  if (await answers()) {
    throw new Error(`${LOCAL} already answers; stop the wrangler dev that holds port ${LOCAL_PORT}`);
  }
  const seed = process.env.DX_POLL_NODE_MODULES;
  if (seed && existsSync(seed) && !existsSync(join(dir, 'node_modules'))) {
    cpSync(seed, join(dir, 'node_modules'), { recursive: true, verbatimSymlinks: true });
  }
  await run('npm', ['install', '--prefer-offline', '--no-audit', '--no-fund'], dir);
  // The agent may build in the sandbox with `vite build` and leave the package without a build script.
  const { scripts } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  if (scripts?.build) {
    await run('npm', ['run', 'build'], dir);
  } else if (['js', 'mjs', 'ts'].some((ext) => existsSync(join(dir, `vite.config.${ext}`)))) {
    await run('npx', ['vite', 'build'], dir);
  }
  const log = openSync(join(dir, 'wrangler-dev.log'), 'a');
  serving.process = spawn(...sandboxed('npx', ['wrangler', 'dev', '--port', String(LOCAL_PORT), '--ip', '127.0.0.1']), {
    cwd: dir,
    env: localEnv(),
    detached: true,
    stdio: ['ignore', log, log],
  });
  for (let attempt = 0; attempt < 120; attempt++) {
    if (await answers()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  throw new Error(`wrangler dev did not answer on ${LOCAL}; see ${join(dir, 'wrangler-dev.log')}`);
};

const T1 = {
  title: 'Design review',
  minutes: 60,
  slots: ['2026-06-01', '2026-06-02'].flatMap((date) => ['09', '10', '11', '12'].map((hour) => `${date}T${hour}:00Z`)),
  marks: { Ana: ['s1', 's2', 's3'], Ben: ['s2', 's3', 's6', 's7'], Chika: ['s3', 's6', 's7'] },
  free: [1, 2, 3, 0, 0, 2, 2, 0],
  best: { id: 's3', start: '2026-06-01T11:00Z' },
};

/** T-1's best slot, s3, is Monday at 11:00: the first day's third row. */
const BEST_CELL = { column: 0, row: 2 };

/**
 * Runs scenario T-1 against the local Worker as terminal lines, each a request or a check; `passed` says whether every
 * check held, and `id` is the poll it made.
 */
/** An instant to the minute, `2026-06-01T11:00Z`, however the Worker writes it. */
const minuteOf = (instant) => {
  const time = Date.parse(instant);
  return Number.isNaN(time) ? instant : new Date(time).toISOString().slice(0, 16) + 'Z';
};

const checkT1 = async () => {
  // The deadline covers the body too: a Worker that sends its headers and stalls fails the request.
  const api = async (path, method = 'GET', body) => {
    try {
      const response = await fetch(`${LOCAL}${path}`, {
        method,
        signal: AbortSignal.timeout(10_000),
        ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}),
      });
      const text = await response.text();
      let json;
      try {
        json = JSON.parse(text);
      } catch {}
      return { status: response.status, ok: response.ok, body: json };
    } catch (error) {
      throw new Error(`${method} ${path} on ${LOCAL} did not answer: ${error.message}`);
    }
  };
  // A request line is marked only when it fails, so a passing run reads as before.
  const lines = [];
  const created = await api('/api/polls', 'POST', { title: T1.title, minutes: T1.minutes, slots: T1.slots });
  const id = created.body?.id;
  lines.push({
    text: `POST /api/polls  "${T1.title}", 8 slots  → ${created.status}`,
    ...(created.status === 201 && id ? {} : { ok: false }),
  });
  if (lines.at(-1).ok === false) {
    return { id: undefined, passed: false, lines };
  }
  for (const [name, slots] of Object.entries(T1.marks)) {
    const saved = await api(`/api/polls/${id}/marks/${name}`, 'PUT', { slots });
    lines.push({
      text: `PUT  marks/${name.padEnd(6)}${slots.join(' ').padEnd(13)}→ ${saved.status}`,
      ...(saved.ok ? {} : { ok: false }),
    });
  }
  const read = await api(`/api/polls/${id}`);
  if (!read.ok) {
    lines.push({ text: `GET  /api/polls/${id.slice(0, 12)}…  → ${read.status}`, ok: false });
  }
  const poll = read.body ?? {};
  const best = poll.slots?.find((slot) => slot.id === poll.best);
  const checks = [
    [
      'respondents',
      // T-1 states names, not the type; the agent's review judges the shape. The order is the first saves'.
      poll.respondents?.map((respondent) => (typeof respondent === 'string' ? respondent : respondent.name)).join(', '),
      'Ana, Ben, Chika',
    ],
    ['free counts', poll.slots?.map((slot) => slot.free.length).join(' '), T1.free.join(' ')],
    ['best slot', best && `${best.id}, ${minuteOf(best.start)}`, `${T1.best.id}, ${T1.best.start}`],
  ];
  for (const [label, actual, expected] of checks) {
    lines.push({ text: `${label.padEnd(12)} ${actual ?? '—'}`, ok: actual === expected });
  }
  const passed =
    lines.every((line) => line.ok !== false) && checks.every(([, actual, expected]) => actual === expected);
  return { id, passed, lines };
};

const WINDOW = 'autocue-window';

/**
 * Fills the screen, below the captions and cursor, with a terminal of `lines` typed in one by one or a browser on
 * `url`, so it cannot be mistaken for part of the app. Its title bar names what it shows.
 */
const openWindow = (page, { title, url }) =>
  page.evaluate(
    ({ id, title, url }) => {
      document.getElementById(id)?.remove();
      const frame = document.createElement('div');
      frame.id = id;
      frame.style.cssText =
        'position:fixed;inset:0;z-index:2147483000;display:flex;flex-direction:column;overflow:hidden;' +
        'background:#0d1117;font:20px/1.6 ui-monospace,SFMono-Regular,Menlo,monospace;color:#e6edf3';
      const bar = document.createElement('div');
      bar.style.cssText =
        'display:flex;align-items:center;gap:8px;padding:12px 18px;background:#161b22;border-bottom:1px solid #30363d;' +
        'font:15px system-ui,sans-serif;color:#8b949e';
      for (const color of ['#ff5f57', '#febc2e', '#28c840']) {
        const dot = document.createElement('span');
        dot.style.cssText = `width:12px;height:12px;border-radius:50%;background:${color}`;
        bar.append(dot);
      }
      const label = document.createElement('span');
      label.style.cssText = 'margin-left:10px';
      label.textContent = title;
      bar.append(label);
      frame.append(bar);
      if (url) {
        // The agent's pages take about half the frame's width, so the page is laid out smaller and scaled up to fill
        // it; CSS zoom would misplace its tooltips.
        const view = document.createElement('div');
        view.style.cssText = 'flex:1;position:relative;overflow:hidden';
        const iframe = document.createElement('iframe');
        iframe.src = url;
        iframe.style.cssText =
          'position:absolute;top:0;left:0;width:calc(100% / 1.5);height:calc(100% / 1.5);border:0;' +
          'background:#0d1117;transform:scale(1.5);transform-origin:0 0';
        view.append(iframe);
        frame.append(view);
        // The page is another site, which reaches the recording only when this page repaints; a title bar pixel that
        // changes every frame keeps the video in step with it.
        const pulse = document.createElement('span');
        pulse.style.cssText = 'width:1px;height:1px;margin-left:auto';
        bar.append(pulse);
        const beat = () => {
          if (pulse.isConnected) {
            pulse.style.background = pulse.style.background === 'rgb(22, 27, 34)' ? '#161b23' : '#161b22';
            requestAnimationFrame(beat);
          }
        };
        requestAnimationFrame(beat);
      } else {
        const body = document.createElement('pre');
        body.dataset.part = 'lines';
        body.style.cssText = 'flex:1;margin:0;padding:32px 40px;overflow:hidden;white-space:pre';
        frame.append(body);
      }
      document.body.append(frame);
    },
    { id: WINDOW, title, url },
  );

/** Adds a line to the open terminal window; `ok` marks it passed or failed. */
const printLine = (page, { text, ok }) =>
  page.evaluate(
    ({ id, text, ok }) => {
      const line = document.createElement('div');
      if (ok !== undefined) {
        const mark = document.createElement('span');
        mark.style.color = ok ? '#3fb950' : '#f85149';
        mark.textContent = ok ? '✓ ' : '✗ ';
        line.append(mark);
      }
      line.append(text);
      if (text.startsWith('$')) {
        line.style.color = '#79c0ff';
      }
      document.querySelector(`#${id} [data-part="lines"]`)?.append(line);
    },
    { id: WINDOW, text, ok },
  );

const closeWindow = (page) => page.evaluate((id) => document.getElementById(id)?.remove(), WINDOW);

/** The browser window's page, for driving the served build. */
const inWindow = (selector) => `#${WINDOW} iframe >> internal:control=enter-frame >> ${selector}`;

/** Opens the browser window on `url` and waits for its page to draw, since the first load of a build takes seconds. */
const openBrowser = async (page, { title, url }) => {
  await openWindow(page, { title, url });
  await page
    .locator(inWindow(':is(input, button, h1, h2)'))
    .first()
    .waitFor({ state: 'visible', timeout: 30_000 })
    .catch(() => {});
};

/**
 * Throws unless the poll page in the browser window paints all three accents the changed F-5.7 names with the theme's
 * pink token, each in its own region: Ben's marked cells, the group grid's heat-map shades and a best cell's outline.
 * `DX_POLL_BUILD` can name a build from before the fix, or one that recoloured only part of the page, whose T-1 still
 * passes. The template asks for inline cell backgrounds only, so colours are read as computed, except the heat map's,
 * whose `color-mix` shades are found by the token in their inline style.
 */
const assertPinkAccent = async (page) => {
  const deadline = Date.now() + 10_000;
  let missing;
  do {
    const tagged =
      (await tagCells(page, 'Your availability', 'yours')) && (await tagCells(page, 'Group availability', 'group'));
    missing = tagged
      ? await page
          .locator(inWindow('body'))
          .evaluate((body, best) => {
            const probe = body.ownerDocument.createElement('span');
            probe.style.background = 'var(--color-pink-bg)';
            probe.style.color = 'var(--color-pink-bg)';
            body.append(probe);
            const { backgroundColor: pinkBackground, color: pink } = getComputedStyle(probe);
            probe.remove();
            const within = (prefix) =>
              [...body.querySelectorAll(`[data-autocue-cell^="${prefix}-"]`)].flatMap((cell) => [
                cell,
                ...cell.querySelectorAll('*'),
              ]);
            const accents = {
              'marked cells': within('yours').some(
                (element) => getComputedStyle(element).backgroundColor === pinkBackground,
              ),
              'heat map': within('group').some((element) =>
                /color-mix\([^;]*--color-pink-bg/.test(element.getAttribute('style') ?? ''),
              ),
              "best slot's outline": [`yours-${best}`, `group-${best}`].some((id) => {
                const cell = body.querySelector(`[data-autocue-cell="${id}"]`);
                return (
                  cell &&
                  [cell, ...cell.querySelectorAll('*')].some((element) => {
                    const style = getComputedStyle(element);
                    return (
                      (style.outlineStyle !== 'none' && style.outlineColor === pink) ||
                      (style.borderTopStyle !== 'none' && style.borderTopColor === pink)
                    );
                  })
                );
              }),
            };
            return Object.keys(accents).filter((accent) => !accents[accent]);
          }, `${BEST_CELL.column}-${BEST_CELL.row}`)
          .catch((error) => [String(error)])
      : ['the two grids'];
    if (missing.length > 0) {
      await page.waitForTimeout(250);
    }
  } while (missing.length > 0 && Date.now() < deadline);
  if (missing.length > 0) {
    throw new Error(`The poll page on ${LOCAL} does not paint with --color-pink-bg: ${missing.join(', ')}`);
  }
};

const GRID_TITLES = ['Your availability', 'Group availability'];

/**
 * Tags the cells of the grid in the poll page's card titled `title` as `data-autocue-cell="<prefix>-<column>-<row>"`,
 * and returns the grid's size, or nothing when the page has no such grid. The agent writes the page, so a grid's cells
 * are found as the card's largest set of equal boxes at least 2rem tall, which F-5.2 asks for, holding no day or time.
 * M-1's page has no cards: its headings and tables are siblings, so the grid is what follows the heading up to the
 * other grid's title.
 */
const tagCells = (page, title, prefix) =>
  page
    .locator(inWindow('body'))
    .evaluate(
      (body, { title, prefix, others }) => {
        const heading = [...body.querySelectorAll('*')].find(
          (element) => element.childElementCount === 0 && element.textContent.trim().startsWith(title),
        );
        const holdsOther = (element) => others.some((other) => element.textContent.includes(other));
        let card = heading;
        while (card?.parentElement && card.getBoundingClientRect().height < 120 && !holdsOther(card.parentElement)) {
          card = card.parentElement;
        }
        if (!card) {
          return undefined;
        }
        const scope = [card];
        const bare = card.getBoundingClientRect().height < 120;
        for (let next = card.nextElementSibling; bare && next && !holdsOther(next); next = next.nextElementSibling) {
          scope.push(next);
        }
        const elements = scope.flatMap((element) => [...element.querySelectorAll('*')]);
        const isCell = (element) => {
          const { width, height } = element.getBoundingClientRect();
          return height >= 24 && width >= 30 && !/\d{2}:\d{2}|[A-Z][a-z]{2} \d/.test(element.textContent);
        };
        const sizes = {};
        for (const element of elements.filter(isCell)) {
          const { width, height } = element.getBoundingClientRect();
          (sizes[`${Math.round(width)}x${Math.round(height)}`] ??= []).push(element);
        }
        let cells = Object.values(sizes).sort((a, b) => b.length - a.length)[0] ?? [];
        // A table's cells differ by a pixel or two, with the best cell's outline and the headers' widths.
        if (cells.length < 4) {
          cells = elements.filter((element) => element.tagName === 'TD' && isCell(element));
        }
        if (cells.length < 4) {
          return undefined;
        }
        const edges = (axis) =>
          [...new Set(cells.map((cell) => Math.round(cell.getBoundingClientRect()[axis])))].sort((a, b) => a - b);
        const [xs, ys] = [edges('x'), edges('y')];
        for (const cell of cells) {
          const { x, y } = cell.getBoundingClientRect();
          cell.dataset.autocueCell = `${prefix}-${xs.indexOf(Math.round(x))}-${ys.indexOf(Math.round(y))}`;
        }
        return { columns: xs.length, rows: ys.length };
      },
      { title, prefix, others: GRID_TITLES.filter((other) => other !== title) },
    )
    .catch(() => undefined);

const cell = (prefix, column, row) => inWindow(`[data-autocue-cell="${prefix}-${column}-${row}"]`);

/** Scrolls the poll page to its foot, where the roster is, and holds on it with the caption up top, out of its way. */
const showRoster = async (demo, page, caption) => {
  await page
    .locator(inWindow('body'))
    .evaluate((body) => body.ownerDocument.scrollingElement.scrollTo({ top: 1e6, behavior: 'smooth' }))
    .catch(() => {});
  await page.waitForTimeout(BEAT);
  await demo.caption({ ...caption, position: 'top', hold: BEAT * 4 });
  await page.waitForTimeout(BEAT * 4);
};

/** Scrolls the poll page back to its grids and holds on them with the caption up top. */
const showGrids = async (demo, page, caption) => {
  await page
    .locator(inWindow('body'))
    .evaluate((body) => body.ownerDocument.scrollingElement.scrollTo({ top: 0, behavior: 'smooth' }))
    .catch(() => {});
  await page.waitForTimeout(BEAT);
  await demo.caption({ ...caption, position: 'top', hold: BEAT * 4 });
  await page.waitForTimeout(BEAT * 4);
};

/**
 * Walks the T-1 poll as Ben, slowly enough to read: the two grids, a hover on the best slot for who is free, a drag down
 * Tuesday that marks it in one save, and the roster. M-1's plain page shows who is free in a native tooltip, which a
 * recording does not capture, so its walk has no hover; a page without the grids is held on instead.
 */
const showPoll = async (demo, page, milestone) => {
  const plain = milestone === M1.id;
  const yours = await tagCells(page, 'Your availability', 'yours');
  const group = await tagCells(page, 'Group availability', 'group');
  await demo.caption(
    group && plain
      ? {
          value: "Ben's grid and the group's heat map",
          subtitle: "It works, on the browser's default styles",
          hold: BEAT * 4,
          position: 'top',
        }
      : group
        ? {
            value: "Ben's grid beside the group's",
            subtitle: 'Each slot shaded by how many are free; the best slot outlined',
            hold: BEAT * 4,
            position: 'top',
          }
        : {
            value: 'The heat map and the best slot',
            subtitle: "M-1's plain page; M-2 lays it out to the spec",
            hold: BEAT * 4,
            position: 'top',
          },
  );
  await page.waitForTimeout(BEAT * 4);
  if (group && !plain) {
    await demo.hover({ selector: cell('group', BEST_CELL.column, BEST_CELL.row), label: 'Mon 11:00' });
    await demo.caption({
      value: 'Hover a slot to see who is free',
      subtitle: 'Mon 11:00: all three',
      hold: BEAT * 3,
      position: 'top',
    });
    await page.waitForTimeout(BEAT * 3);
  }
  if (yours?.columns > 1) {
    await demo.caption({
      value: 'Ben drags down Tuesday',
      subtitle: 'Every cell it crosses is marked, then saved once',
      hold: BEAT * 4,
      position: 'top',
    });
    await demo.drag({
      from: cell('yours', 1, 0),
      to: cell('yours', 1, yours.rows - 1),
      label: 'Tuesday',
      steps: 30,
      stepDelay: 40,
    });
    await page.waitForTimeout(BEAT * 4);
  }
  if (group) {
    await showRoster(demo, page, {
      value: 'Everyone who answered',
      subtitle: 'How many slots each marked; Ben is the reader',
    });
  }
};

/** How many times the agent may be asked to repair a build before the take fails. */
const REPAIRS = 3;

/**
 * What is wrong with the served build, or nothing: T-1 against its API, then T-1's poll page loaded in a tab the
 * recorder does not see, which fails on an uncaught error or a page that renders nothing.
 */
const buildProblem = async (page) => {
  // A check that throws (the API never answers, or answers in the wrong shape) is a failing build too, so it reaches
  // the repair prompt rather than ending the take.
  let result;
  try {
    result = await checkT1();
  } catch (err) {
    return `scenario T-1 could not run against it: ${String(err?.message ?? err).slice(0, 300)}`;
  }
  const { id, passed, lines } = result;
  if (!passed) {
    return `scenario T-1 fails against it: ${JSON.stringify(lines.filter((line) => line.ok === false))}`;
  }
  const probe = await page.context().newPage();
  try {
    const errors = [];
    probe.on('pageerror', (error) => errors.push(String(error.message ?? error).slice(0, 300)));
    // A page that never finishes loading is a failing build too, for the repair prompt.
    const response = await probe.goto(`${LOCAL}/p/${id}`, { waitUntil: 'load', timeout: 30_000 }).catch((err) => err);
    if (response instanceof Error) {
      return `the poll page at /p/<id> did not load: ${String(response.message).slice(0, 300)}`;
    }
    if (response && !response.ok()) {
      return `the poll page at /p/<id> answers HTTP ${response.status()}`;
    }
    await probe.waitForTimeout(3_000);
    const text = await probe.evaluate(() => document.body.innerText.trim().length).catch((err) => err);
    if (text instanceof Error) {
      return `the poll page at /p/<id> could not be read: ${String(text.message).slice(0, 300)}`;
    }
    if (errors.length > 0) {
      return `the poll page at /p/<id> throws on load: ${errors[0]}`;
    }
    if (text === 0) {
      return 'the poll page at /p/<id> renders nothing';
    }
    return undefined;
  } finally {
    await probe.close().catch(() => {});
  }
};

/**
 * Pulls and serves the agent's build for `milestone` and returns its directory once it passes {@link buildProblem}.
 * A failing build goes back to the agent in a fresh chat, left out of the cut, and is pulled again once the agent has
 * fixed and redeployed it.
 */
const servePassingBuild = async (demo, page, milestone) => {
  for (let attempt = 0; ; attempt++) {
    const dir = await pullBuild(page, milestone);
    await serveBuild(dir);
    const problem = await buildProblem(page);
    if (!problem) {
      return dir;
    }
    if (attempt === REPAIRS) {
      throw new Error(`${milestone}'s build still fails after ${REPAIRS} repairs: ${problem}`);
    }
    await demo.speed({ factor: 0 });
    await stopServing();
    await freshChat(page);
    await ask(
      demo,
      page,
      `The poll Worker in /workspace/poll fails: ${problem}. Fix it, check the poll page renders in a browser, ` +
        'run scenario T-1 again and redeploy.',
    );
    // The agent works while the prompt's send button reads "Stop processing"; its fix is in the sandbox after.
    const busy = page.locator(DECK_COMPANION).getByRole('button', { name: 'Stop processing' });
    await page.waitForTimeout(30_000);
    const deadline = Date.now() + 45 * 60_000;
    while (Date.now() < deadline && (await visible(busy, 1_000))) {
      await page.waitForTimeout(15_000);
    }
    await closeCompanion(page);
    await demo.speed({ factor: FAST });
  }
};

/**
 * Pulls the milestone's build from the sandbox and serves it here, fast-forwarded; then runs T-1 against it in a
 * terminal and opens the T-1 poll as Ben in a browser, after the new poll page unless `newPage` is false. `poll` walks
 * the T-1 poll.
 */
const tryLocally = async (
  demo,
  page,
  milestone,
  { caption = `Try ${milestone} on this machine`, newPage = true, poll = showPoll } = {},
) => {
  await demo.caption({
    value: caption,
    subtitle: "The agent's code, pulled from its sandbox",
    // The Gantt chart's captions sit at the top, where the served pages have their headings.
    position: 'bottom',
  });
  await demo.speed({ factor: FAST });
  // `DX_POLL_BUILD` re-serves a build pulled earlier, to re-record this step without building again.
  if (process.env.DX_POLL_BUILD) {
    await serveBuild(process.env.DX_POLL_BUILD);
  } else {
    await servePassingBuild(demo, page, milestone);
  }
  await demo.speed({ factor: 1 });
  await openWindow(page, { title: `Terminal — ${milestone} on wrangler dev, ${LOCAL}` });
  await demo.caption({
    value: 'Scenario T-1, on this machine',
    subtitle: "Outside Composer: the agent's Worker on wrangler dev",
  });
  await printLine(page, { text: "$ wrangler dev  # the agent's Worker, built here" });
  await printLine(page, { text: `Ready on ${LOCAL}` });
  await page.waitForTimeout(BEAT);
  await printLine(page, { text: '$ check scenario T-1' });
  const { id, passed, lines } = await checkT1();
  for (const line of lines) {
    await printLine(page, line);
    await page.waitForTimeout(line.ok === undefined ? 400 : 700);
  }
  await printLine(page, { text: passed ? 'T-1 passed' : 'T-1 FAILED', ok: passed });
  await page.waitForTimeout(BEAT * 3);
  if (newPage) {
    await openBrowser(page, { title: `${LOCAL}/  —  the new poll page`, url: `${LOCAL}/` });
    await demo.caption({
      value: 'The new poll page',
      subtitle:
        milestone === M1.id
          ? 'A title, a slot length and the slots, plainly'
          : 'A title and slot length, then the days and hours',
      hold: BEAT * 4,
    });
    await page.waitForTimeout(BEAT * 2);
    const title = inWindow('input:not([type]), input[type="text"]');
    if (await visible(page.locator(title), 5_000)) {
      await demo.click({ selector: `${title} >> nth=0`, label: 'Title' });
      await page.keyboard.type('Team offsite', { delay: 80 });
      await page.waitForTimeout(BEAT * 3);
    }
  }
  if (id) {
    await openBrowser(page, { title: `${LOCAL}/p/${id.slice(0, 12)}…  —  the T-1 poll`, url: `${LOCAL}/p/${id}` });
    await demo.caption({
      value: 'The T-1 poll, as Ben',
      subtitle: 'Ana and Chika have answered; Ben gives his name',
      hold: BEAT * 3,
    });
    await page.waitForTimeout(BEAT * 2);
    // The page asks a visitor's name first; the agent builds the form, so the first text field is the best guess.
    const name = page.locator(inWindow('input:not([type]), input[type="text"]')).first();
    if (await visible(name, 5_000)) {
      await demo.click({ selector: inWindow('input:not([type]), input[type="text"]') + ' >> nth=0', label: 'Name' });
      await page.keyboard.type('Ben', { delay: 60 });
      await page.keyboard.press('Enter');
      // A name field outside a form ignores Enter, so the page's button takes the click instead.
      await page.waitForTimeout(BEAT / 2);
      if (await name.isVisible().catch(() => false)) {
        await demo.click({ selector: `${inWindow('button')} >> nth=0`, label: 'Continue' });
      }
    }
    await page.waitForTimeout(BEAT);
    await poll(demo, page, milestone);
  }
  await closeWindow(page);
  if (!passed) {
    throw new Error(`T-1 failed against ${milestone}'s local build: ${JSON.stringify(lines)}`);
  }
};

export const steps = [
  {
    name: 'Prep (off camera): dismiss notices, hide help panels, pick the model',
    setup: true,
    run: async ({ demo, page }) => {
      // A cold dev server transforms modules on first request, so the sidebar can take minutes.
      await page
        .locator('[data-testid="treeView.appSettings"]')
        .first()
        .waitFor({ state: 'visible', timeout: 300_000 });
      const notice = page.locator(
        '[data-testid="org.dxos.plugin.observability.notice"] button:not(:has-text("Settings"))',
      );
      if (await visible(notice, 8_000)) {
        await notice.first().click();
      }
      await demo.click({ selector: '[data-testid="treeView.appSettings"]', hud: false });
      await page.waitForURL(/dxos:settings/, { timeout: 10_000 });
      await demo.click({ selector: '[data-testid="settings.org.dxos.plugin.support"]', hud: false });
      const hideHelp = page.getByRole('switch', { name: 'Hide help panels' });
      await hideHelp.waitFor({ state: 'attached', timeout: 10_000 });
      if (!(await hideHelp.isChecked())) {
        // The input is visually hidden; its switch label takes the click.
        await hideHelp.locator('xpath=ancestor::label[1]').click();
        for (let attempt = 0; attempt < 20 && !(await hideHelp.isChecked()); attempt++) {
          await page.waitForTimeout(250);
        }
      }
      // A delegated chat runs on the settings' default model, not the chat picker's.
      await demo.click({ selector: '[data-testid="settings.org.dxos.plugin.assistant"]', hud: false });
      await demo.click({ selector: 'role=combobox[name="Remote language model"]', hud: false });
      await demo.click({ selector: `role=option[name="${MODEL}"]`, hud: false });
      await page.locator('role=combobox[name="Remote language model"]', { hasText: MODEL }).waitFor();
      // A space shows as pending until it has opened, and a pending one does not navigate.
      await page.locator('[data-testid="spacePlugin.space"]').first().waitFor({ state: 'visible', timeout: 120_000 });
      await demo.click({ selector: '[data-testid="spacePlugin.space"] >> nth=0', hud: false });
      await closeCompanion(page);
      await demo.cut();
    },
  },
  {
    name: 'Create a space from the Availability Poll template',
    done: async ({ page }) =>
      page.evaluate((key) => Boolean(globalThis[key] ?? sessionStorage.getItem(key)), TAKE_SPACE).catch(() => false),
    run: async ({ demo, page }) => {
      await demo.title({
        value: 'Availability Poll',
        subtitle: 'From a spec to a Worker, milestone by milestone',
        hold: 3_600,
      });
      await demo.caption({ value: 'Start from the Availability Poll template' });
      await demo.click({ selector: '[data-testid="spacePlugin.addSpace"]', label: 'Add space' });
      await demo.click({ selector: 'role=menuitem[name="Create space"]', label: 'Create space' });
      // The list fills in as plugins contribute their templates, and a click during that re-render selects nothing.
      const option = `[data-testid="create-space-dialog"] [role="option"]:has-text("${TEMPLATE}")`;
      const selected = page.locator(`${option}[aria-selected="true"]`);
      for (let attempt = 0; attempt < 4 && !(await visible(selected, 1_500)); attempt++) {
        await demo.click({ selector: option, label: TEMPLATE });
      }
      await selected.first().waitFor({ state: 'visible', timeout: 5_000 });
      await page.waitForTimeout(BEAT);
      const before = await page.evaluate(() => dxos.spaces().map((space) => space.id));
      await demo.click({ selector: '[data-testid="create-space-dialog"] button:has-text("Create")', label: 'Create' });
      await page.waitForFunction(
        ({ before, key }) => {
          const created = dxos.spaces().find((space) => !before.includes(space.id));
          if (created) {
            globalThis[key] = created.id;
            sessionStorage.setItem(key, created.id);
          }
          return created !== undefined;
        },
        { before, key: TAKE_SPACE },
        { timeout: 60_000 },
      );
      await page.getByTestId('org.dxos.type.project.section').first().waitFor({ state: 'visible', timeout: 60_000 });
      await closeCompanion(page);
      await showProject(page);
    },
  },
  {
    name: 'Show what the project builds',
    run: async ({ demo, page }) => {
      await openProjectTab(demo, page, 'overview');
      await demo.caption({
        value: 'A When2meet-style poll on Cloudflare Workers',
        subtitle: 'Respondents mark the hours they are free; the poll finds the best slot',
        hold: BEAT * 3,
      });
      await page
        .locator(`${ARTIFACTS} :text-is("${DESIGN_DOC}")`)
        .first()
        .waitFor({ state: 'visible', timeout: 15_000 });
      await demo.caption({ value: 'Design docs and diagrams come with the spec' });
      await page.locator(ARTIFACTS).first().scrollIntoViewIfNeeded();
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'Open a design doc',
    run: async ({ demo, page }) => {
      await demo.click({ selector: `${ARTIFACTS} :text-is("${DESIGN_DOC}") >> nth=0`, label: DESIGN_DOC });
      await demo.caption({
        value: 'Each poll is its own Durable Object',
        subtitle: "One writer per poll, so two saves can't lose each other's marks",
        hold: BEAT * 4,
      });
      await wheel(page, '[data-testid="deck.plank"] .cm-content', 4);
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'Open the spec',
    run: async ({ demo, page }) => {
      await openProjectTab(demo, page, 'document');
      await demo.caption({ value: 'The spec, as the agent reads it', subtitle: 'Features, milestones and scenarios' });
      await reveal(page, { label: 'F-1' }, { smooth: true });
      await demo.caption({
        value: 'Each feature lists its requirements',
        subtitle: 'F-1: a poll lives in a Durable Object of its own',
        hold: BEAT * 4,
      });
      await page.waitForTimeout(BEAT * 3);
      await reveal(page, { text: 'The work ships in this order' }, { smooth: true });
      await demo.caption({
        value: 'The spec stages the work as milestones',
        subtitle: 'This take builds M-1 and M-2',
        hold: BEAT * 4,
      });
      await page.waitForTimeout(BEAT * 3);
      await reveal(page, { label: 'T-1' }, { smooth: true });
      await demo.caption({
        value: 'Each milestone ends in a scenario',
        subtitle: 'T-1: three respondents, eight slots, one best slot',
        hold: BEAT * 4,
      });
      await page.waitForTimeout(BEAT * 3);
      await wheel(page, SCROLLER, 3, { delay: 600 });
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'Open a feature',
    run: async ({ demo, page }) => {
      await openProjectTab(demo, page, 'document');
      await reveal(page, { label: FEATURE_KEYS[HEATMAP] }, { smooth: true });
      await demo.caption({
        value: 'Each feature is a block of the spec',
        subtitle: 'Its requirements, what it depends on, and its status: planned',
        hold: BEAT * 4,
      });
      await page.waitForTimeout(BEAT * 4);
      await showBoard(demo, page, 'planned');
      await demo.caption({
        value: 'The Board: every feature by its status',
        subtitle: 'The status moves as the work is checked',
        hold: BEAT * 4,
      });
      await page.waitForTimeout(BEAT * 4);
      await closeCompanion(page);
    },
  },
  {
    name: 'Plan M-1 from the spec',
    done: async ({ page }) => planned(M1)(await snapshot(page)),
    run: async ({ demo, page }) => {
      await demo.caption({ value: 'Ask the agent to plan the first milestone' });
      await ask(demo, page, planPrompt(M1.id));
      await demo.caption({
        value: 'The agent reads the spec and files the tasks',
        subtitle: `Sped up ${PLAN_SPEED}x`,
        position: 'top',
      });
      await waitFor(demo, page, planned(M1), 3, 'the M-1 plan', PLAN_SPEED);
      await page.waitForTimeout(BEAT * 2);
      await closeCompanion(page);
      await demo.caption({
        value: 'One task per feature, then a check',
        subtitle: 'Each linked to the feature it moves',
      });
      await page.waitForTimeout(BEAT * 3);
    },
  },
  {
    name: 'Delegate M-1',
    done: async ({ page }) => tasksOf(await snapshot(page), M1.id).some((task) => task.assigned),
    run: async ({ demo, page }) => {
      await demo.caption({ value: 'Hand M-1 to the agent' });
      await delegateMilestone(demo, page, M1.id);
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'Watch M-1 ship',
    done: async ({ page }) => shipped(M1)(await snapshot(page)),
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'The agent builds, deploys and checks M-1',
        subtitle: 'In a sandbox, fast-forwarded',
        // The Gantt chart fills the foot of the plank, where a caption would sit.
        position: 'top',
      });
      await watchMilestone(demo, page, M1, 20);
      await demo.caption({
        value: 'With its tasks done, M-1 is operational',
        subtitle: 'Three features checked, then deployed',
      });
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'Try M-1 locally',
    run: async ({ demo, page }) => {
      await tryLocally(demo, page, M1.id);
    },
  },
  {
    name: 'Read the M-1 review',
    run: async ({ demo, page }) => {
      await readReview(demo, page, M1);
    },
  },
  {
    name: 'Accept M-1',
    done: async ({ page }) => signedOff(await snapshot(page), M1.id),
    run: async ({ demo, page }) => {
      await acceptMilestone(demo, page, M1.id, {
        value: 'Sign off the work',
        subtitle: 'Each delegated task waits in review for its person',
      });
      await demo.caption({ value: 'Signed off: every M-1 task done' });
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'Plan and delegate M-2',
    done: async ({ page }) => tasksOf(await snapshot(page), M2.id).some((task) => task.assigned),
    run: async ({ demo, page }) => {
      // Half an hour of agent work slows the page until M-2's agents time out, so M-2 starts on a fresh one.
      await demo.speed({ factor: FAST });
      await page.reload();
      await page.locator('[data-testid="deck.plank"]').first().waitFor({ state: 'visible', timeout: 300_000 });
      await page.waitForTimeout(BEAT * 4);
      await demo.speed({ factor: 1 });
      await demo.caption({ value: 'Next: lay out both pages' });
      await freshChat(page);
      await ask(demo, page, planPrompt(M2.id));
      await page.waitForTimeout(BEAT);
      await closeCompanion(page);
      await demo.caption({ value: 'The agent plans M-2', subtitle: 'Fast-forwarded', position: 'top' });
      await waitFor(demo, page, planned(M2), 10, 'the M-2 plan');
      await page.waitForTimeout(BEAT * 2);
      await demo.caption({ value: 'Hand M-2 to the agent' });
      await delegateMilestone(demo, page, M2.id);
    },
  },
  {
    name: 'Watch M-2 ship',
    done: async ({ page }) => shipped(M2)(await snapshot(page)),
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'Both pages laid out to the spec',
        subtitle: 'Checked against the scenario before it deploys',
        position: 'top',
      });
      await watchMilestone(demo, page, M2, 60);
      await demo.caption({
        value: 'With its tasks done, M-2 is operational',
        subtitle: 'Both pages checked, then deployed',
      });
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'Try M-2 locally',
    run: async ({ demo, page }) => {
      await tryLocally(demo, page, M2.id);
    },
  },
  {
    name: 'Read the M-2 review',
    run: async ({ demo, page }) => {
      await readReview(demo, page, M2);
    },
  },
  {
    name: 'Accept M-2',
    done: async ({ page }) => signedOff(await snapshot(page), M2.id),
    run: async ({ demo, page }) => {
      await acceptMilestone(demo, page, M2.id, { value: 'Sign off M-2' });
      await demo.caption({ value: 'Signed off: every M-2 task done' });
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'Change the accent colour',
    done: async ({ page }) =>
      (await snapshot(page)).features[POLL_PAGE]?.requirements.some(
        ({ id, text }) => id === ACCENT && text === NEW_ACCENT,
      ) ?? false,
    run: async ({ demo, page }) => {
      // As before M-2: the agents' work so far has slowed the page, and the revalidation runs on a fresh one.
      await demo.speed({ factor: FAST });
      await page.reload();
      await page.locator('[data-testid="deck.plank"]').first().waitFor({ state: 'visible', timeout: 300_000 });
      await page.waitForTimeout(BEAT * 4);
      await demo.speed({ factor: 1 });
      await demo.caption({
        value: 'Now change the spec',
        subtitle: `${ACCENT}: the accent turns from blue to pink`,
        hold: BEAT * 3,
      });
      await openProjectTab(demo, page, 'document');
      const key = FEATURE_KEYS[POLL_PAGE];
      await reveal(page, { label: key }, { hold: 0 });
      // The spec is one document: the requirement is the line that opens `req F-5.7:`, after its status badges.
      const editor = '[data-testid="projectsPlugin.spec.document"] .cm-content';
      const line = `${editor} .cm-line:has-text("req ${ACCENT}: ")`;
      if (!(await visible(page.locator(line), 10_000))) {
        throw new Error(`no line of the spec holds ${ACCENT}`);
      }
      await page
        .locator(line)
        .first()
        .evaluate((element) => element.scrollIntoView({ block: 'center', behavior: 'smooth' }));
      await page.waitForTimeout(BEAT * 2);
      await demo.click({ selector: `${line} >> nth=0`, label: ACCENT });
      // The caret goes to the line's end, then the selection walks back over the requirement's text, a character at a
      // time: the editor maps keys to its own positions, which DOM offsets past the status badges do not match.
      const length = await page
        .locator(line)
        .first()
        .evaluate((element) => {
          const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
          const nodes = [];
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            nodes.push(node);
          }
          const last = nodes.at(-1);
          const range = document.createRange();
          range.setStart(last, last.data.length);
          const selection = window.getSelection();
          selection.removeAllRanges();
          selection.addRange(range);
          // The requirement's text is everything after the colon that follows its key, less the one space.
          const colon = nodes.findIndex(
            (node) => node.parentElement.classList.contains('cm-mdl-punct') && node.data === ':',
          );
          return (
            nodes
              .slice(colon + 1)
              .map((node) => node.data)
              .join('').length - 1
          );
        });
      await page.waitForTimeout(BEAT);
      for (let step = 0; step < length; step++) {
        await demo.press({ key: 'Shift+ArrowLeft', hud: false });
      }
      // Through `demo`, which stops between keys once the take is aborted or superseded, so a retry's input is its own.
      await demo.type({ selector: editor, value: NEW_ACCENT, delay: 20, hud: false });
      await waitFor(
        demo,
        page,
        (state) => state.features[POLL_PAGE]?.requirements.some(({ id, text }) => id === ACCENT && text === NEW_ACCENT),
        0.25,
        'the requirement edit',
        1,
      );
      await demo.caption({ value: 'The requirement changes; the code does not, yet', hold: BEAT * 3 });
      await page.waitForTimeout(BEAT * 3);
    },
  },
  {
    name: 'Revalidate',
    done: async ({ page }) => {
      const state = await snapshot(page);
      return state.features[POLL_PAGE]?.status === 'failing' && state.tasks.some((task) => !task.assigned);
    },
    run: async ({ demo, page }) => {
      await demo.caption({ value: 'Ask the agent to verify it again' });
      await freshChat(page);
      await ask(demo, page, REVALIDATE_PROMPT);
      await page.waitForTimeout(BEAT);
      await closeCompanion(page);
      await showBoard(demo, page, 'operational');
      await demo.caption({
        value: 'The agent reruns T-2 under the new requirement',
        subtitle: 'Fast-forwarded',
        position: 'top',
      });
      // Revalidating has taken 22 minutes, and the fix 40: each reruns T-2, and the fix rebuilds and redeploys.
      await waitFor(demo, page, (state) => state.features[POLL_PAGE]?.status === 'failing', 45, 'the revalidation');
      await showBoard(demo, page, 'failing');
      await demo.caption({
        value: 'The Worker no longer meets it: failing',
        subtitle: 'Its cells are still blue',
        hold: BEAT * 4,
      });
      await page.waitForTimeout(BEAT * 3);
      await openProjectTab(demo, page, 'document');
      await jumpToFeature(page, POLL_PAGE);
      await demo.caption({
        value: `${POLL_PAGE}: failing`,
        subtitle: `In the spec, beside the changed ${ACCENT}`,
        hold: BEAT * 4,
      });
      await page.waitForTimeout(BEAT * 4);
      // The fix task is the one filed after the change, unassigned until it is delegated.
      await waitFor(demo, page, (state) => state.tasks.some((task) => !task.assigned), 15, 'the fix task');
    },
  },
  {
    name: 'Ship the fix',
    done: async ({ page }) => {
      const state = await snapshot(page);
      return (
        state.ok &&
        state.tasks.length > 0 &&
        state.features[POLL_PAGE]?.status === 'operational' &&
        state.tasks.every((task) => task.status === 'done')
      );
    },
    run: async ({ demo, page }) => {
      await openProjectTab(demo, page, 'tasks');
      await demo.caption({ value: 'The agent filed one task for the fix', hold: BEAT * 3 });
      await page.waitForTimeout(BEAT * 2);
      // Every earlier task is signed off, so the open ones are the fix; a replay finds it delegated already.
      const filed = (await snapshot(page)).tasks.filter((task) => task.status !== 'done');
      if (filed.length === 0) {
        throw new Error('No open fix task');
      }
      const unassigned = filed.filter((task) => !task.assigned);
      if (unassigned.length > 0) {
        await demo.caption({ value: 'Hand the fix to the agent' });
        await delegate(
          demo,
          page,
          unassigned.map((task) => task.title),
        );
      }
      await demo.caption({
        value: 'It changes the code, reruns T-2 and redeploys',
        subtitle: 'Fast-forwarded',
        position: 'top',
      });
      await showGantt(demo, page);
      await waitFor(
        demo,
        page,
        (state) =>
          state.ok &&
          state.features[POLL_PAGE]?.status === 'operational' &&
          filed.every((fix) => FINISHED.includes(state.tasks.find((task) => task.id === fix.id)?.status)),
        60,
        'the fix',
      );
      await showBoard(demo, page, 'operational');
      await demo.caption({ value: 'Verified again: Poll page is operational', hold: BEAT * 3 });
      await page.waitForTimeout(BEAT * 3);
      await acceptMilestone(demo, page, M2.id, { value: 'Sign off the fix' });
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'Try the fix locally',
    run: async ({ demo, page }) => {
      await tryLocally(demo, page, M2.id, {
        caption: 'Try the fix on this machine',
        newPage: false,
        poll: async (demo, page) => {
          await assertPinkAccent(page);
          await showGrids(demo, page, {
            value: 'The accent is pink now',
            subtitle: 'Marked cells, the heat map and the best slot',
          });
        },
      });
    },
  },
  {
    name: 'Hold on the spec',
    run: async ({ demo, page }) => {
      await openProjectTab(demo, page, 'document');
      await jumpToFeature(page, POLL_PAGE);
      await demo.caption({
        value: `${POLL_PAGE}: operational again`,
        subtitle: `${ACCENT} now asks for pink, and the Worker meets it`,
        hold: BEAT * 4,
      });
      await page.waitForTimeout(BEAT * 4);
      await demo.caption({
        value: 'M-1 and M-2 operational, the change verified',
        subtitle: 'Time zones and flight options are the next milestones',
        hold: BEAT * 4,
      });
      await page.waitForTimeout(BEAT * 4);
    },
  },
];
