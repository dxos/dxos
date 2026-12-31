//
// Copyright 2026 DXOS.org
//

import React, { useMemo } from 'react';

import { Type } from '@dxos/echo';
import * as Hooks from '@dxos/react-ui/Hooks';

import { translationKey } from '#translations';

import { shortTypename } from '../../util/index.ts';
import { DEFAULT_ICON } from '../ObjectCard/index.ts';
import { getTypeStyle } from '../SchemaBrowser/index.ts';
import { OptionPicker, type OptionPickerProps, type PickerOption } from './OptionPicker.tsx';

/** A type as a choice of a picker: its short name, with the icon and hue the type has everywhere else. */
export const toTypeOption = (type: Type.AnyEntity): PickerOption => {
  const typename = Type.getTypename(type);
  const { icon, hue } = getTypeStyle(type);
  return { value: typename, label: shortTypename(typename), icon: icon ?? DEFAULT_ICON, iconHue: hue };
};

export type TypePickerProps = Pick<OptionPickerProps, 'classNames' | 'fixed' | 'data-testid'> & {
  types: readonly Type.AnyEntity[];
  /** The typename that is chosen. */
  value?: string;
  onValueChange: (typename: string) => void;
  label?: string;
  placeholder?: string;
};

/** Picks one of a list of types, each with its icon. */
export const TypePicker = ({ types, label, placeholder, ...props }: TypePickerProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  const items = useMemo(() => types.map(toTypeOption), [types]);
  return (
    <OptionPicker
      items={items}
      label={label ?? t('type-picker.label')}
      placeholder={placeholder ?? t('type-picker.placeholder')}
      {...props}
    />
  );
};

TypePicker.displayName = 'TypePicker';
