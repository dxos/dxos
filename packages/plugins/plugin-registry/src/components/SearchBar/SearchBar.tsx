//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Input from '@dxos/react-ui/Input';
import * as Toolbar from '@dxos/react-ui/Toolbar';

export type SearchBarProps = {
  /** Names the input for a screen reader. */
  label: string;
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
};

/** The search box a catalog page puts in its header, over the entries it narrows. */
export const SearchBar = ({ label, placeholder, value, onChange }: SearchBarProps) => (
  <Toolbar.Root>
    <Input.Root
      aria-label={label}
      placeholder={placeholder}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  </Toolbar.Root>
);

SearchBar.displayName = 'SearchBar';
