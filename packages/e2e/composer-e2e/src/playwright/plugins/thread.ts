//
// Copyright 2024 DXOS.org
//

import { type Locator, type Page, expect } from '@playwright/test';

// TODO(wittjosiah): If others find this useful, factor out the thread plugin.
export const Thread = {
  /** Creates a channel in the open space. */
  createChannel: async (page: Page, name: string) => {
    await page.getByTestId('navtree.workspace.visible').getByTestId('spacePlugin.createObject').first().click();
    const form = page.getByTestId('create-channel-form');
    // Loading the form's chunk drops the dialog back to its type list, so the first pick may not stick.
    await expect(async () => {
      // A form that opened after the last attempt gave up has replaced the type list.
      if (!(await form.isVisible())) {
        await page.getByTestId('create-object-form.type.org.dxos.type.channel').click({ timeout: 5_000 });
      }
      await expect(form).toBeVisible({ timeout: 5_000 });
    }).toPass({ timeout: 30_000 });
    await form.getByRole('textbox').first().fill(name);
    await page.locator('[data-scope="dialog"][data-part="content"]').getByTestId('save-button').click();
    await form.waitFor({ state: 'detached' });
  },

  createComment: async (page: Page, plankLocator: Locator, comment: string) => {
    // A narrow plank collapses the action into the toolbar's ⋮ menu, which renders its items in a portal once opened.
    const inlineButton = plankLocator.getByTestId('comments.comment.add');
    const overflow = plankLocator.getByTestId('toolbar.overflow');
    await expect(inlineButton.or(overflow).first()).toBeVisible();
    const inline = await inlineButton.isVisible();
    if (!inline) {
      await overflow.click();
    }
    // The opened menu is the only portalled one, so outside the plank only its item can match.
    const addButton = inline ? inlineButton : page.getByRole('menu').getByTestId('comments.comment.add');
    // The button's disabled state is driven by aspect, which updates via a
    // debounce after a CodeMirror selection dispatch. Wait until it is enabled.
    await expect(addButton).toBeEnabled();
    // The previous thread stays current until the new draft renders, so match only a thread that did not exist.
    // Object ids, not element ids: a thread's element id changes spelling when its draft persists.
    const existing = await Thread.getThreads(page).evaluateAll((elements) =>
      elements.map((element) => element.id.split('/').pop()),
    );
    await addButton.click();
    const notExisting = existing.map((objectId) => `:not([id$="/${objectId}"])`).join('');
    const currentThread = page.locator(`[data-testid=thread][aria-current="location"]${notExisting}`);
    await expect(currentThread, 'a new thread is current after creating a comment').toHaveCount(1);
    const input = Thread.getReplyInput(currentThread);
    await input.fill(comment);
    await input.press('Enter');
  },

  getComments: (page: Page) => page.getByTestId('cm-comment'),

  getComment: (page: Page, text: string) => page.getByTestId('cm-comment').filter({ hasText: text }),

  getThreads: (page: Page) => page.getByTestId('thread'),

  getThread: (page: Page, text: string) =>
    page.getByTestId('thread').filter({ has: page.getByTestId('thread.heading').filter({ hasText: text }) }),

  getCurrentThread: (page: Page) => page.locator('[data-testid=thread][aria-current="location"]'),

  /**
   * Every rendered thread as `<id>:<aria-current>`, for attributing a missing or misplaced current
   * marker. DOM-only, so it adds no cost to a passing run.
   */
  describeThreads: async (page: Page): Promise<string> => {
    const threads = await page
      .getByTestId('thread')
      .evaluateAll((elements) =>
        elements.map((element) => `${element.id || '(no id)'}:${element.getAttribute('aria-current') ?? 'null'}`),
      )
      .catch(() => [] as string[]);
    return threads.length > 0 ? threads.join(', ') : '(none rendered)';
  },

  /**
   * Every rendered comment mark as `<threadId>:<data-current>`, the editor-side counterpart to
   * {@link describeThreads}.
   */
  describeComments: async (page: Page): Promise<string> => {
    const marks = await page
      .getByTestId('cm-comment')
      .evaluateAll((elements) =>
        elements.map(
          (element) =>
            `${(element.getAttribute('data-comment-id') ?? '?').split('/').pop()}:${element.getAttribute('data-current') ?? 'null'}`,
        ),
      )
      .catch(() => [] as string[]);
    return marks.length > 0 ? [...new Set(marks)].join(', ') : '(none rendered)';
  },

  /**
   * Asserts the marker is on the thread AND the comment naming `text`, reporting the whole marker
   * state on failure since a bare `toHaveAttribute` cannot say whether it went missing or landed
   * elsewhere.
   */
  expectCurrent: async (page: Page, text: string): Promise<void> => {
    try {
      await expect(Thread.getComment(page, text)).toHaveAttribute('data-current', '1');
      await expect(Thread.getThread(page, text)).toHaveAttribute('aria-current', 'location');
    } catch (err) {
      throw new Error(
        `marker not on "${text}" — threads: ${await Thread.describeThreads(page)}; comments: ${await Thread.describeComments(page)}`,
        { cause: err },
      );
    }
  },

  deleteThread: (thread: Locator) => thread.getByTestId('thread.delete').click(),

  getMessages: (thread: Locator) => thread.getByTestId('thread.message'),

  getMessage: (thread: Locator, current: string) => thread.getByTestId('thread.message').filter({ hasText: current }),

  /**
   * The thread's reply composer, scoped by `thread.reply` rather than the last `role=textbox`: message
   * bodies are CodeMirror editors too, so ordering could pick the wrong one to type into.
   */
  getReplyInput: (thread: Locator) => thread.getByTestId('thread.reply').getByRole('textbox'),

  addMessage: async (thread: Locator, message: string) => {
    const input = Thread.getReplyInput(thread);
    await input.fill(message);
    await input.press('Enter');
  },

  /** Presses a button of the message's toolbar, which only takes the pointer while the message is hovered. */
  pressMessageButton: async (message: Locator, button: 'edit' | 'delete') => {
    await message.hover();
    await message.getByTestId(`thread.message.${button}`).click();
  },

  deleteMessage: (message: Locator) => Thread.pressMessageButton(message, 'delete'),
};
