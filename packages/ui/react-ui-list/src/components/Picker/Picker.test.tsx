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
        <Picker.List>
          <Picker.Item value='a'>A</Picker.Item>
          <Picker.Item value='b'>B</Picker.Item>
        </Picker.List>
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

  test('the input names its listbox while that is mounted, with or without an option to highlight', () => {
    Element.prototype.scrollIntoView ??= () => {};
    const picker = (list?: ReactNode) => (
      <Picker.Root>
        <Picker.Input />
        {list}
      </Picker.Root>
    );
    const disabled = (
      <Picker.Item value='a' disabled>
        A
      </Picker.Item>
    );
    const { rerender } = render(picker(<Picker.List />));
    const input = screen.getByRole('combobox');

    for (const children of [undefined, <Picker.Item value='a'>A</Picker.Item>, disabled, undefined]) {
      rerender(picker(<Picker.List>{children}</Picker.List>));
      expect(input.getAttribute('aria-controls')).toBe(screen.getByRole('listbox').id);
      expect(input.getAttribute('aria-expanded')).toBe('true');
      expect(input.hasAttribute('aria-activedescendant')).toBe(children !== undefined && children !== disabled);
    }

    for (const list of [<ul key='list' />, <ol key='list' />]) {
      rerender(picker(<Picker.List asChild>{list}</Picker.List>));
      expect(screen.getByRole('listbox').id).not.toBe('');
      expect(input.getAttribute('aria-controls')).toBe(screen.getByRole('listbox').id);
    }

    rerender(picker());
    expect(input.hasAttribute('aria-controls')).toBe(false);
    expect(input.getAttribute('aria-expanded')).toBe('false');
  });
});
