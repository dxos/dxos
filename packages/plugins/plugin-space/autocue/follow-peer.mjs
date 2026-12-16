//
// Copyright 2026 DXOS.org
//

/**
 * Bob follows Alice around a shared space: his deck opens what she opens and keeps her top line at the top of
 * his view. Then both decks lay planks side by side, and Bob's deck holds Alice's planks and slides with hers.
 * Along the way it shows each way a follow ends: Escape, Bob scrolling his view, leaving for Settings, scrolling
 * his deck, selecting a plank he shows in the navtree, and Alice leaving the space. Recorded side by side.
 *
 * @mdl packages/plugins/plugin-space/PLUGIN.mdl test QA-5
 * @mdl packages/plugins/plugin-space/PLUGIN.mdl test QA-6
 * @app composer-app `bundle-e2e` output, served by `vite preview` on 127.0.0.1:4173 (EDGE signaling)
 *
 * A flow for `pair.mjs`, not `driver.mjs`: every step receives both peers. Built and served from
 * `packages/apps/composer-app`:
 *
 *   VITE_DX_DISABLE_ANIMATIONS=true moon run composer-app:bundle-e2e
 *   pnpm exec vite preview --configLoader native --host 127.0.0.1 --port 4173 --strictPort
 *   node .agents/skills/autocue/scripts/pair.mjs \
 *     --flow packages/plugins/plugin-space/autocue/follow-peer.mjs --out /tmp/follow
 *
 * Keep the file free of imports, since it is loaded from outside the workspace.
 */

const SPACE = 'Launch';
const AGENDA = 'Agenda';
const PLAN = 'Launch plan';
const NOTES = 'Notes';
const TIMEOUT = 60_000;

const PLAN_TEXT = [
  'Goals',
  'Timeline',
  'Owners',
  'Pricing',
  'Docs',
  'Support',
  'Marketing',
  'Risks',
  'Metrics',
  'Rollback',
  'Retrospective',
]
  .map((section, index) =>
    [
      `## ${index + 1}. ${section}`,
      '',
      ...Array.from({ length: 6 }, (_, line) => `${section} note ${line + 1}: what we decided and who owns it.`),
      '',
    ].join('\n'),
  )
  .join('\n');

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
const scrollTop = (page) =>
  plank(page)
    .locator('.cm-scroller')
    .evaluate((element) => element.scrollTop);
const scrolledToEnd = (page) =>
  plank(page)
    .locator('.cm-scroller')
    .evaluate((element) => element.scrollHeight - element.clientHeight - element.scrollTop < 120);
/** The first word of the topmost line in view, which names its section ("Risks note 3: …" → "Risks"). */
const topSection = (page) =>
  plank(page)
    .locator('.cm-scroller')
    .evaluate((scroller) => {
      const top = scroller.getBoundingClientRect().top;
      const line = [...scroller.querySelectorAll('.cm-line')].find(
        (line) => line.getBoundingClientRect().bottom > top + 1,
      );
      return line?.textContent?.split(' ')[0];
    });
/** The graph paths of the deck's planks, in order. */
const planks = (page) =>
  page.getByTestId('deck.plank').evaluateAll((planks) => planks.map((plank) => plank.dataset.attendableId));
/** The first plank of a sliding deck that is not folded and has at least half its width in the deck's viewport. */
const frontPlank = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[role="listitem"][data-object-id]')]
      .find((tile) => {
        let viewport = tile.parentElement;
        while (viewport && !['auto', 'scroll'].includes(getComputedStyle(viewport).overflowX)) {
          viewport = viewport.parentElement;
        }
        const rect = tile.getBoundingClientRect();
        const bounds = viewport?.getBoundingClientRect() ?? { left: 0, right: window.innerWidth };
        const shown = Math.min(rect.right, bounds.right) - Math.max(rect.left, bounds.left);
        return !tile.hasAttribute('data-folded') && shown >= rect.width / 2;
      })
      ?.getAttribute('data-object-id'),
  );
/** The workspace path of the layout, e.g. `root/<spaceId>`. */
const layoutWorkspace = (page) =>
  page.evaluate(() => {
    const { manager } = globalThis.composer;
    const [layout] = manager.capabilities.getAll({ identifier: 'org.dxos.app-framework.capability.layout' });
    return manager.registry.get(layout).workspace;
  });
const sidebar = (page) => page.locator('[data-scope="main"][data-part="complementary-sidebar"]');
const membersTab = (page) => page.locator('[id$="trigger-members"]');
const presenceRows = (page) => sidebar(page).getByTestId('spacePlugin.presence.row');

const navigationSidebar = (page) => page.locator('[data-scope="main"][data-part="navigation-sidebar"]');

/** Opens or collapses the navtree, so Members beside a narrow pane leaves the document room. */
const showNavtree = async (peer, open) => {
  const want = open ? 'expanded' : 'collapsed';
  if ((await navigationSidebar(peer.page).getAttribute('data-state')) === want) {
    return;
  }
  // The deck's sidebar toggle has a shortcut; the rail item, named for what it does next, is the fallback.
  await peer.page.keyboard.press("ControlOrMeta+'");
  const toggled = await waitFor(async () => (await navigationSidebar(peer.page).getAttribute('data-state')) === want, {
    timeout: 2_000,
    what: 'the shortcut',
  }).then(
    () => true,
    () => false,
  );
  if (toggled) {
    return;
  }
  const label = open ? 'Open sidebar' : 'Close sidebar';
  await peer.click(
    peer.page
      .locator('button, [role="tab"], [role="menuitem"], a')
      .filter({ has: peer.page.locator('.sr-only', { hasText: label }) })
      .filter({ visible: true })
      .first(),
  );
  await waitFor(async () => (await navigationSidebar(peer.page).getAttribute('data-state')) === want, {
    what: `the navtree to be ${want}`,
  });
};

/** Bob clicks Follow on Alice's row, opening the Members companion first if it is closed. */
const follow = async (bob) => {
  const page = bob.page;
  await showNavtree(bob, false);
  // Clicking the tab of an open companion would close it.
  if ((await sidebar(page).getAttribute('data-state')) !== 'expanded') {
    await bob.click(membersTab(page));
  }
  const button = presenceRows(page).getByTestId('spacePlugin.presence.follow').first();
  await button.waitFor({ state: 'attached', timeout: TIMEOUT });
  await presenceRows(page).first().hover();
  await bob.click(button);
  await presenceRows(page).first().getByTestId('spacePlugin.presence.stopFollowing').waitFor();
};

/** Waits for Bob's follow to end: the Members tab's dot clears. */
const followEnded = (bob, timeout = 15_000) =>
  waitFor(async () => (await membersTab(bob.page).getAttribute('data-badge')) === null, {
    timeout,
    what: 'the follow to end',
  });

/** Opens Settings, turns Flatten deck off, and returns to the space. */
const unflatten = async (peer) => {
  const { page } = peer;
  const workspace = await layoutWorkspace(page);
  // Settings lists its pages in the navtree.
  await showNavtree(peer, true);
  await peer.click(page.getByTestId('treeView.appSettings'));
  await peer.click(page.getByTestId('settings.org.dxos.plugin.deck'));
  await peer.click(page.getByTestId('flatten'));
  await peer.click(page.locator(`[data-testid="spacePlugin.space"][data-object-id="${workspace}"]`));
  await waitFor(
    () =>
      page.evaluate((workspace) => {
        const { manager } = globalThis.composer;
        const [layout] = manager.capabilities.getAll({ identifier: 'org.dxos.app-framework.capability.layout' });
        const [view] = manager.capabilities.getAll({ identifier: 'org.dxos.plugin.deck.capability.view' });
        return manager.registry.get(view).flat === false && manager.registry.get(layout).workspace === workspace;
      }, workspace),
    { what: 'the space to open with its deck unflattened' },
  );
};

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

/** Creates a named document in the current space and fills it with `text`. */
const createDocument = async (page, name, text) => {
  await currentWorkspace(page).getByTestId('spacePlugin.createObject').first().click();
  await page.getByTestId('create-object-form.type.org.dxos.type.document').click();
  const dialog = page.locator('[data-scope="dialog"][data-part="content"][data-state="open"]');
  const form = page.getByTestId('create-object-form');
  await waitFor(async () => (await form.isVisible()) || !(await dialog.isVisible()), { what: 'the object form' });
  const named = await form.isVisible();
  if (named) {
    await form.getByLabel('Name').fill(name);
    await dialog.getByTestId('save-button').click();
    await form.waitFor({ state: 'detached', timeout: TIMEOUT });
  }
  // Without the form, a document is created at once as "New document" and renamed through its navtree actions.
  // Either way, wait for its plank to replace the last one before typing.
  const title = named ? name : 'New document';
  await objectLink(page, title).waitFor({ timeout: TIMEOUT });
  await plank(page).getByText(title).first().waitFor({ timeout: TIMEOUT });
  // The last document's editor can linger a moment; typing into it would rename it by its new first heading.
  const empty = (box) =>
    box.evaluate((root) =>
      [...root.querySelectorAll('.cm-line')].every(
        (line) => !!line.querySelector('.cm-placeholder') || !line.textContent.trim(),
      ),
    );
  await waitFor(async () => await empty(textbox(page)).catch(() => false), {
    what: 'the new document to open',
  });
  await textbox(page).fill(text);
  // `fill` leaves the whole text selected, which the other peer would see as Alice's selection.
  await page.keyboard.press('ControlOrMeta+Home');
  // A document takes its first heading as its name, so typing usually renames it already.
  const renamed = await objectLink(page, name)
    .waitFor({ timeout: 5_000 })
    .then(() => true)
    .catch(() => false);
  if (!renamed) {
    const untitled = objectLink(page, title);
    await untitled.hover();
    await untitled
      .getByTestId(/navtree\.treeItem\.actionsLevel\d+/)
      .first()
      .click();
    await page.getByTestId('spacePlugin.renameObject').last().click();
    const popover = page.locator('[data-scope="popover"][data-part="content"]');
    const field = popover.getByRole('textbox', { name: 'Name' });
    await field.fill(name);
    await field.press('Escape');
    // Escape can land before the popover takes it; it covers the create button until it closes.
    for (let attempt = 0; attempt < 5 && (await popover.isVisible().catch(() => false)); attempt++) {
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
    }
  }
  await objectLink(page, name).waitFor({ timeout: TIMEOUT });
  await clearChrome({ page });
};

export const steps = [
  {
    name: 'Both peers boot with their own identity',
    setup: true,
    run: async ({ peers }) => {
      // The notice arrives a moment after boot; give it the chance to appear before clearing it.
      await peers.alice.page.waitForTimeout(3_000);
      await Promise.all([clearChrome(peers.alice), clearChrome(peers.bob)]);
      await Promise.all(
        [
          [peers.alice, 'Alice'],
          [peers.bob, 'Bob'],
        ].map(([{ page }, displayName]) =>
          page.evaluate(
            (displayName) => globalThis.composer.invoke('org.dxos.operation.client.updateProfile', { displayName }),
            displayName,
          ),
        ),
      );
    },
  },
  {
    name: `Alice creates "${SPACE}" with three documents and invites Bob`,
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
      await page.getByText(SPACE).first().waitFor({ timeout: TIMEOUT });
      // The space's name can show in the rail before Alice's page moves to it.
      await waitFor(() => workspaceOf(page) !== initialWorkspace, { what: 'Alice to open the new space' });

      await createDocument(page, AGENDA, '# Agenda\n\nWalk through the launch plan together.\n');
      await createDocument(page, PLAN, `# Launch plan\n\n${PLAN_TEXT}`);
      await createDocument(page, NOTES, '# Notes\n\nQuestions to settle before launch.\n');
      await objectLink(page, AGENDA).click();
      await waitFor(async () => (await textbox(page).innerText()).includes('Walk through'), {
        what: 'Alice to open the agenda',
      });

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

      // Alice goes back to the agenda; Bob opens it too and puts his caret in it.
      await objectLink(page, AGENDA).click();
      await clearChrome(bob);
      await expandRow(currentWorkspace(bob.page).getByTestId('spacePlugin.collectionsSection').first());
      await objectLink(bob.page, AGENDA).click();
      await waitFor(async () => (await textbox(bob.page).innerText()).includes('Walk through'), {
        what: 'Bob to open the agenda',
      });
      await textbox(bob.page).click();
      await textbox(page).click();
      for (const toast of await bob.page.getByTestId('toast.close').filter({ visible: true }).all()) {
        await toast.click().catch(() => {});
      }
    },
  },
  {
    name: 'Bob opens Members and follows Alice',
    subtitle: 'QA-5 step 1: the tab shows a dot; Alice sits first in the list with Stop',
    run: async ({ peers: { bob } }) => {
      await showNavtree(bob, false);
      await bob.click(membersTab(bob.page));
      const follow = presenceRows(bob.page).getByTestId('spacePlugin.presence.follow').first();
      await follow.waitFor({ state: 'attached', timeout: TIMEOUT });
      await presenceRows(bob.page).first().hover();
      await bob.click(follow);
      await presenceRows(bob.page).first().getByTestId('spacePlugin.presence.stopFollowing').waitFor();
      await waitFor(async () => (await membersTab(bob.page).getAttribute('data-badge')) !== null, {
        what: 'the dot on the Members tab',
      });
    },
    pace: 3_500,
  },
  {
    name: 'Alice opens the launch plan; Bob’s deck opens it too',
    subtitle: 'QA-5 step 2',
    run: async ({ peers: { alice, bob } }) => {
      await alice.click(objectLink(alice.page, PLAN));
      await waitFor(async () => (await textbox(bob.page).innerText()).includes('Launch plan'), {
        what: 'the launch plan in Bob’s deck',
      });
    },
    pace: 3_500,
  },
  {
    name: 'Alice scrolls; Bob’s view keeps her top line',
    subtitle: 'QA-5 step 3: his caret and focus stay where they were',
    run: async ({ peers: { alice, bob }, sleep }) => {
      const box = await plank(alice.page).locator('.cm-scroller').boundingBox();
      await alice.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      for (let tick = 0; tick < 12; tick++) {
        await alice.page.mouse.wheel(0, 120);
        await sleep(180);
      }
      await waitFor(async () => (await scrollTop(alice.page)) > 400, { what: 'Alice’s view to scroll' });
      await waitFor(async () => (await scrollTop(bob.page)) > 400, { what: 'Bob’s view to scroll' });
      await sleep(1_500);
      for (let tick = 0; tick < 5; tick++) {
        await alice.page.mouse.wheel(0, -120);
        await sleep(180);
      }
    },
    pace: 3_500,
  },
  {
    name: 'Alice jumps to the end; Bob goes with her',
    subtitle: 'QA-5 step 3',
    run: async ({ peers: { alice, bob } }) => {
      await alice.click(plank(alice.page).getByText('Pricing note 3', { exact: false }).first());
      await alice.page.keyboard.press('ControlOrMeta+End');
      await waitFor(() => scrolledToEnd(alice.page), { what: 'Alice’s view to reach the end' });
      // Bob's plank is narrower, so his lines wrap more and the end of the document sits further down; he keeps her
      // top line, not her distance from the end.
      await waitFor(async () => (await topSection(bob.page)) === (await topSection(alice.page)), {
        what: 'Bob’s top line to reach Alice’s section',
      });
    },
    pace: 3_500,
  },
  {
    name: 'Bob presses Escape; following stops',
    subtitle: 'QA-5 step 4: the dot goes and Follow is back on Alice’s row',
    run: async ({ peers: { bob } }) => {
      await bob.page.keyboard.press('Escape');
      await waitFor(async () => (await membersTab(bob.page).getAttribute('data-badge')) === null, {
        what: 'the dot to clear',
      });
      await presenceRows(bob.page).getByTestId('spacePlugin.presence.follow').first().waitFor({ state: 'attached' });
    },
    pace: 3_500,
  },
  {
    name: 'Alice scrolls back up; Bob stays put',
    subtitle: 'Follow is off, so his view is his own again',
    run: async ({ peers: { alice, bob }, sleep }) => {
      const before = await scrollTop(bob.page);
      for (let tick = 0; tick < 10; tick++) {
        await alice.page.mouse.wheel(0, -150);
        await sleep(180);
      }
      await sleep(2_000);
      const after = await scrollTop(bob.page);
      if (Math.abs(after - before) > 2) {
        throw new Error(`Bob's view moved after Escape (${before} → ${after})`);
      }
    },
    pace: 4_000,
  },
  {
    name: 'Bob follows again, then scrolls his own view; following stops',
    subtitle: 'Scrolling, panning or zooming in a plank is his own move, so it ends the follow',
    run: async ({ peers: { bob }, sleep }) => {
      await follow(bob);
      await sleep(1_500);
      const box = await plank(bob.page).locator('.cm-scroller').boundingBox();
      await bob.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      for (let tick = 0; tick < 4; tick++) {
        await bob.page.mouse.wheel(0, 150);
        await sleep(180);
      }
      await followEnded(bob);
    },
    pace: 3_500,
  },
  {
    name: 'Bob follows again, then leaves for Settings to turn off Flatten deck; following stops',
    subtitle: 'Leaving the space ends it, and Follow is back on Alice’s row when he returns',
    run: async ({ peers: { bob }, sleep }) => {
      await follow(bob);
      await sleep(1_500);
      await unflatten(bob);
      await followEnded(bob);
      await presenceRows(bob.page).getByTestId('spacePlugin.presence.follow').first().waitFor({
        state: 'attached',
        timeout: TIMEOUT,
      });
    },
    pace: 3_000,
  },
  {
    name: 'Alice turns off Flatten deck too',
    subtitle: 'QA-6: both decks now lay their planks side by side',
    run: async ({ peers: { alice } }) => {
      await unflatten(alice);
    },
    pace: 2_500,
  },
  {
    name: 'Bob follows Alice again',
    run: async ({ peers: { bob } }) => {
      await follow(bob);
    },
    pace: 2_500,
  },
  {
    name: 'Alice opens the agenda and the notes beside the plan; Bob’s deck holds the same planks',
    subtitle: 'QA-6 steps 1 and 2',
    run: async ({ peers: { alice, bob } }) => {
      for (const name of [AGENDA, NOTES]) {
        await alice.click(objectLink(alice.page, name), { modifiers: ['Shift'] });
      }
      await waitFor(async () => (await planks(alice.page)).length === 3, { what: 'three planks in Alice’s deck' });
      const expected = JSON.stringify(await planks(alice.page));
      await waitFor(async () => JSON.stringify(await planks(bob.page)) === expected, {
        what: 'Bob’s deck to hold Alice’s planks',
      });
    },
    pace: 3_500,
  },
  {
    name: 'Alice slides her deck back to the plan; Bob’s slides with it',
    subtitle: 'QA-6 step 3: the plank at the front of her deck is at the front of his',
    run: async ({ peers: { alice, bob } }) => {
      const [plan] = await planks(alice.page);
      await alice.page.evaluate(
        (subject) =>
          globalThis.composer.invoke('org.dxos.operation.appToolkit.scrollIntoView', { subject, focus: false }),
        plan,
      );
      await waitFor(async () => (await frontPlank(alice.page)) === plan, { what: 'Alice’s deck to slide to the plan' });
      await waitFor(async () => (await frontPlank(bob.page)) === plan, { what: 'Bob’s deck to slide to the plan' });
    },
    pace: 3_500,
  },
  {
    name: 'Bob scrolls his deck sideways; following stops',
    subtitle: 'QA-6 step 4: sliding the deck is his own move',
    run: async ({ peers: { bob }, sleep }) => {
      // Between the first two planks when there is a gap, else over the first plank: either scrolls the deck.
      const point = await bob.page.evaluate(() => {
        const tiles = [...document.querySelectorAll('[role="listitem"][data-object-id]')].map((tile) =>
          tile.getBoundingClientRect(),
        );
        const [first, second] = tiles;
        const y = first.top + first.height / 2;
        return second && second.left - first.right >= 4
          ? { x: (first.right + second.left) / 2, y }
          : { x: first.left + first.width / 2, y };
      });
      await bob.page.mouse.move(point.x, point.y);
      for (let tick = 0; tick < 6; tick++) {
        await bob.page.mouse.wheel(160, 0);
        await sleep(150);
      }
      await followEnded(bob);
    },
    pace: 3_500,
  },
  {
    name: 'Bob follows again, then picks the agenda in his navtree; following stops',
    subtitle: 'QA-6 step 5: selecting a plank he already shows scrolls his deck to it',
    run: async ({ peers: { alice, bob }, sleep }) => {
      await follow(bob);
      const expected = await frontPlank(alice.page);
      await waitFor(async () => (await frontPlank(bob.page)) === expected, { what: 'Bob’s deck to slide back' });
      await sleep(1_500);
      await showNavtree(bob, true);
      await bob.click(objectLink(bob.page, AGENDA));
      await followEnded(bob);
    },
    pace: 3_500,
  },
  {
    name: 'Bob follows again; Alice leaves for Settings, and after five seconds his follow ends',
    subtitle: 'A leader who attends nothing in the space for five seconds has left it',
    run: async ({ peers: { alice, bob } }) => {
      await follow(bob);
      const workspace = await layoutWorkspace(alice.page);
      await alice.click(alice.page.getByTestId('treeView.appSettings'));
      await followEnded(bob, 20_000);
      await alice.click(alice.page.locator(`[data-testid="spacePlugin.space"][data-object-id="${workspace}"]`));
      await waitFor(async () => (await layoutWorkspace(alice.page)) === workspace, {
        what: 'Alice to return to the space',
      });
    },
    pace: 3_500,
  },
];
