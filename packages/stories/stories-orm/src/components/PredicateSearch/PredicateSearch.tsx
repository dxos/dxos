//
// Copyright 2026 DXOS.org
//

import React, { useMemo, useRef } from 'react';

import { InputEditor } from '@dxos/react-ui-form';

import { predicateSearch } from './extension.ts';
import { type PredicateDefinition } from './parser.ts';

export type PredicateSearchProps = {
  predicates: readonly PredicateDefinition[];
  /** The text the box starts with; give the box a new `key` to replace what it holds. */
  initialValue?: string;
  placeholder?: string;
  /** How long typing must pause before a value lookup is asked. */
  debounceMs?: number;
  autoFocus?: boolean;
  onChange?: (text: string) => void;
  /** Called with the text when Enter is pressed. */
  onSubmit?: (text: string) => void;
  testId?: string;
};

/** A one-line search box that completes and marks `name:value` predicates. */
export const PredicateSearch = ({ predicates, debounceMs, onSubmit, ...props }: PredicateSearchProps) => {
  // Read through a ref: a new extension would rebuild the editor and drop its focus.
  const submitRef = useRef(onSubmit);
  submitRef.current = onSubmit;
  const extensions = useMemo(
    () => [predicateSearch({ predicates, debounceMs, onSubmit: (text) => submitRef.current?.(text) })],
    [predicates, debounceMs],
  );
  return <InputEditor {...props} extensions={extensions} />;
};
