//
// Copyright 2026 DXOS.org
//

import React, { useEffect, useRef, useState } from 'react';

import { Format } from '@dxos/echo';
import { log } from '@dxos/log';
import { useDynamicRef } from '@dxos/react-hooks';
import * as Button from '@dxos/react-ui/Button';
import * as Dialog from '@dxos/react-ui/Dialog';
import { useTranslation } from '@dxos/react-ui/Hooks';
import * as Input from '@dxos/react-ui/Input';

import { translationKey } from '#translations';
import { type FormFieldRendererProps } from '#types';

import { useFormExtensions } from '../../hooks/index.ts';
import { FormStaticValue } from '../FormFieldRow.tsx';
import { FormErrorText } from '../FormParts.tsx';
import { presentationFor } from '../presentation.tsx';
import { InputEditor } from './InputEditor.tsx';

export const TextField = ({
  type,
  format,
  readonly,
  label,
  placeholder,
  presentation,
  action,
  autoFocus,
  jsonPath,
  path,
  collaborative,
  getValue,
  onBlur,
  onValueChange,
  onRevert,
}: FormFieldRendererProps<string>) => {
  const extensions = useFormExtensions(
    collaborative && path && jsonPath !== undefined ? { path, jsonPath } : undefined,
  );
  const value = getValue() ?? '';
  // An action resolves after later renders. Only the newest run of a mounted field that nobody has edited since
  // writes, through the latest callbacks, and only while the value is still the one it started from.
  const latest = useDynamicRef({ value, onValueChange, onBlur });
  const runRef = useRef(0);
  const [actionFailed, setActionFailed] = useState(false);
  const { t } = useTranslation(translationKey);
  useEffect(
    () => () => {
      runRef.current++;
    },
    [],
  );
  const { isStatic, showLabel } = presentationFor(presentation);
  if (isStatic) {
    return <FormStaticValue value={value} format={format} />;
  }
  if (collaborative) {
    return (
      <InputEditor
        extensions={extensions}
        placeholder={placeholder}
        readonly={!!readonly}
        {...((presentation === 'title' || presentation === 'plain') && { variant: presentation })}
        testId={jsonPath}
      />
    );
  }

  // An opaque identifier is not prose: no spellcheck squiggles, no autocorrect, no capitalisation.
  const key = format === Format.TypeFormat.Key;
  const handleAction = () => {
    const run = ++runRef.current;
    setActionFailed(false);
    return action
      ?.run(value || undefined)
      .then((next) => {
        if (next !== undefined && run === runRef.current && latest.current.value === value) {
          latest.current.onValueChange(type, next);
          latest.current.onBlur();
        }
      })
      .catch((error) => {
        log.warn('field action failed', { error });
        if (run === runRef.current && latest.current.value === value) {
          setActionFailed(true);
        }
      });
  };

  return (
    <>
      <Input.Root
        noAutoFill
        autoFocus={autoFocus}
        // A popup moves the focus once it is open, to what is marked with this rather than to what already has it.
        {...(autoFocus && { [Dialog.DIALOG_AUTOFOCUS_ATTRIBUTE]: '' })}
        disabled={!!readonly}
        placeholder={placeholder}
        // A row that draws no label names its control itself.
        aria-label={showLabel ? undefined : label || undefined}
        value={value}
        onBlur={onBlur}
        onChange={(event) => {
          runRef.current++;
          setActionFailed(false);
          onValueChange(type, event.target.value);
        }}
        // Enter commits the field as leaving it does, so an auto-saving form saves without the user tabbing away.
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
            onBlur();
          }
          // Escape drops the uncommitted edit, so the field shows the saved value and its blur saves nothing.
          if (event.key === 'Escape') {
            runRef.current++;
            onRevert();
          }
        }}
        data-testid={jsonPath}
        end={
          action && (
            <Button.Root
              variant='ghost'
              compact
              icon={action.icon}
              iconOnly
              label={action.label}
              disabled={!!readonly}
              data-testid={`${jsonPath}.action`}
              onClick={handleAction}
            />
          )
        }
        {...((presentation === 'title' || presentation === 'plain') && { variant: presentation })}
        {...(key && { variant: 'mono', spellCheck: false, autoCorrect: 'off', autoCapitalize: 'none' })}
      />
      <FormErrorText>{actionFailed && t('action-failed.error', { action: action?.label })}</FormErrorText>
    </>
  );
};
