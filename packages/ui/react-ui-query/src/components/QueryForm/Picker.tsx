//
// Copyright 2025 DXOS.org
//

import React, { useMemo } from 'react';

import * as Hooks from '@dxos/react-ui/Hooks';
import * as Select from '@dxos/react-ui/Select';

import { translationKey } from '#translations';

const NULL = '__NULL__';

export type PickerProps<T extends { value: string; label: string }> = {
  placeholder?: string;
  values?: T[];
  value?: string | null;
  readonly?: boolean;
  onChange?: (value: string | null) => void;
};

// TODO(wittjosiah): Should use `SelectInput` from `react-ui-form` instead.
export const Picker = <T extends { value: string; label: string }>({
  placeholder,
  values,
  value,
  readonly,
  onChange,
}: PickerProps<T>) => {
  const { t } = Hooks.useTranslation(translationKey);
  const sorted = useMemo(() => values?.sort(({ label: a }, { label: b }) => a.localeCompare(b)) ?? [], [values]);

  return (
    <Select.Root
      items={[{ value: NULL, label: t('picker-none.label') }, ...sorted]}
      value={[value ?? NULL]}
      disabled={readonly}
      onValueChange={({ value: [value] }) => onChange?.(value === NULL ? null : value)}
    >
      <Select.Trigger placeholder={placeholder ?? t('picker-select.label')} />
      <Select.Content>
        <Select.ItemGroup>
          <Select.Item item={{ value: NULL, label: t('picker-none.label') }} />
          {sorted.map(({ value, label }) => (
            <Select.Item key={value} item={{ value: value, label: label }} />
          ))}
        </Select.ItemGroup>
      </Select.Content>
    </Select.Root>
  );
};
