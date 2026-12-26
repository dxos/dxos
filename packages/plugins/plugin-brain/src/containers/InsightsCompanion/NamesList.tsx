//
// Copyright 2026 DXOS.org
//

import React, { useMemo, useState } from 'react';

import { Listbox } from '@dxos/react-ui-list';
import { ENTITY_ICONS } from '@dxos/react-ui-rdf';
import * as Button from '@dxos/react-ui/Button';
import * as UiHooks from '@dxos/react-ui/Hooks';

import { type NamedEntity } from '../../names.ts';
import { BrainNamespace } from '../../namespace.ts';

/** Names listed before the rest is asked for, so that the facts below stay in sight. */
const SHORT = 6;

export type NamesListProps = {
  names: readonly NamedEntity[];
  selected?: string;
  onSelect: (id: string | undefined) => void;
};

/** The people, organizations, places and events in an article; picking one asks for what is about it. */
export const NamesList = ({ names, selected, onSelect }: NamesListProps) => {
  const { t } = UiHooks.useTranslation(BrainNamespace.key);
  const [all, setAll] = useState(false);
  const shown = all ? names : names.filter(({ id }, index) => index < SHORT || id === selected);
  const items = useMemo(
    () =>
      shown.map(({ id, label, kind, linked, facts }) => ({
        value: id,
        label,
        icon: ENTITY_ICONS[kind]?.icon,
        description: [
          t(`pipeline-entity-${kind}.label`),
          linked && t('pipeline-entity-contact.label'),
          facts > 0 && t('name-facts.label', { total: facts }),
        ]
          .filter(Boolean)
          .join(' · '),
      })),
    [shown, t],
  );
  if (names.length === 0) {
    return null;
  }
  return (
    <>
      <Listbox.Root
        items={items}
        value={selected ?? ''}
        onValueChange={onSelect}
        onDeselect={() => onSelect(undefined)}
      >
        <Listbox.Content aria-label={t('names.label')} data-testid='brain.insights.names'>
          <Listbox.ItemGroup>
            <Listbox.ItemGroupLabel>{t('names.label')}</Listbox.ItemGroupLabel>
            {shown.map(({ id, kind }) => (
              <Listbox.Item key={id} id={id}>
                <Listbox.ItemIcon hue={ENTITY_ICONS[kind]?.hue} />
                <Listbox.ItemText />
                <Listbox.ItemDescription />
              </Listbox.Item>
            ))}
          </Listbox.ItemGroup>
        </Listbox.Content>
      </Listbox.Root>
      {names.length > SHORT && (
        <Button.Root variant='ghost' data-testid='brain.insights.names.more' onClick={() => setAll(!all)}>
          {all ? t('names-less.button') : t('names-more.button', { total: names.length })}
        </Button.Root>
      )}
    </>
  );
};
