//
// Copyright 2025 DXOS.org
//

import React, { type Ref } from 'react';

import { type Database, type Filter, type Tag } from '@dxos/echo';
import { type EditorController } from '@dxos/react-ui-editor';
import * as Button from '@dxos/react-ui/Button';
import * as Hooks from '@dxos/react-ui/Hooks';

import { translationKey } from '#translations';

import { QueryEditor } from '../QueryEditor/index.ts';

export type QueryFilterProps = {
  db?: Database.Database;
  tags?: Tag.Map;
  value: string;
  /** Parsed filter; save is enabled only when the text parses. */
  filter?: Filter.Any;
  placeholder?: string;
  onChange: (value: string) => void;
  /** The editor's own parse of the text, so the filter is not rebuilt again per keystroke here. */
  onFilterChange: (filter: Filter.Any | undefined) => void;
  onClear: () => void;
  /** Without it there is no Save button. */
  onSave?: () => void;
  editorRef: Ref<EditorController>;
  saveButtonRef?: Ref<HTMLButtonElement>;
};

/** Filter row slotted into a list article's toolbar (query editor + save/clear actions). */
export const QueryFilter = ({
  db,
  tags,
  value,
  filter,
  placeholder,
  onChange,
  onFilterChange,
  onClear,
  onSave,
  editorRef,
  saveButtonRef,
}: QueryFilterProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  return (
    <>
      <QueryEditor
        classNames='grow min-w-0 ps-1'
        db={db}
        tags={tags}
        value={value}
        placeholder={placeholder}
        onChange={onChange}
        onFilterChange={({ filter }) => onFilterChange(filter)}
        // The editor's own placeholder already names `#`; the trigger hint would render run into it.
        commandHint={false}
        ref={editorRef}
      />
      {onSave && (
        <Button.Root
          disabled={!filter}
          icon='ph--folder-plus--regular'
          iconOnly
          label={t('query-filter-save-button.label')}
          onClick={onSave}
          ref={saveButtonRef}
        />
      )}
      <Button.Root icon='ph--x--regular' iconOnly label={t('query-filter-clear-button.label')} onClick={onClear} />
    </>
  );
};
