//
// Copyright 2026 DXOS.org
//

import React, { Fragment, type ReactNode } from 'react';

import { Form } from '@dxos/react-ui-form';
import * as Hooks from '@dxos/react-ui/Hooks';

import { ExplorerNamespace } from '../../namespace.ts';
import { type OperationDescription, type OperationField } from '../SchemaDiagram/index.ts';

export type OperationDetailProps = {
  operation: OperationDescription;
  /** The service it runs through, where one stands behind it. */
  service?: ReactNode;
  /** The permissions it requires of its caller. */
  permissions?: ReactNode;
};

/** What an operation is and what it takes and gives, laid out as a form that is only read. */
export const OperationDetail = ({ operation, service, permissions }: OperationDetailProps) => {
  const { t } = Hooks.useTranslation(ExplorerNamespace.key);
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
            {service && (
              <Form.Field label={t('operations.service.label')}>
                <div className='flex min-w-0 flex-wrap gap-1'>{service}</div>
              </Form.Field>
            )}
            {permissions && (
              <Form.Field label={t('operations.permissions.label')}>
                <div className='flex min-w-0 flex-wrap gap-1'>{permissions}</div>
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

/** A type of the space or a ref to one is told from a plain value by its colour. */
const typeColor = (type: string): string => (/^(Ref<|[A-Z])/.test(type) ? 'text-violet-text' : 'text-green-text');

/** One side of an operation: its fields, each beside its type, or its one type; nothing when it takes or gives nothing. */
const Signature = ({ label, fields, type }: { label: string; fields: readonly OperationField[]; type: string }) => {
  if (fields.length === 0 && type === 'void') {
    return null;
  }

  return (
    <Form.FieldSet label={label}>
      {fields.length === 0 ? (
        <span className={`font-mono text-xs ${typeColor(type)}`}>{type}</span>
      ) : (
        // Two columns, name then type, so a reader runs down the types as down a signature. The name keeps its
        // width and a long type wraps under itself, so neither is ever lost to the other.
        <dl className='grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 font-mono text-xs'>
          {fields.map(({ name, type, optional }) => (
            <Fragment key={name}>
              <dt className='text-sky-text'>{optional ? `${name}?` : name}</dt>
              <dd className={`text-end break-words ${typeColor(type)}`}>{type}</dd>
            </Fragment>
          ))}
        </dl>
      )}
    </Form.FieldSet>
  );
};
