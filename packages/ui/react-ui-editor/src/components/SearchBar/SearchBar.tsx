//
// Copyright 2026 DXOS.org
//

import React, { type KeyboardEvent, useEffect, useRef, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';

import * as Button from '@dxos/react-ui/Button';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Input from '@dxos/react-ui/Input';
import * as Layout from '@dxos/react-ui/Layout';
import * as ToggleGroup from '@dxos/react-ui/ToggleGroup';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import type * as Util from '@dxos/react-ui/Util';
import {
  SEARCH_FIELD_ATTRIBUTE,
  type SearchController,
  type SearchOptions,
  type SearchPanel,
  type SearchStatus,
} from '@dxos/ui-editor';
import { mx } from '@dxos/ui-theme';

import { translationKey } from '#translations';

/** The ways of matching a user turns on, in the order shown. */
const modes = [
  { id: 'caseSensitive', icon: 'ph--text-aa--regular', label: 'search.case-sensitive.label' },
  { id: 'wholeWord', icon: 'ph--text-t--regular', label: 'search.whole-word.label' },
  { id: 'regexp', icon: 'ph--asterisk--regular', label: 'search.regexp.label' },
] as const satisfies { id: keyof SearchOptions; icon: string; label: string }[];

export type SearchBarProps = Util.ThemedClassName<{ controller: SearchController }>;

/**
 * Search and replace for an editor of any kind, drawn from its `SearchController`. Enter and Shift-Enter step through
 * the matches from the search field, and Escape closes it.
 */
export const SearchBar = ({ classNames, controller }: SearchBarProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  const status = useSyncExternalStore(controller.subscribe, () => controller.status);
  const { options, valid, count, readOnly } = status;

  const fieldRef = useRef<HTMLInputElement>(null);
  const focusField = () => {
    fieldRef.current?.focus();
    fieldRef.current?.select();
  };
  useEffect(focusField, []);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const run = getKeyAction(event, controller, focusField);
    if (run) {
      event.preventDefault();
      event.stopPropagation();
      run();
    }
  };

  const handleEnter = (action: (event: KeyboardEvent) => void) => (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      event.preventDefault();
      action(event);
    }
  };

  /** With no match left the buttons are disabled, and a disabled button drops the focus out of the bar. */
  const handleReplace = (replace: () => void) => () => {
    replace();
    if (controller.status.count === 0) {
      focusField();
    }
  };

  const active = modes.filter(({ id }) => options[id]).map(({ id }) => id);

  return (
    // Each toolbar is one tab stop, so Tab goes from the search field to the replacement in two steps.
    <Layout.Grid
      role='search'
      aria-label={t('search.label')}
      cols={['minmax(8rem, 20rem)', 'fill']}
      gap='xs'
      align='center'
      classNames={mx('px-1', classNames)}
      data-testid='editor.search'
      asChild
    >
      <div onKeyDown={handleKeyDown}>
        <Input.Root
          {...{ [SEARCH_FIELD_ATTRIBUTE]: 'true' }}
          noAutoFill
          aria-label={t('search.label')}
          aria-invalid={!valid || undefined}
          placeholder={t('search.label')}
          value={options.search}
          end={<SearchCount status={status} />}
          onChange={(event) => controller.setOptions({ search: event.target.value })}
          onKeyDown={handleEnter(({ shiftKey }) => (shiftKey ? controller.previous() : controller.next()))}
          ref={fieldRef}
        />
        <Toolbar.Root aria-label={t('search.label')}>
          <Toolbar.ToggleGroup
            type='multiple'
            aria-label={t('search.modes.label')}
            value={active}
            onValueChange={(value) => {
              const mode = modes.find(({ id }) => value.includes(id) !== options[id]);
              if (mode) {
                controller.setOptions({ [mode.id]: !options[mode.id] });
              }
            }}
          >
            {modes.map(({ id, icon, label }) => (
              <ToggleGroup.Item
                key={id}
                value={id}
                variant='ghost'
                icon={icon}
                iconOnly
                label={t(label)}
                data-testid={`editor.search.${id}`}
              />
            ))}
          </Toolbar.ToggleGroup>
          <Toolbar.Separator />
          <Button.Root
            variant='ghost'
            icon='ph--arrow-up--regular'
            iconOnly
            label={t('search.previous.label')}
            disabled={count === 0}
            onClick={() => controller.previous()}
            data-testid='editor.search.previous'
          />
          <Button.Root
            variant='ghost'
            icon='ph--arrow-down--regular'
            iconOnly
            label={t('search.next.label')}
            disabled={count === 0}
            onClick={() => controller.next()}
            data-testid='editor.search.next'
          />
          {controller.selectAll && (
            <Button.Root
              variant='ghost'
              icon='ph--selection-all--regular'
              iconOnly
              label={t('search.select-all.label')}
              disabled={count === 0}
              onClick={() => controller.selectAll?.()}
              data-testid='editor.search.select-all'
            />
          )}
          <Toolbar.Separator variant='gap' />
          <Button.Root
            variant='ghost'
            icon='ph--x--regular'
            iconOnly
            label={t('search.close.label')}
            onClick={() => controller.close()}
            data-testid='editor.search.close'
          />
        </Toolbar.Root>
        {!readOnly && (
          <>
            <Input.Root
              noAutoFill
              aria-label={t('search.replace.label')}
              placeholder={t('search.replace.label')}
              value={options.replace}
              onChange={(event) => controller.setOptions({ replace: event.target.value })}
              onKeyDown={handleEnter(() => controller.replace())}
              data-testid='editor.search.replacement'
            />
            <Toolbar.Root aria-label={t('search.replace.label')}>
              <Button.Root
                variant='ghost'
                icon='ph--swap--regular'
                iconOnly
                label={t('search.replace.label')}
                disabled={count === 0}
                onClick={handleReplace(() => controller.replace())}
                data-testid='editor.search.replace'
              />
              <Button.Root
                variant='ghost'
                icon='ph--checks--regular'
                iconOnly
                label={t('search.replace-all.label')}
                disabled={count === 0}
                onClick={handleReplace(() => controller.replaceAll())}
                data-testid='editor.search.replace-all'
              />
            </Toolbar.Root>
          </>
        )}
      </div>
    </Layout.Grid>
  );
};

SearchBar.displayName = 'SearchBar';

/** What a key does anywhere in the bar: the editor's own bindings see only keys pressed in the text. */
const getKeyAction = (
  { key, shiftKey, metaKey, ctrlKey, altKey }: KeyboardEvent,
  controller: SearchController,
  focusField: () => void,
): (() => void) | undefined => {
  const mod = (metaKey || ctrlKey) && !altKey;
  const letter = key.toLowerCase();
  if (key === 'Escape') {
    return () => controller.close();
  }
  if (mod && letter === 'f') {
    return focusField;
  }
  if (key === 'F3' || (mod && letter === 'g')) {
    return () => (shiftKey ? controller.previous() : controller.next());
  }
  return undefined;
};

/** Always an element, though an empty one: a field that gains an adornment is drawn anew, and loses the focus. */
const SearchCount = ({ status: { options, valid, count, current } }: { status: SearchStatus }) => {
  const { t } = Hooks.useTranslation(translationKey);
  const text = !options.search
    ? ''
    : !valid
      ? t('search.invalid.message')
      : count === 0
        ? t('search.empty.message')
        : current > 0
          ? t('search.position.message', { current, total: count })
          : String(count);
  return (
    <span
      role='status'
      className='text-xs text-fg-muted whitespace-nowrap tabular-nums'
      data-testid='editor.search.count'
    >
      {text}
    </span>
  );
};

export type SearchPanelPortalProps = { panel?: SearchPanel };

/** The search bar of an editor's open search, in the place the editor made for it; nothing while it is closed. */
export const SearchPanelPortal = ({ panel }: SearchPanelPortalProps) =>
  panel ? createPortal(<SearchBar controller={panel.controller} />, panel.dom) : null;

SearchPanelPortal.displayName = 'SearchPanelPortal';
