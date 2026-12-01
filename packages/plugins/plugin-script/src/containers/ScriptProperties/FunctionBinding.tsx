//
// Copyright 2024 DXOS.org
//

import React, { type ChangeEvent, useCallback } from 'react';

import { getInvocationUrl } from '@dxos/compute-runtime';
import { Entity } from '@dxos/echo';
import { useClient } from '@dxos/react-client';
import { Form } from '@dxos/react-ui-form';
import * as Field from '@dxos/react-ui/Field';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Input from '@dxos/react-ui/Input';
import * as SystemButton from '@dxos/react-ui/SystemButton';

import { Script } from '#types';

import { ScriptNamespace } from '../../namespace.ts';

export type FunctionBindingProps = { object: Script.Script };

export const FunctionBinding = ({ object }: FunctionBindingProps) => {
  const { t } = Hooks.useTranslation(ScriptNamespace.key);
  const client = useClient();
  const db = Entity.getDatabase(object);
  // The script is its own deployed function.
  const fn = object;
  const functionId = Script.getFunctionId(fn);
  const functionUrl =
    functionId &&
    getInvocationUrl(functionId, client.config.values.runtime?.services?.edge?.url ?? '', {
      spaceId: db?.spaceId,
    });

  const [binding, setBinding] = Hooks.useControlledState(fn.binding ?? '');
  const handleBindingChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => setBinding(event.target.value),
    [setBinding],
  );

  const handleBindingBlur = useCallback(() => {
    Entity.update(fn, (fn) => {
      fn.binding = binding;
    });
  }, [fn, binding]);

  return (
    <Form.FieldSet label={t('remote-function-settings.heading')}>
      {functionUrl && (
        <Field.Root>
          <Field.Label>{t('function-url.label')}</Field.Label>
          <Input.Root
            disabled
            value={functionUrl}
            onChange={(event) => {
              Entity.update(fn, (fn) => {
                fn.name = event.target.value;
              });
            }}
          />
          <SystemButton.Clipboard iconOnly value={functionUrl} />
        </Field.Root>
      )}

      <Field.Root>
        <Field.Label>{t('function-binding.label')}</Field.Label>
        <Input.Root
          placeholder={t('function-binding.placeholder')}
          value={binding}
          onChange={handleBindingChange}
          onBlur={handleBindingBlur}
        />
      </Field.Root>
    </Form.FieldSet>
  );
};

FunctionBinding.displayName = 'FunctionBinding';
