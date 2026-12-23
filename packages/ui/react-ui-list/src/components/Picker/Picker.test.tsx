//
// Copyright 2026 DXOS.org
//

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React, { type ReactNode } from 'react';
import { afterEach, describe, expect, test } from 'vitest';

import { Picker } from './Picker.tsx';

describe('Picker', () => {
  afterEach(cleanup);

  test('the input points at the highlighted option and its listbox', () => {
    Element.prototype.scrollIntoView ??= () => {};
    render(
      <Picker.Root>
        <Picker.Input />
        <div role='listbox'>
          <Picker.Item value='a'>A</Picker.Item>
          <Picker.Item value='b'>B</Picker.Item>
        </div>
      </Picker.Root>,
    );

    const input = screen.getByRole('combobox');
    const [first, second] = screen.getAllByRole('option');
    expect(first.id).not.toBe('');
    expect(input.getAttribute('aria-activedescendant')).toBe(first.id);
    expect(input.getAttribute('aria-controls')).toBe(screen.getByRole('listbox').id);
    expect(input.getAttribute('aria-expanded')).toBe('true');

    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(input.getAttribute('aria-activedescendant')).toBe(second.id);
  });

  test('the input keeps its listbox when no option can be highlighted', () => {
    Element.prototype.scrollIntoView ??= () => {};
    const picker = (children?: ReactNode) => (
      <Picker.Root>
        <Picker.Input />
        <div role='listbox'>{children}</div>
      </Picker.Root>
    );
    const { rerender } = render(picker(<Picker.Item value='a'>A</Picker.Item>));
    const input = screen.getByRole('combobox');
    const listbox = screen.getByRole('listbox');

    for (const children of [
      undefined,
      <Picker.Item key='b' value='b' disabled>
        B
      </Picker.Item>,
    ]) {
      rerender(picker(children));
      expect(input.getAttribute('aria-activedescendant')).toBeNull();
      expect(input.getAttribute('aria-controls')).toBe(listbox.id);
      expect(input.getAttribute('aria-expanded')).toBe('true');
    }
  });
});
