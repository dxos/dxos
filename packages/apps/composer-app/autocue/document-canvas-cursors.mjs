//
// Copyright 2026 DXOS.org
//

/**
 * Alice and Bob share a space and see where the other is working. In a document, each sees the other's caret and
 * selection, tagged with their name. On a Canvas drawing, each sees the other's pointer, tagged the same way. The
 * pointer is placed in the drawing's own coordinates, so it stays on the shape it points at after Bob zooms in.
 * Recorded side by side.
 *
 * @title Cursors in documents and canvases
 * @mdl packages/apps/composer-app/spec/APP.mdl test QA-18
 * @app composer-app `bundle-e2e` output, served by `vite preview` on 127.0.0.1:4173 (EDGE signaling)
 *
 * A flow for `pair.mjs`, not `driver.mjs`: every step receives both peers. Build and serve from
 * `packages/apps/composer-app`:
 *
 *   VITE_DX_DISABLE_ANIMATIONS=true moon run composer-app:bundle-e2e
 *   pnpm exec vite preview --configLoader native --host 127.0.0.1 --port 4173 --strictPort
 *
 * Then record from the repository root:
 *
 *   node .agents/skills/autocue/scripts/pair.mjs \
 *     --flow packages/apps/composer-app/autocue/document-canvas-cursors.mjs --out /tmp/cursors --width 1280
 *
 * The space, the document, the drawing and the invitation are set up off camera. Canvas is a beta plugin, so setup
 * turns it on for both peers. Keep the file free of imports, since it is loaded from outside the workspace.
 */

const SPACE = 'Launch';
const NOTES = 'Launch notes';
const MAP = 'Launch map';
const NOTES_TEXT = [
  '# Launch notes',
  '',
  'The site goes live on Monday morning.',
  '',
  'The press kit ships the same day.',
  '',
  'Questions go to the launch channel.',
  '',
].join('\n');
const BOB_LINE = 'Bob posts the announcement at nine.';
const SHAPES = [
  { label: 'Site', x: 0.22, y: 0.32 },
  { label: 'Press kit', x: 0.76, y: 0.32 },
  { label: 'Channel', x: 0.25, y: 0.7 },
];
const NEW_SHAPE = { label: 'Announcement', x: 0.74, y: 0.7 };
const SIZE = { width: 150, height: 70 };
const TIMEOUT = 60_000;
// How long a caret or pointer stays on screen once it shows, so a viewer can find it.
const HOLD = 2_500;

const waitFor = async (predicate, { timeout = TIMEOUT, what }) => {
  const deadline = Date.now() + timeout;
  while (!(await predicate())) {
    if (Date.now() > deadline) {
      throw new Error(`timed out waiting for ${what}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
};

/** The workspace segment of a pair-chain URL (`/w/<workspace>/…`). */
const workspaceOf = (page) => {
  const [anchor, workspace] = new URL(page.url()).pathname.split('/').filter(Boolean);
  return anchor === 'w' ? workspace : undefined;
};

const currentWorkspace = (page) => page.getByTestId('navtree.workspace.visible');
const objectLink = (page, name) =>
  currentWorkspace(page).getByTestId('spacePlugin.object').filter({ hasText: name }).first();
const plank = (page) => page.getByTestId('deck.plank').first();
const textbox = (page) => plank(page).getByTestId('composer.markdownRoot').getByRole('textbox');
const line = (page, text) => textbox(page).locator('.cm-line', { hasText: text }).first();
const sidebar = (page) => page.locator('[data-scope="main"][data-part="complementary-sidebar"]');
const sceneView = (page) => page.getByTestId('scene-view').last();

/** A caret in `scope` tagged with `name`. */
const caretOf = (scope, name) =>
  scope.locator('.cm-collab-selectionCaret', {
    has: scope.page().locator('.cm-collab-selectionName', { hasText: name }),
  });

const expectCaret = (scope, name, what) =>
  waitFor(async () => (await caretOf(scope, name).count()) > 0, {
    timeout: 30_000,
    what: `${name}'s caret in ${what}`,
  });

/** A peer's pointer on `page`'s canvas, tagged with `name`. */
const pointerOf = (page, name) => page.getByTestId('remote-cursor').filter({ hasText: name });

const expectPointer = (page, name, what) =>
  waitFor(async () => (await pointerOf(page, name).count()) > 0, {
    timeout: 30_000,
    what: `${name}'s pointer on ${what}`,
  });

const hold = ({ page }) => page.waitForTimeout(HOLD);

/** Expands a navtree row unless it is already open; a row with no children yet keeps its caret disabled. */
const expandRow = async (row) => {
  const toggle = row.locator('[data-part="branch-trigger"]').first();
  await toggle.waitFor({ state: 'attached', timeout: TIMEOUT });
  if ((await toggle.getAttribute('data-state')) === 'open') {
    return;
  }
  await row.hover();
  await waitFor(() => toggle.isEnabled(), { what: 'the row to become expandable' });
  await toggle.click();
};

/** First-run chrome that would cover the content: the privacy notice and any open companion. */
const clearChrome = async ({ page }) => {
  const notice = page.getByTestId('org.dxos.plugin.observability.notice');
  if (await notice.isVisible().catch(() => false)) {
    await notice.getByTestId('toast.close').click();
  }
  const closeCompanion = page.getByTestId('plankHeading.closeCompanion').filter({ visible: true });
  for (let attempt = 0; attempt < 10 && (await closeCompanion.count()) > 0; attempt++) {
    await closeCompanion
      .first()
      .click({ timeout: 2_000 })
      .catch(() => {});
  }
  if (
    (await sidebar(page)
      .getAttribute('data-state')
      .catch(() => null)) === 'expanded'
  ) {
    await sidebar(page).getByTestId('deck.toggleComplementarySidebar').click();
  }
};

const canvasEnabled = (page) =>
  page.evaluate(() =>
    globalThis.composer.plugins().some((plugin) => plugin.id === 'org.dxos.plugin.canvas' && plugin.enabled),
  );

/** Turns on the Canvas plugin from the registry, then returns to where the page was. */
const enableCanvas = async ({ page }) => {
  if (await canvasEnabled(page)) {
    return;
  }
  const back = page.url();
  await page.goto(`${new URL(back).origin}/w/dxos:registry`);
  const item = page.getByTestId('pluginList.org.dxos.plugin.canvas');
  // A beta plugin may list under Labs rather than the main list.
  if (!(await item.isVisible({ timeout: 10_000 }).catch(() => false))) {
    await page.getByTestId('pluginRegistry.labs').click({ timeout: TIMEOUT });
  }
  await item.waitFor({ timeout: TIMEOUT });
  if (!(await item.locator('input[type="checkbox"]').isChecked())) {
    await item.locator('[data-scope="switch"][data-part="root"]').click();
  }
  await waitFor(() => canvasEnabled(page), { what: 'the Canvas plugin to turn on' });
  await page.waitForTimeout(2_000);
  await page.goto(back);
  await page.getByTestId('deck.plank').first().waitFor({ timeout: TIMEOUT });
};

/** Creates an object of `type` in the current space through the create dialog, naming it when the form asks. */
const createObject = async (page, type, name, { variant } = {}) => {
  await currentWorkspace(page).getByTestId('spacePlugin.createObject').first().click();
  await page.getByTestId(`create-object-form.type.${type}`).click();
  const dialog = page.locator('[data-scope="dialog"][data-part="content"][data-state="open"]');
  if (variant) {
    // The renderer picker is a step of its own, with its own Save, before any name form.
    await dialog.locator(`[role="option"]:has-text("${variant}")`).first().click();
    await dialog.getByTestId('save-button').click();
  }
  const form = page.getByTestId('create-object-form');
  await waitFor(async () => (await form.isVisible()) || !(await dialog.isVisible()), { what: 'the object form' });
  if (await form.isVisible()) {
    const field = form.getByLabel('Name');
    if (await field.isVisible().catch(() => false)) {
      await field.fill(name);
    }
    await dialog.getByTestId('save-button').click();
    await form.waitFor({ state: 'detached', timeout: TIMEOUT });
  }
};

/** Renames the object the navtree lists as `from`, through its row's actions. */
const rename = async (page, from, to) => {
  const row = objectLink(page, from);
  await row.hover();
  await row
    .getByTestId(/navtree\.treeItem\.actionsLevel\d+/)
    .first()
    .click();
  await page.getByTestId('spacePlugin.renameObject').last().click();
  const popover = page.locator('[data-scope="popover"][data-part="content"]');
  const field = popover.getByRole('textbox', { name: 'Name' });
  await field.fill(to);
  // A drawing's rename is a form with its own Save; a document's saves as it is typed.
  const save = popover.getByTestId('save-button');
  if (await save.isVisible().catch(() => false)) {
    await save.click();
  } else {
    await field.press('Escape');
  }
  for (let attempt = 0; attempt < 5 && (await popover.isVisible().catch(() => false)); attempt++) {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  }
  await objectLink(page, to).waitFor({ timeout: TIMEOUT });
};

/** Whether the editor on screen holds no text; an empty editor still renders its placeholder. */
const editorEmpty = (page) =>
  textbox(page)
    .evaluate((root) =>
      [...root.querySelectorAll('.cm-line')].every(
        (element) => !!element.querySelector('.cm-placeholder') || !element.textContent.trim(),
      ),
    )
    .catch(() => false);

/** Creates the notes document and fills it. */
const createNotes = async (page) => {
  await createObject(page, 'org.dxos.type.document', NOTES);
  await waitFor(() => editorEmpty(page), { what: 'the new document to open' });
  await textbox(page).fill(NOTES_TEXT);
  await page.keyboard.press('ControlOrMeta+Home');
  // A document takes its first heading as its name; rename it only if that has not happened.
  if (
    !(await objectLink(page, NOTES)
      .isVisible({ timeout: 5_000 })
      .catch(() => false))
  ) {
    await rename(page, 'New document', NOTES);
  }
};

/** The scene on screen, and a mapper from fractions of it to page coordinates. */
const sceneAt = async (page) => {
  const view = sceneView(page);
  await view.waitFor({ state: 'visible', timeout: TIMEOUT });
  // A companion opening beside a new drawing narrows it, so wait until the box holds still.
  let box = await view.boundingBox();
  await waitFor(
    async () => {
      await page.waitForTimeout(400);
      const next = await view.boundingBox();
      const still = next && box && next.x === box.x && next.width === box.width && next.height === box.height;
      box = next;
      return still;
    },
    { what: 'the canvas to stop moving' },
  );
  // The tool palette and the inspectors float over the canvas's edges, so fractions run across the part between them;
  // a drag that starts on the palette would drop one of its tools instead.
  const edge = async (testId) => {
    const element = page.getByTestId(testId).filter({ visible: true }).last();
    return (await element.count()) > 0 ? await element.boundingBox() : null;
  };
  const palette = await edge('palette');
  const panel = await edge('scene-view-dock');
  const left = palette ? palette.x + palette.width + 16 : box.x;
  const right = panel && panel.x > left ? panel.x - 16 : box.x + box.width;
  return ({ x, y }) => ({ x: left + (right - left) * x, y: box.y + box.height * y });
};

/** Page coordinates of the centre of each labelled shape on `page`'s canvas. */
const centres = (page) =>
  page.evaluate(() =>
    Object.fromEntries(
      [...document.querySelectorAll('[data-testid="scene-view"] [data-node-id]')]
        .filter((element) => !element.parentElement.closest('[data-node-id]'))
        .map((element) => {
          const rect = element.getBoundingClientRect();
          const title = element.querySelector('[data-part="label"]')?.textContent ?? element.textContent;
          return [title.trim(), { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, rect }];
        }),
    ),
  );

const centreOf = async (page, label) => {
  const points = await centres(page);
  const key = Object.keys(points).find((text) => text.startsWith(label));
  if (!key) {
    throw new Error(`no shape labelled ${label}: ${Object.keys(points).join(', ')}`);
  }
  return points[key];
};

/** Draws a rectangle from the palette and labels it; `move` glides the pointer the peer shares. */
const drawShape = async (peer, centre, label) => {
  const { page } = peer;
  await peer.click(page.getByTestId('canvas.tool.node:rect').last());
  const from = { x: centre.x - SIZE.width / 2, y: centre.y - SIZE.height / 2 };
  const to = { x: centre.x + SIZE.width / 2, y: centre.y + SIZE.height / 2 };
  await peer.move(from, { steps: 12 });
  await page.mouse.down();
  await peer.move(to, { steps: 20 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  await page.getByTestId('canvas.tool.select').last().click();
  await page.mouse.dblclick(centre.x, centre.y);
  await page.getByTestId('part-editor').waitFor({ state: 'visible', timeout: 5_000 });
  await page.keyboard.type(label, { delay: 60 });
  await page.keyboard.press('Enter');
  await page.getByTestId('part-editor').waitFor({ state: 'detached', timeout: 5_000 });
};

/** Glides `peer`'s pointer over the shape labelled `label` and rests there. */
const pointAt = async (peer, label) => {
  const centre = await centreOf(peer.page, label);
  await peer.move({ x: centre.x, y: centre.y - 8 }, { steps: 25 });
  await peer.page.waitForTimeout(600);
};

/** Whether `name`'s pointer on `page` sits inside the shape labelled `label` there. */
const pointerOn = async (page, name, label) => {
  const pointer = await pointerOf(page, name).first().boundingBox();
  const shape = await centreOf(page, label).catch(() => undefined);
  if (!pointer || !shape) {
    return false;
  }
  const { rect } = shape;
  return (
    pointer.x >= rect.x && pointer.x <= rect.x + rect.width && pointer.y >= rect.y && pointer.y <= rect.y + rect.height
  );
};

const openObject = async (peer, name) => {
  await peer.click(objectLink(peer.page, name));
};

export const steps = [
  {
    name: 'Both peers boot with their own identity and name',
    setup: true,
    run: async ({ peers }) => {
      // The notice arrives a moment after boot.
      await peers.alice.page.waitForTimeout(3_000);
      for (const peer of [peers.alice, peers.bob]) {
        await clearChrome(peer);
        // Names the carets and pointers.
        await peer.page.evaluate(
          (displayName) => globalThis.composer.invoke('org.dxos.operation.client.updateProfile', { displayName }),
          peer.name,
        );
        await enableCanvas(peer);
        await clearChrome(peer);
      }
    },
  },
  {
    name: `Alice creates "${SPACE}" with notes and a drawing, and invites Bob`,
    setup: true,
    run: async ({ peers: { alice, bob } }) => {
      const { page } = alice;
      const initialWorkspace = workspaceOf(page);
      await page.getByTestId('spacePlugin.addSpace').click();
      await page.getByTestId('spacePlugin.createSpace').click();
      const save = page.getByTestId('create-space-dialog').getByTestId('save-button');
      await waitFor(() => save.isEnabled(), { what: 'the create-space form' });
      await page.getByTestId('create-space-form').getByTestId('name').fill(SPACE);
      await save.click();
      await page.getByTestId('create-space-form').waitFor({ state: 'detached', timeout: TIMEOUT });
      await waitFor(() => workspaceOf(page) !== initialWorkspace, { what: 'Alice to open the new space' });

      await createNotes(page);
      await createObject(page, 'org.dxos.type.drawing', MAP, { variant: 'Canvas' });
      // Rename before drawing: once a shape is selected the canvas keeps the rename popover's Escape.
      await objectLink(page, 'New drawing').waitFor({ timeout: TIMEOUT });
      await rename(page, 'New drawing', MAP);
      await clearChrome(alice);
      const at = await sceneAt(page);
      for (const shape of SHAPES) {
        await drawShape(
          { page, click: (target) => target.click(), move: (point) => page.mouse.move(point.x, point.y, { steps: 8 }) },
          at(shape),
          shape.label,
        );
      }
      // Clear the selection, which closes its Properties inspector over the canvas.
      await page.mouse.click(at({ x: 0.5, y: 0.08 }).x, at({ x: 0.5, y: 0.08 }).y);
      await page.keyboard.press('Escape');

      const sharedWorkspace = workspaceOf(page);
      await expandRow(currentWorkspace(page).getByTestId('spacePlugin.settings').first());
      await currentWorkspace(page)
        .getByTestId('spacePlugin.members')
        .first()
        .getByTestId('treeItem.heading')
        .first()
        .click();
      const invitationCode = alice.nextConsoleValue('invitationCode');
      const authCode = alice.nextConsoleValue('authCode');
      await page.getByTestId('membersContainer.createInvitation.more').click();
      await page.getByTestId('membersContainer.inviteOne').click();
      await page.getByTestId('membersContainer.createInvitation').click();

      await bob.page.getByTestId('spacePlugin.addSpace').click();
      await bob.page.getByTestId('spacePlugin.joinSpace').click();
      const input = bob.page.getByTestId('space-invitation-input');
      await input.fill(await invitationCode);
      await bob.page.keyboard.press('Enter');
      const pin = bob.page.locator("[data-testid='space-auth-code-input']:visible");
      await pin.waitFor({ timeout: TIMEOUT });
      await pin.locator('input').first().click();
      await bob.page.keyboard.type(await authCode, { delay: 50 });
      await bob.page.getByTestId('space-invitation-authenticator-next').click();
      await waitFor(() => workspaceOf(bob.page) === sharedWorkspace, { what: "Bob to reach Alice's space" });

      // Both open the notes, with nothing in the way.
      await objectLink(page, NOTES).click();
      await line(page, 'press kit').waitFor({ timeout: TIMEOUT });
      await clearChrome(bob);
      await expandRow(currentWorkspace(bob.page).getByTestId('spacePlugin.collectionsSection').first());
      await objectLink(bob.page, NOTES).click();
      await line(bob.page, 'press kit').waitFor({ timeout: TIMEOUT });
      for (const toast of await bob.page.getByTestId('toast.close').filter({ visible: true }).all()) {
        await toast.click().catch(() => {});
      }
      await Promise.all([clearChrome(alice), clearChrome(bob)]);
    },
  },
  {
    name: 'Alice puts her caret in the notes; Bob sees it, with her name',
    subtitle: 'QA-18 step 1',
    run: async ({ peers: { alice, bob } }) => {
      await alice.click(line(alice.page, 'press kit'));
      await alice.page.keyboard.press('End');
      await expectCaret(textbox(bob.page), 'Alice', "Bob's notes");
      await hold(alice);
    },
  },
  {
    name: 'Bob writes a line; Alice sees it arrive under his caret',
    subtitle: 'QA-18 step 2',
    run: async ({ peers: { alice, bob } }) => {
      await bob.click(line(bob.page, 'launch channel'));
      await bob.page.keyboard.press('End');
      await bob.page.keyboard.press('Enter');
      await bob.page.keyboard.press('Enter');
      await bob.type(BOB_LINE);
      await line(alice.page, BOB_LINE).waitFor({ timeout: 30_000 });
      await expectCaret(textbox(alice.page), 'Bob', "Alice's notes");
      await hold(alice);
    },
  },
  {
    name: 'Bob selects a phrase; Alice sees his selection',
    subtitle: 'QA-18 step 3',
    run: async ({ peers: { alice, bob } }) => {
      const phrase = 'Monday morning';
      await bob.click(line(bob.page, phrase));
      await bob.page.keyboard.press('End');
      // Back over the full stop, then the phrase.
      await bob.page.keyboard.press('ArrowLeft');
      await bob.page.keyboard.down('Shift');
      for (let index = 0; index < phrase.length; index++) {
        await bob.page.keyboard.press('ArrowLeft');
      }
      await bob.page.keyboard.up('Shift');
      await waitFor(
        async () => (await textbox(alice.page).locator('.cm-collab-selection', { hasText: 'Monday' }).count()) > 0,
        { timeout: 30_000, what: "Bob's selection in Alice's notes" },
      );
      await hold(alice);
    },
  },
  {
    name: 'Both open the drawing',
    subtitle: 'QA-18 step 4',
    run: async ({ peers: { alice, bob } }) => {
      await openObject(alice, MAP);
      await openObject(bob, MAP);
      for (const peer of [alice, bob]) {
        await clearChrome(peer);
        await sceneAt(peer.page);
        await waitFor(async () => !!(await centreOf(peer.page, 'Channel').catch(() => undefined)), {
          what: `the shapes on ${peer.name}'s canvas`,
        });
      }
    },
  },
  {
    name: 'Alice points at the shapes; Bob sees her pointer, with her name',
    subtitle: 'QA-18 step 5',
    run: async ({ peers: { alice, bob } }) => {
      await pointAt(alice, 'Site');
      await expectPointer(bob.page, 'Alice', "Bob's canvas");
      await pointAt(alice, 'Press kit');
      await waitFor(() => pointerOn(bob.page, 'Alice', 'Press kit'), {
        timeout: 15_000,
        what: "Alice's pointer over Press kit on Bob's canvas",
      });
      await hold(alice);
    },
  },
  {
    name: 'Bob points back; Alice sees his pointer',
    subtitle: 'QA-18 step 6',
    run: async ({ peers: { alice, bob } }) => {
      await pointAt(bob, 'Channel');
      await expectPointer(alice.page, 'Bob', "Alice's canvas");
      await waitFor(() => pointerOn(alice.page, 'Bob', 'Channel'), {
        timeout: 15_000,
        what: "Bob's pointer over Channel on Alice's canvas",
      });
      await hold(alice);
    },
  },
  {
    name: 'Bob zooms in; Alice’s pointer stays on the shape she points at',
    subtitle: 'QA-18 step 7: pointers are placed in the drawing’s coordinates, not the screen’s',
    run: async ({ peers: { alice, bob } }) => {
      // Zooming about the shape keeps it where it is, clear of the inspectors.
      const anchor = await centreOf(bob.page, 'Press kit');
      await bob.move({ x: anchor.x - 40, y: anchor.y + 50 }, { steps: 15 });
      await bob.page.keyboard.down('Control');
      // Small wheel steps, read back from the zoom readout: a full notch per tick overshoots by orders of magnitude.
      const zoom = async () => {
        const text = (await bob.page.getByText(/^\d+%$/).allInnerTexts()).at(-1);
        if (!text) {
          throw new Error("no zoom readout on Bob's canvas");
        }
        return Number.parseInt(text, 10);
      };
      const before = await zoom();
      for (let tick = 0; tick < 40 && (await zoom()) < 150; tick++) {
        await bob.page.mouse.wheel(0, -10);
        await bob.page.waitForTimeout(60);
      }
      await bob.page.keyboard.up('Control');
      const after = await zoom();
      if (after <= before || after < 150) {
        throw new Error(`Bob's canvas zoomed from ${before}% to ${after}%, short of 150%`);
      }
      await bob.page.waitForTimeout(500);
      await pointAt(alice, 'Press kit');
      await waitFor(() => pointerOn(bob.page, 'Alice', 'Press kit'), {
        timeout: 15_000,
        what: "Alice's pointer over Press kit on Bob's zoomed canvas",
      });
      await hold(alice);
    },
  },
  {
    name: 'Alice draws a shape; it grows on Bob’s canvas under her pointer',
    subtitle: 'QA-18 step 8',
    run: async ({ peers: { alice, bob } }) => {
      const at = await sceneAt(alice.page);
      await drawShape(alice, at(NEW_SHAPE), NEW_SHAPE.label);
      await waitFor(async () => !!(await centreOf(bob.page, NEW_SHAPE.label).catch(() => undefined)), {
        timeout: 30_000,
        what: `${NEW_SHAPE.label} on Bob's canvas`,
      });
      await pointAt(alice, NEW_SHAPE.label);
      await waitFor(() => pointerOn(bob.page, 'Alice', NEW_SHAPE.label), {
        timeout: 15_000,
        what: `Alice's pointer over ${NEW_SHAPE.label} on Bob's canvas`,
      });
      await hold(alice);
    },
  },
  {
    name: 'Both point at the new shape',
    subtitle: 'Every edit and every pointer reaches the other peer live, through the space both are members of',
    run: async ({ peers: { alice, bob } }) => {
      await pointAt(bob, NEW_SHAPE.label);
      await waitFor(() => pointerOn(alice.page, 'Bob', NEW_SHAPE.label), {
        timeout: 15_000,
        what: `Bob's pointer over ${NEW_SHAPE.label} on Alice's canvas`,
      });
      await alice.page.waitForTimeout(8_000);
    },
  },
];
