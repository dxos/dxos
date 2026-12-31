//
// Copyright 2026 DXOS.org
//

import React from 'react';

import { TypeFormat } from '@dxos/echo/Format';
import { SyntaxHighlighter } from '@dxos/react-ui-syntax-highlighter';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Tooltip from '@dxos/react-ui/Tooltip';
import type * as Util from '@dxos/react-ui/Util';
import { mx } from '@dxos/ui-theme';

import { translationKey } from '#translations';

import { formatType, shortenType } from './type-text.ts';

/** What a word of a type is, which its colour tells. */
type TypeTokenKind = 'schema' | 'builtin' | 'primitive' | 'format' | 'structure' | 'plain';

const TOKEN_CLASS_NAMES: Record<TypeTokenKind, string> = {
  schema: 'text-blue-text',
  builtin: 'text-pink-text',
  primitive: 'text-emerald-text',
  format: 'text-amber-text',
  structure: 'text-purple-text',
  plain: 'text-description',
};

const PRIMITIVES = ['string', 'number', 'boolean', 'bigint', 'symbol', 'enum'];

const STRUCTURES = ['object', 'record', 'union', 'any', 'unknown', 'never', 'void', 'null', 'undefined'];

/** What ECHO and the language give, as against the types a space defines. */
const BUILTINS = [
  'Ref',
  'ref',
  'Object',
  'Relation',
  'Array',
  'ReadonlyArray',
  'Record',
  'Map',
  'Set',
  'Promise',
  'Date',
  'Uint8Array',
];

/** The names ECHO gives its formats, which a type of a space may share: a ref to such a type has a target. */
const FORMATS = Object.keys(TypeFormat);

/** A quoted literal, a word, or whatever lies between words. */
const TOKEN = /'[^']*'|"[^"]*"|[A-Za-z_$][\w$]*|[^A-Za-z_$'"]+/g;

/** A word before a colon names a property of an inline shape, and is no type. */
const PROPERTY = /^\??\s*:/;

const kindOfToken = (token: string, rest: string, reference: boolean): TypeTokenKind => {
  if (/^['"]/.test(token)) {
    return 'primitive';
  }
  if (!/^[A-Za-z_$]/.test(token) || PROPERTY.test(rest)) {
    return 'plain';
  }
  if (BUILTINS.includes(token) || (!reference && FORMATS.includes(token))) {
    return 'builtin';
  }
  if (PRIMITIVES.includes(token)) {
    return 'primitive';
  }
  if (STRUCTURES.includes(token)) {
    return 'structure';
  }
  // A type of a space is written with a capital; any other word is the name of a format.
  return /^[A-Z]/.test(token) ? 'schema' : 'format';
};

type TypeTextProps = {
  type: string;
  reference?: boolean;
  /** Makes the name of a type of the space a button; the built-in round it, as the `Ref` of `Ref<Task>`, stays text. */
  onTypeClick?: () => void;
};

/** A type with each of its words in the colour of what it is, so `Ref<Task>` tells the built-in from the type. */
const TypeText = ({ type, reference = false, onTypeClick }: TypeTextProps) => {
  const tokens = [...type.matchAll(TOKEN)];
  return (
    <>
      {tokens.map((match) => {
        const kind = kindOfToken(match[0], type.slice(match.index + match[0].length), reference);
        if (kind === 'schema' && onTypeClick) {
          return (
            <button
              key={match.index}
              type='button'
              className={mx('dx-focus-ring hover:underline', TOKEN_CLASS_NAMES[kind])}
              data-kind={kind}
              data-testid='schema-fields.target'
              onClick={(event) => {
                // The name goes to its type; a click on it is not one on whatever holds the list.
                event.stopPropagation();
                onTypeClick();
              }}
            >
              {match[0]}
            </button>
          );
        }
        return (
          <span key={match.index} className={TOKEN_CLASS_NAMES[kind]} data-kind={kind}>
            {match[0]}
          </span>
        );
      })}
    </>
  );
};

/** A field as it is listed: of a type of the space, or of what an operation takes or gives. */
export type SchemaFieldItem = {
  name: string;
  /** The type as a reader would write it: `string`, `Person`, `Ref<Person>`, `Task[]`. */
  type: string;
  optional?: boolean;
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
  /** Called with the target of a field whose type name the viewer clicks; without it no type is a button. */
  onTargetClick?: (target: string) => void;
}>;

/** The fields of a schema, each beside its type. */
export const SchemaFields = ({ classNames, fields, rowHeight, hidden = 0, onTargetClick }: SchemaFieldsProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  const themeMode = Hooks.useThemeMode();
  const fixed = rowHeight !== undefined;
  return (
    <ul className={mx('text-xs', classNames)} data-testid='schema-fields'>
      {fields.map(({ name, type, optional, target }) => {
        const typeClassNames = fixed ? 'min-w-0 truncate' : 'min-w-0 text-end break-words';
        return (
          <li
            key={name}
            className={mx('flex justify-between gap-4', fixed ? 'items-center' : 'items-baseline py-0.5')}
            style={fixed ? { height: rowHeight } : undefined}
            data-testid='schema-fields.field'
          >
            <span className={fixed ? 'truncate' : 'shrink-0'}>{optional ? `${name}?` : name}</span>
            {shortenType(type) === type ? (
              <span className={typeClassNames}>
                <TypeText
                  type={type}
                  reference={target !== undefined}
                  onTypeClick={target !== undefined && onTargetClick ? () => onTargetClick(target) : undefined}
                />
              </span>
            ) : (
              // A shape is too long for a row, so the row names it and the tooltip writes it out.
              <Tooltip.Trigger
                asChild
                side='bottom'
                content={
                  // A tooltip is the inverse of the app's surface, so the source takes the other mode's colours.
                  <SyntaxHighlighter
                    language='ts'
                    scroll={false}
                    themeMode={themeMode === 'dark' ? 'light' : 'dark'}
                    data-testid='schema-fields.shape'
                  >
                    {formatType(type)}
                  </SyntaxHighlighter>
                }
              >
                <span className={mx('dx-focus-ring cursor-help', typeClassNames)} tabIndex={0}>
                  <TypeText type={shortenType(type)} />
                </span>
              </Tooltip.Trigger>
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
