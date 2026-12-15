//
// Copyright 2026 DXOS.org
//

import { type Page, expect, test } from '@playwright/test';

import { DEFAULT_GRID, MAJOR_GRID } from '@dxos/scene';
import { setupPage, storybookUrl } from '@dxos/test-utils/playwright';

import { SceneManager } from './SceneManager.ts';

const PORT = 9006;
// The Readonly story's fixture with editing on: Storybook's `args` URL override, so the suite needs no story of its own.
const FREEHAND_URL = `${storybookUrl('ui-react-ui-canvas-editor-components-2d-editor2d--readonly', PORT)}&args=readonly:!false`;

// The fixture (`createViewTree(1)`): rectangle A, ellipse B, text T, rectangle C; links A→B (curve), A→C
// (line, directed) and B→C (spline). Every edge sits on the major grid.
test.describe('Canvas', () => {
  let page: Page;
  let scene: SceneManager;
  let close: (() => Promise<void>) | undefined;
  let errors: string[];

  test.beforeEach(async ({ browser }) => {
    // Reset before the page opens, so a launch failure reports itself rather than a stale error list.
    errors = [];
    ({ page, close } = await setupPage(browser, { url: FREEHAND_URL, viewportSize: { width: 1400, height: 800 } }));
    page.on('pageerror', (error) => errors.push(error.message));
    scene = new SceneManager(page);
    await scene.ready();
  });

  test.afterEach(async () => {
    expect(errors).toEqual([]);
    await close?.();
    close = undefined;
  });

  test('draws the fixture with an arrowhead on the directed link', async () => {
    await expect(page.locator('[data-node-id]')).toHaveCount(4);
    expect(await scene.linkCount()).toBe(3);
    // One marker set per layer (arrow, triangle, both diamonds, circle and many, start and end); the directed line uses the end arrow.
    await expect(page.locator('[data-testid="scene-view"] marker')).toHaveCount(12);
    await expect(page.locator('[data-testid="scene-view"] path[marker-end]')).toHaveCount(1);
  });

  test('a create drag previews the node as a ghost and creates it on release', async () => {
    const view = await scene.box(scene.root);
    await scene.focus();
    await page.keyboard.press('r');
    const from = { x: view.x + view.width * 0.5, y: view.y + view.height * 0.6 };
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 150, from.y + 80, { steps: 6 });
    await expect(page.locator('[data-ghost]')).toHaveCount(1);
    // The ghost sits inside the frame the node will land in.
    await expect(page.getByTestId('create-frame')).toHaveCount(1);
    await page.mouse.up();
    await expect(page.locator('[data-ghost]')).toHaveCount(0);
    expect(await scene.nodeCount()).toBe(5);
  });

  test('dragging a node type from the palette creates it where it drops', async () => {
    const view = await scene.box(scene.root);
    const entry = await scene.box(page.getByTestId('canvas.tool.node:ellipse'));
    await page.mouse.move(entry.x + entry.width / 2, entry.y + entry.height / 2);
    await page.mouse.down();
    await page.mouse.move(entry.x + 40, entry.y + 40, { steps: 4 });
    const drop = { x: view.x + view.width * 0.7, y: view.y + view.height * 0.8 };
    await page.mouse.move(drop.x, drop.y, { steps: 10 });
    // The drag carries no image of its own, so the canvas shows the shape inside its frame.
    await expect(page.getByTestId('create-frame')).toHaveCount(1);
    await expect(page.locator('[data-ghost]')).toHaveCount(1);
    await page.mouse.up();
    await expect(page.locator('[data-node-id]')).toHaveCount(5);
    // The pointer was the shape's centre; snapping its top-left to the grid moves it by under a cell.
    const created = await scene.box(page.locator('[data-node-id^="ellipse-"]'));
    const cell = (MAJOR_GRID * (await scene.zoom())) / 100;
    expect(Math.abs(created.x + created.width / 2 - drop.x)).toBeLessThanOrEqual(cell);
    expect(Math.abs(created.y + created.height / 2 - drop.y)).toBeLessThanOrEqual(cell);
  });

  test('hovering outlines the node and reveals its ports, and D labels every frame', async () => {
    const ports = page.locator('[data-testid="scene-view"] circle.cursor-crosshair');
    await expect(ports).toHaveCount(0);
    const box = await scene.box(scene.node('scene:root/a'));
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await expect(scene.node('scene:root/a')).toHaveClass(/outline-focus\/50/);
    await expect(ports).not.toHaveCount(0);
    await page.mouse.move(box.x + box.width + 200, box.y + box.height + 200);
    await expect(ports).toHaveCount(0);
    // A selected node shows its handles, not its ports, even under the pointer.
    await scene.clickNode('scene:root/a');
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await expect(ports).toHaveCount(0);
    await scene.focus();
    await page.keyboard.press('d');
    await expect(page.getByTestId('node-debug')).toHaveCount(4);
    await page.keyboard.press('d');
    await expect(page.getByTestId('node-debug')).toHaveCount(0);
  });

  test('a ⌘-drag leaves the selection and drops a copy, which becomes the selection', async () => {
    const id = 'scene:root/a';
    const before = await scene.nodeCount();
    const box = await scene.box(scene.node(id));
    const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await page.keyboard.down('Meta');
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x, start.y + box.height * 1.5, { steps: 8 });
    await page.mouse.up();
    await page.keyboard.up('Meta');
    await expect(page.locator('[data-node-id]')).toHaveCount(before + 1);
    // The original has not moved; the selection is the copy.
    expect(await scene.box(scene.node(id))).toEqual(box);
    const selected = await scene.selectedNodes();
    expect(selected).toHaveLength(1);
    expect(selected[0]).not.toBe(id);
  });

  test('with snap on, a move and a resize land the node on the major grid', async () => {
    const id = 'scene:root/a';
    const snap = page.getByTestId('toolbar-snap');
    if ((await snap.getAttribute('aria-pressed')) !== 'true') {
      await snap.click();
    }
    await scene.clickNode(id);
    // The properties form edits the centre and the size; the edges follow from them.
    const fields = page.locator('[data-testid="properties"] [role="spinbutton"]');
    const edges = async () => {
      const [x, y, width, height] = await Promise.all(
        [0, 1, 2, 3].map(async (index) => Number(await fields.nth(index).inputValue())),
      );
      return [x - width / 2, y - height / 2, x + width / 2, y + height / 2];
    };
    const onMajor = (values: number[]) => values.every((value) => Math.abs(value % MAJOR_GRID) === 0);
    const before = await edges();

    // A move is held on a major line within the detent (8px on screen): a cell and a few px over lands on the line.
    const major = (MAJOR_GRID * (await scene.zoom())) / 100;
    const box = await scene.box(scene.node(id));
    const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await scene.drag(center, { x: center.x + major + 4, y: center.y + major + 3 });
    await expect.poll(edges).not.toEqual(before);
    expect(onMajor(await edges())).toBe(true);

    const moved = await edges();
    const east = await scene.handle(id, 'e');
    await scene.drag(
      { x: east.x + east.width / 2, y: east.y + east.height / 2 },
      { x: east.x + east.width / 2 + 45, y: east.y + east.height / 2 },
    );
    await expect.poll(edges).not.toEqual(moved);
    expect(onMajor(await edges())).toBe(true);
  });

  test('alt-resize keeps the centre, shift-resize the aspect ratio; a plain resize keeps the opposite edge', async () => {
    const id = 'scene:root/a';
    await scene.clickNode(id);
    const before = await scene.box(scene.node(id));
    let east = await scene.handle(id, 'e');
    await scene.drag({ x: east.x + east.width / 2, y: east.y + east.height / 2 }, { x: east.x + 70, y: east.y });
    const plain = await scene.box(scene.node(id));
    expect(plain.x).toBeCloseTo(before.x, 0);
    expect(plain.width).toBeGreaterThan(before.width);
    expect(plain.height).toBeCloseTo(before.height, 0);

    east = await scene.handle(id, 'e');
    await scene.drag({ x: east.x + east.width / 2, y: east.y + east.height / 2 }, { x: east.x + 70, y: east.y }, 'Alt');
    const symmetric = await scene.box(scene.node(id));
    expect(symmetric.width).toBeGreaterThan(plain.width);
    expect(symmetric.x + symmetric.width / 2).toBeCloseTo(plain.x + plain.width / 2, 0);

    east = await scene.handle(id, 'e');
    await scene.drag(
      { x: east.x + east.width / 2, y: east.y + east.height / 2 },
      { x: east.x + 70, y: east.y },
      'Shift',
    );
    const proportional = await scene.box(scene.node(id));
    expect(proportional.x).toBeCloseTo(symmetric.x, 0);
    expect(proportional.width).toBeGreaterThan(symmetric.width);
    expect(proportional.width / proportional.height).toBeCloseTo(symmetric.width / symmetric.height, 1);
  });

  test('a marquee replaces the selection, shift toggles and alt subtracts', async () => {
    // Fit frames the shapes tightly, so step out to leave empty canvas around A for the marquee to start on.
    await scene.zoomOut();
    const a = await scene.box(scene.node('scene:root/a'));
    // The empty canvas above and left of A, dragging back over A's corner. Not the other corner: the
    // B→C spline passes below and right of A, and a press on a link starts an endpoint drag.
    const outside = { x: a.x - 40, y: a.y - 60 };
    const inside = { x: a.x + 20, y: a.y + 20 };
    await scene.focus();
    await page.keyboard.press('Control+a');
    await scene.drag(outside, inside, 'Alt');
    expect(await scene.selectedNodes()).toEqual(['scene:root/b', 'scene:root/t', 'scene:root/c']);
    await scene.drag(outside, inside, 'Shift');
    expect((await scene.selectedNodes()).sort()).toEqual([
      'scene:root/a',
      'scene:root/b',
      'scene:root/c',
      'scene:root/t',
    ]);
    await scene.drag(outside, inside);
    expect(await scene.selectedNodes()).toEqual(['scene:root/a']);
  });

  test('the line tool draws a free-ended link on empty canvas', async () => {
    // Zoom out once so the band below is there whatever the initial fit frames.
    await scene.zoomOut();
    const view = await scene.box(scene.root);
    await scene.focus();
    await page.keyboard.press('l');
    // The band right of every node, so the whole gesture lands on empty canvas however the fixture is laid out.
    const right = await scene.nodesRight();
    const band = view.x + view.width - right;
    expect(band).toBeGreaterThan(120);
    const from = { x: right + band * 0.2, y: view.y + view.height / 2 };
    await scene.drag(from, { x: right + band * 0.8, y: from.y - 40 });
    expect(await scene.linkCount()).toBe(4);
    expect(await scene.nodeCount()).toBe(4);
  });

  test('the line tool shows no link until the pointer has moved a grid cell', async () => {
    await scene.zoomOut();
    const view = await scene.box(scene.root);
    await scene.focus();
    await page.keyboard.press('l');
    const right = await scene.nodesRight();
    // Between the shapes and the floating inspector panel, which covers the canvas's right edge.
    const panel = await scene.box(page.getByTestId('scene-view-dock'));
    const from = { x: right + (Math.min(panel.x, view.x + view.width) - right) / 2, y: view.y + view.height / 2 };
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    // A few pixels is well under a grid cell at any zoom the story fits to.
    await page.mouse.move(from.x + 3, from.y + 2, { steps: 3 });
    await expect(page.locator('[data-link-id]')).toHaveCount(3);
    await page.mouse.up();
    expect(await scene.linkCount()).toBe(3);
    // A click on the background ends the link tool: the select tool is back.
    await expect(page.getByTestId('canvas.tool.link:line')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByTestId('canvas.tool.select')).toHaveAttribute('aria-pressed', 'true');
  });

  test('picking a creation tool clears the selection', async () => {
    await scene.clickNode('scene:root/a');
    expect(await scene.selectedNodes()).toEqual(['scene:root/a']);
    await scene.focus();
    await page.keyboard.press('r');
    expect(await scene.selectedNodes()).toEqual([]);
  });

  test('the line tool links two node bodies, without aiming at a port', async () => {
    const before = await scene.linkCount();
    await scene.focus();
    await page.keyboard.press('l');
    // Centre to centre: neither end is within reach of a port, so both endpoints bind to the body.
    const from = await scene.box(scene.node('scene:root/a'));
    const to = await scene.box(scene.node('scene:root/c'));
    await scene.drag(
      { x: from.x + from.width / 2, y: from.y + from.height / 2 },
      { x: to.x + to.width / 2, y: to.y + to.height / 2 },
    );
    expect(await scene.linkCount()).toBe(before + 1);
    // No node was created: the drop landed on an existing one rather than on empty canvas.
    expect(await scene.nodeCount()).toBe(4);
    // The new link is the selection, and nothing else is.
    await expect(page.locator('[data-link-id].stroke-focus')).toHaveCount(1);
    expect(await scene.selectedNodes()).toEqual([]);
    // The hover follows the pointer, not the gesture: the source is no longer highlighted, the target under
    // the released pointer is.
    await expect(scene.node('scene:root/a')).not.toHaveClass(/outline-focus\/50/);
    await expect(scene.node('scene:root/c')).toHaveClass(/outline-focus\/50/);
  });

  test('the line tool draws nothing when a press on a node never moves', async () => {
    const links = await scene.linkCount();
    await scene.focus();
    await page.keyboard.press('l');
    // A press and release on the same point is a click, not a gesture: it must not stand in for a drag
    // that reached nothing, which would plant a node under the pointer and link to it.
    const box = await scene.box(scene.node('scene:root/a'));
    const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await scene.drag(at, at);
    expect(await scene.linkCount()).toBe(links);
    expect(await scene.nodeCount()).toBe(4);
  });

  /** Draws a node with the tool `key` on the blank scene below the fixture, as a person does. */
  const draw = async (key: string) => {
    const view = await scene.box(scene.root);
    await scene.focus();
    await page.keyboard.press(key);
    const from = { x: view.x + view.width * 0.5, y: view.y + view.height * 0.6 };
    await scene.drag(from, { x: from.x + 150, y: from.y + 80 });
  };

  test('the toolbar zooms and deletes the selection, and a drawn node is selected', async () => {
    // The fit zoom follows the fixture's bounds, so the step is read against it rather than named.
    const fitted = await scene.zoom();
    await scene.zoomIn();
    // One step is ×1.25; both readouts round, so they can disagree by a point.
    await expect.poll(async () => Math.abs((await scene.zoom()) - fitted * 1.25)).toBeLessThanOrEqual(1);
    await draw('t');
    await expect(page.locator('[data-node-id]')).toHaveCount(5);
    await page.getByTestId('scene-action-delete').click();
    await expect(page.locator('[data-node-id]')).toHaveCount(4);
    // Freehand offers auto layout; a → b → c ranks into three rows, whatever the fixture's own layout.
    await expect(page.getByTestId('scene-action-layout')).toBeEnabled();
    await page.getByTestId('scene-action-layout').click();
    await expect
      .poll(async () => {
        const rows = await Promise.all(
          ['scene:root/a', 'scene:root/b', 'scene:root/c'].map(async (id) => (await scene.box(scene.node(id))).y),
        );
        return rows[0] < rows[1] && rows[1] < rows[2];
      })
      .toBe(true);
    // A frame gets its child scene as it is drawn, so Enter opens it.
    await draw('f');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('toolbar-up')).toBeEnabled();
  });

  test('a frame opens from its zoom-in control', async () => {
    await draw('f');
    await page.getByTestId('portal-open').first().click();
    await expect(page.getByTestId('toolbar-up')).toBeEnabled();
  });

  test('the properties panel edits the selected node', async () => {
    await scene.clickNode('scene:root/c');
    const labels = await page.locator('[data-testid="properties"] label').allTextContents();
    expect(labels).toEqual(expect.arrayContaining(['Label']));
    // The style swatches sit under the Style section's heading rather than a field label of their own.
    await expect(page.locator('[data-testid="properties"] [data-testid="style-grid"]')).toBeVisible();
    // Geometry is the centre and the size, each a group of two number fields.
    expect(labels).toEqual(expect.arrayContaining(['Ports per side']));
    for (const name of ['Center', 'Size']) {
      await expect(
        page.locator('[data-testid="properties"]').getByRole('group', { name, exact: true }).getByRole('spinbutton'),
      ).toHaveCount(2);
    }
  });

  test('the style grid sets hue and tone together', async () => {
    await scene.clickNode('scene:root/a');
    const grid = page.getByTestId('style-grid');
    const option = (key: string) => grid.locator(`[data-style-option="${key}"]`);
    // An unstyled node matches no swatch.
    await expect(grid.locator('[aria-checked="true"]')).toHaveCount(0);
    // The default (flat) set's last tone is its strongest fill.
    await option('blue:3').click();
    await expect(option('blue:3')).toHaveAttribute('aria-checked', 'true');
    await expect(scene.node('scene:root/a')).toHaveClass(/bg-blue-300/);
    await option('neutral:0').click();
    await expect(option('neutral:0')).toHaveAttribute('aria-checked', 'true');
    // Tone 0 is clear: the fill goes (the selected frame's border shows the selection, not the hue).
    await expect(scene.node('scene:root/a')).toHaveClass(/bg-transparent/);
    await expect(scene.node('scene:root/a')).not.toHaveClass(/bg-blue-300/);
  });

  test('the geometry fields step by the grid and move the node', async () => {
    await scene.clickNode('scene:root/c');
    const node = await scene.box(scene.node('scene:root/c'));
    const x = page.locator('[data-testid="properties"] [role="spinbutton"]').first();
    const read = async () => Number(await x.inputValue());
    const start = await read();
    await x.focus();
    // One arrow press is a minor grid cell (the field's step annotation); Shift is the number field's ten steps.
    await x.press('ArrowUp');
    await expect.poll(read).toBe(start + DEFAULT_GRID);
    await x.press('Shift+ArrowUp');
    await expect.poll(read).toBe(start + DEFAULT_GRID + DEFAULT_GRID * 10);
    // The node followed, so the edit reached the model as an intent rather than staying in the input.
    await expect.poll(async () => (await scene.box(scene.node('scene:root/c'))).x).toBeGreaterThan(node.x);
  });

  test('a read-only view selects nothing, draws no handles and applies no edit', async ({ browser }) => {
    await close?.();
    ({ page, close } = await setupPage(browser, {
      url: storybookUrl('ui-react-ui-canvas-editor-components-2d-editor2d--readonly', PORT),
      viewportSize: { width: 1400, height: 800 },
    }));
    page.on('pageerror', (error) => errors.push(error.message));
    scene = new SceneManager(page);
    await scene.ready();
    const before = await scene.nodeCount();
    await scene.clickNode('scene:root/a');
    expect(await scene.selectedNodes()).toEqual([]);
    await expect(page.locator('[data-testid="scene-view"] svg rect[style*="cursor"]')).toHaveCount(0);
    const hovered = await scene.box(scene.node('scene:root/a'));
    await page.mouse.move(hovered.x + hovered.width / 2, hovered.y + hovered.height / 2);
    await expect(page.locator('[data-testid="scene-view"] circle.cursor-crosshair')).toHaveCount(0);
    await page.keyboard.press('Delete');
    expect(await scene.nodeCount()).toBe(before);
    // Only the select and pan tools remain, beside the story's lock toggle, and the actions bar, which only edits, is gone.
    await expect(page.locator('[data-testid="palette"] button')).toHaveCount(3);
    await expect(page.getByTestId('palette-readonly')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-testid^="scene-action-"]')).toHaveCount(0);
    // No panel floats over a read-only canvas.
    await expect(page.locator('[data-testid="properties"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="layers"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="about"]')).toHaveCount(0);
  });
});
