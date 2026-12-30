//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Hooks from '@dxos/react-ui/Hooks';
import type * as Util from '@dxos/react-ui/Util';
import { mx } from '@dxos/ui-theme';

import { translationKey } from '#translations';

/** A field as it is listed: of a type of the space, or of what an operation takes or gives. */
export type SchemaFieldItem = {
  name: string;
  /** The type as a reader would write it: `string`, `Person`, `Ref<Person>`, `Task[]`. */
  type: string;
  optional?: boolean;
  /** Whether the type names a type of the space, which is told from a plain value by its colour. */
  reference?: boolean;
  /** The typename the viewer can go to from the field; absent where there is nowhere to go. */
  target?: string;
};

export type SchemaFieldsProps = Util.ThemedClassName<{
  fields: readonly SchemaFieldItem[];
  /**
   * The height of a row, in pixels, where the host lays out by the number of rows; a name or type too long for the
   * row is cut short. Where unset a long type wraps under itself and nothing is lost.
   */
  rowHeight?: number;
  /** How many fields are left out, which the last row says. */
  hidden?: number;
  /** Called with the target of a field whose type the viewer clicks; without it no type is a button. */
  onTargetClick?: (target: string) => void;
}>;

/** The fields of a schema, each beside its type. */
export const SchemaFields = ({ classNames, fields, rowHeight, hidden = 0, onTargetClick }: SchemaFieldsProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  const fixed = rowHeight !== undefined;
  return (
    <ul className={mx('text-xs', classNames)} data-testid='schema-fields'>
      {fields.map(({ name, type, optional, reference, target }) => {
        const typeClassNames = mx(
          fixed ? 'shrink-0' : 'min-w-0 text-end break-words',
          reference ? 'text-violet-text' : 'text-description',
        );
        return (
          <li
            key={name}
            className={mx('flex justify-between gap-4', fixed ? 'items-center' : 'items-baseline py-0.5')}
            style={fixed ? { height: rowHeight } : undefined}
            data-testid='schema-fields.field'
          >
            <span className={fixed ? 'truncate' : 'shrink-0'}>{optional ? `${name}?` : name}</span>
            {target !== undefined && onTargetClick ? (
              <button
                type='button'
                className={mx('dx-focus-ring underline', typeClassNames)}
                data-testid='schema-fields.target'
                onClick={() => onTargetClick(target)}
              >
                {type}
              </button>
            ) : (
              <span className={typeClassNames}>{type}</span>
            )}
          </li>
        );
      })}
      {hidden > 0 && (
        <li className='text-description' data-testid='schema-fields.more'>
          {t('schema.more-fields.label', { count: hidden })}
        </li>
      )}
    </ul>
  );
};

SchemaFields.displayName = 'SchemaFields';
