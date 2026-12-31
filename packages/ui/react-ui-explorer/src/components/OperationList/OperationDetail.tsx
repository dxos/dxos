//
// Copyright 2026 DXOS.org
//

import React from 'react';

import { Form } from '@dxos/react-ui-form';
import * as Hooks from '@dxos/react-ui/Hooks';

import { translationKey } from '#translations';

import { type OperationField, type TypeOperation } from '../SchemaBrowser/index.ts';
import { SchemaFields } from '../SchemaFields/index.ts';

export type OperationDetailProps = {
  operation: TypeOperation;
};

/** What an operation is and what it takes and gives, laid out as a form that is only read. */
export const OperationDetail = ({ operation }: OperationDetailProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  const { key, name, plugin, description, inputs, outputs, inputType, outputType } = operation;
  return (
    <Form.Root readonly>
      <Form.Viewport width='full'>
        <Form.Content>
          <Form.FieldSet label={name} description={description} data-testid='operation-detail'>
            <Form.Field label={t('operations.key.label')}>
              {/* A key is one word to a reader, so it is cut short rather than broken over lines. */}
              <span className='truncate font-mono text-xs' title={key} data-testid='operation-detail.key'>
                {key}
              </span>
            </Form.Field>
            {plugin && (
              <Form.Field label={t('operations.plugin.label')}>
                <span className='truncate'>{plugin}</span>
              </Form.Field>
            )}
          </Form.FieldSet>
          <Signature label={t('operations.inputs.label')} fields={inputs} type={inputType} />
          <Signature label={t('operations.outputs.label')} fields={outputs} type={outputType} />
        </Form.Content>
      </Form.Viewport>
    </Form.Root>
  );
};

OperationDetail.displayName = 'OperationDetail';

/** One side of an operation: its fields, each beside its type, or its one type; nothing when it takes or gives nothing. */
const Signature = ({ label, fields, type }: { label: string; fields: readonly OperationField[]; type: string }) => {
  if (fields.length === 0 && type === 'void') {
    return null;
  }

  return (
    <Form.FieldSet label={label}>
      <SchemaFields
        fields={
          fields.length === 0
            ? // What is not a struct has no names, so its one type stands alone.
              [{ name: '', type }]
            : fields
        }
      />
    </Form.FieldSet>
  );
};
