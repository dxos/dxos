//
// Copyright 2026 DXOS.org
//

import React, { type MouseEvent } from 'react';

import { Entity, Ref } from '@dxos/echo';
import { URI } from '@dxos/keys';
import * as Button from '@dxos/react-ui/Button';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Typography from '@dxos/react-ui/Typography';
import { DxAnchorActivate } from '@dxos/ui-types';

import { translationKey } from '#translations';
import { type CreateOptions, type FormFieldRendererProps, type RefFieldDataProps } from '#types';

import { ObjectPicker } from '../ObjectPicker.tsx';
import { presentationFor } from '../presentation.tsx';
import { useRefNavigation } from '../RefNavigationContext.ts';
import { findRefOption } from './find-ref-option.ts';
import { useRefCandidates, useRefOptions } from './ref-options.ts';

export type RefFieldProps = FormFieldRendererProps & RefFieldDataProps & CreateOptions;

/**
 * A single reference picked with the next `ObjectPicker` (Combobox trigger mode): a button showing the target opens a
 * searchable list of candidates with their descriptions and, when the caller can persist one, an inline create form
 * whose row takes `createOptionLabel` and `createOptionIcon`. While the selected target is one the host app can open
 * (`RefNavigationProvider`), a button beside the picker navigates to it as an anchor does (`DxAnchorActivate` with
 * `navigate`), which the host app handles.
 */
export const RefField = ({
  type,
  readonly,
  label,
  placeholder,
  presentation,
  getValue,
  onValueChange,
  onBlur,
  createInitialValuePath,
  createFieldMap,
  createOptionIcon,
  jsonPath,
  ...props
}: RefFieldProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  const navigation = useRefNavigation();
  const { typename, options, results, createSchema, createLabel, create } = useRefCandidates({
    ...props,
    refType: type,
  });
  const selected = findRefOption(getValue(), useRefOptions(getValue(), options));
  // Matched by the id the default options use, as the type icons are (`withEntityIcons`).
  const target = selected && results.find((result) => Entity.getURI(result, { prefer: 'named' }) === selected.id);
  const navigable = !!target && !!navigation?.canNavigate(target);
  if (!typename) {
    return null;
  }
  if (readonly || presentationFor(presentation).isStatic) {
    return (
      <Typography.Text truncate tone={selected ? 'default' : 'muted'}>
        {selected?.label ?? t('empty-readonly-ref-field.label')}
      </Typography.Text>
    );
  }

  const handleNavigate = (event: MouseEvent<HTMLButtonElement>) => {
    if (selected) {
      const trigger = event.currentTarget;
      trigger.dispatchEvent(new DxAnchorActivate({ eid: selected.id, label: selected.label, trigger, navigate: true }));
    }
  };

  return (
    // Always the group, so picking a target adds the button without remounting the picker and losing its focus.
    <Button.Group compact>
      <ObjectPicker
        options={options}
        value={selected?.id}
        placeholder={placeholder || label || t('ref-field.placeholder')}
        createSchema={createSchema}
        createInitialValuePath={createInitialValuePath}
        createFieldMap={createFieldMap}
        createLabel={createLabel}
        createIcon={createOptionIcon}
        onCreate={
          create &&
          (async (values) => {
            const created = await create(values);
            if (created) {
              onValueChange(type, Ref.make(created));
              onBlur();
            }
          })
        }
        // A pick is the whole edit, so it commits as a select does; without the blur an auto-saving form never saves it.
        onSelect={(id) => {
          onValueChange(type, id ? Ref.fromURI(URI.make(id)) : undefined);
          onBlur();
        }}
      />
      {navigable && (
        <Button.Root
          variant='ghost'
          icon='ph--arrow-square-out--regular'
          iconOnly
          label={t('ref-field-navigate.label')}
          data-testid={`${jsonPath}.navigate`}
          onClick={handleNavigate}
        />
      )}
    </Button.Group>
  );
};
