//
// Copyright 2026 DXOS.org
//

import { render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { describe, expect, test } from 'vitest';

import { Listbox } from './Listbox.tsx';

const items = [
  { value: 'a', label: 'A' },
  { value: 'b', label: 'B' },
];

const List = ({ value }: { value?: string }) => (
  <Listbox.Root items={items} value={value} onValueChange={() => {}}>
    <Listbox.Content aria-label='List'>
      {items.map((item) => (
        <Listbox.Item key={item.value} id={item.value} />
      ))}
    </Listbox.Content>
  </Listbox.Root>
);

const selected = () =>
  screen
    .getAllByRole('option')
    .flatMap((option) => (option.getAttribute('aria-selected') === 'true' ? [option.textContent] : []));

describe('Listbox', () => {
  test('a host clears the selection by passing undefined', async () => {
    const { rerender } = render(<List value='a' />);
    await waitFor(() => expect(selected()).toEqual(['A']));
    rerender(<List value={undefined} />);
    await waitFor(() => expect(selected()).toEqual([]));
    rerender(<List value='b' />);
    await waitFor(() => expect(selected()).toEqual(['B']));
  });
});
