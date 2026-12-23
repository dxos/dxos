//
// Copyright 2026 DXOS.org
//

import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { describe, expect, test } from 'vitest';

import { Picker } from './Picker.tsx';

describe('Picker', () => {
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
});
