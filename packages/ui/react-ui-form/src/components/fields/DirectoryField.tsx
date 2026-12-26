//
// Copyright 2026 DXOS.org
//

import React, { useMemo } from 'react';

import { Format } from '@dxos/echo';
import * as Hooks from '@dxos/react-ui/Hooks';

import { translationKey } from '#translations';
import { type FormFieldAction, type FormFieldRendererProps } from '#types';

import { useDirectoryPicker } from '../DirectoryPickerContext.ts';
import { TextField } from './TextField.tsx';

/** A folder's path: typed, or chosen in the host's folder dialog where it has one ({@link useDirectoryPicker}). */
export const DirectoryField = ({ action, ...props }: FormFieldRendererProps<string>) => {
  const { t } = Hooks.useTranslation(translationKey);
  const picker = useDirectoryPicker();
  const pick = useMemo<FormFieldAction | undefined>(
    () => picker && { label: t('choose-directory.label'), icon: 'ph--folder-open--regular', run: picker },
    [picker, t],
  );
  return <TextField {...props} format={Format.TypeFormat.Key} action={action ?? pick} />;
};
