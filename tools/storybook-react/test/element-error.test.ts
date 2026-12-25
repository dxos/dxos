//
// Copyright 2026 DXOS.org
//

// @vitest-environment happy-dom

import { configure, findByText, getByText, getConfig, waitFor } from 'storybook/test';
import { afterEach, beforeEach, describe, test } from 'vitest';

import { installElementError } from '../.storybook/element-error.ts';

const { getElementError } = getConfig();

const makeContainer = () => {
  const container = document.createElement('div');
  container.innerHTML = '<p>present</p>';
  document.body.append(container);
  return container;
};

describe('installElementError', () => {
  let printed = 0;

  beforeEach(() => {
    printed = 0;
    configure({
      getElementError: (message, container) => {
        printed++;
        return getElementError(message, container);
      },
    });
    installElementError();
  });

  afterEach(() => {
    configure({ getElementError });
    document.body.replaceChildren();
  });

  test('prints the DOM once when a wait times out, not on every poll', async ({ expect }) => {
    const container = makeContainer();
    let polls = 0;
    const error = await waitFor(
      () => {
        polls++;
        return getByText(container, 'absent');
      },
      { container, timeout: 200, interval: 10 },
    ).catch((error: Error) => error);

    expect(polls).toBeGreaterThan(2);
    expect(printed).toEqual(1);
    expect(error).toMatchObject({ name: 'TestingLibraryElementError' });
    expect(error).toHaveProperty('message', expect.stringContaining('Unable to find an element with the text: absent'));
    expect(error).toHaveProperty('message', expect.stringContaining('present'));
  });

  test('finds an element that appears while waiting', async ({ expect }) => {
    const container = makeContainer();
    const found = findByText(container, 'late');
    const late = document.createElement('p');
    late.textContent = 'late';
    container.append(late);
    expect(await found).toBe(late);
    expect(printed).toEqual(0);
  });

  test('a query outside a wait still prints the DOM', ({ expect }) => {
    const container = makeContainer();
    expect(() => getByText(container, 'absent')).toThrow('present');
    expect(printed).toEqual(1);
  });
});
