//
// Copyright 2026 DXOS.org
//

import React, { useCallback, useMemo, useRef, useState } from 'react';

import { type Database, type Filter, type Tag } from '@dxos/echo';
import { QueryBuilder } from '@dxos/echo-query';
import { type EditorController } from '@dxos/react-ui-editor';

import { QueryFilter } from '../components/index.ts';
import { useDebouncedValue } from './useDebouncedValue.ts';

/** Debounce applied to the filter text before it reaches the query. */
const FILTER_DEBOUNCE_MS = 300;

export type UseQueryFilterProps = {
  db?: Database.Database;
  tags?: Tag.Map;
  /** Seed text; also what Clear restores. */
  initialText?: string;
  placeholder?: string;
  /** Saves the text, which parses; `anchor` is the Save button. Without it there is no Save button. */
  onSave?: (text: string, anchor: HTMLButtonElement | null) => void;
};

/**
 * State of a list's filter box: the editor text, its parse, debounced copies for the query, and the
 * rendered {@link QueryFilter} row for the list's toolbar.
 */
export const useQueryFilter = ({ db, tags, initialText = '', placeholder, onSave }: UseQueryFilterProps) => {
  const editorRef = useRef<EditorController>(null);
  const saveButtonRef = useRef<HTMLButtonElement>(null);

  const builder = useMemo(() => new QueryBuilder(tags), [tags]);
  const [text, setText] = useState<string>(initialText);
  // Supplied by the query editor, which already parses the DSL to decorate it — deriving the filter
  // here as well parsed every keystroke twice. `builder` remains for programmatic text, which raises
  // no editor event.
  const [filter, setFilter] = useState<Filter.Any | undefined>(() => builder.build(initialText).filter);

  // The query is driven by a DEBOUNCED value so typing doesn't rebuild the query (and flash the list
  // empty) on every keystroke; `useDeferredValue` still commits each intermediate keystroke.
  const debouncedText = useDebouncedValue(text, FILTER_DEBOUNCE_MS);
  const debouncedFilter = useMemo(() => builder.build(debouncedText).filter, [debouncedText, builder]);

  // Text set from here reaches the editor imperatively — a controlled `value` would race fast typing —
  // and raises no editor event, so the parse (which gates Save) is redone here too.
  const applyText = useCallback(
    (next: string) => {
      setText(next);
      setFilter(builder.build(next).filter);
      editorRef.current?.setText(next);
    },
    [builder],
  );

  // Read by handlers that append to the current text and must not be rebuilt on every keystroke.
  const textRef = useRef(text);
  textRef.current = text;

  const handleClear = useCallback(() => applyText(initialText), [initialText, applyText]);

  const handleSave = useMemo(
    () =>
      onSave &&
      (() => {
        if (filter) {
          onSave(text, saveButtonRef.current);
        }
      }),
    [onSave, filter, text],
  );

  // Memoized so its reference (a menu-builder dep) only changes when the filter props do.
  const element = useMemo(
    () => (
      <QueryFilter
        db={db}
        tags={tags}
        value={text}
        filter={filter}
        placeholder={placeholder}
        onChange={setText}
        onFilterChange={setFilter}
        onSave={handleSave}
        onClear={handleClear}
        editorRef={editorRef}
        saveButtonRef={saveButtonRef}
      />
    ),
    [db, tags, text, filter, placeholder, handleSave, handleClear],
  );

  return { text, textRef, filter, debouncedText, debouncedFilter, applyText, editorRef, element };
};
