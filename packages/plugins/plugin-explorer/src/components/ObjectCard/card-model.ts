//
// Copyright 2026 DXOS.org
//

import { Annotation, Ref, Type } from '@dxos/echo';
import { TypeEnum, TypeFormat } from '@dxos/echo/Format';
import { formatForDisplay } from '@dxos/schema';
import { getHashHue } from '@dxos/ui-theme';
import { type Hue } from '@dxos/ui-types';

import { type SchemaField, findType, getTypeFields, getTypeStyle } from '../SchemaDiagram/index.ts';
import { shortTypename } from '../Visualization/index.ts';

/** How a card names a type. */
export type CardType = {
  typename: string;
  /** The last part of the typename. */
  name: string;
  icon?: string;
  hue: Hue;
};

/** A field that holds no ref, with its value as text. */
export type CardField = {
  property: string;
  label: string;
  value: string;
};

export type CardRef = {
  property: string;
  label: string;
  /** Absent when the ref may point at any object. */
  target?: CardType;
  many: boolean;
  /** How many objects the field refers to; 0 when it is unset. */
  count: number;
  /** The label of the object a to-one ref points at, when the caller knows it. */
  targetLabel?: string;
};

export type CardModel = {
  type: CardType;
  /** Absent when no field names the object. */
  label?: string;
  fields: CardField[];
  /** How many fields that have a value are left out. */
  hidden: number;
  refs: CardRef[];
};

export type CardModelOptions = {
  /** Types that refs may point at, which give a ref the icon and hue of its target. */
  types?: readonly Type.AnyEntity[];
  /** Labels of the objects that to-one refs point at, by property. */
  refLabels?: Readonly<Record<string, string | undefined>>;
};

/** Fields a card lists, at most. */
export const MAX_CARD_FIELDS = 6;

/** Fields that name an object whose type does not say which of its fields is the label. */
const LABEL_FIELDS = ['name', 'title', 'label'];

/** What a card shows of an object: `values` read through the schema of `type`. Reads refs but never resolves them. */
export const createCardModel = (
  type: Type.AnyEntity,
  values: object,
  { types = [], refLabels = {} }: CardModelOptions = {},
): CardModel => {
  const known = [type, ...types];
  const label = labelOf(type, values);
  const fields: CardField[] = [];
  const refs: CardRef[] = [];
  for (const field of getTypeFields(type, types)) {
    const value: unknown = Reflect.get(values, field.name);
    const named = { property: field.name, label: field.title ?? field.name };
    if (field.kind === 'ref') {
      const count = (Array.isArray(value) ? value : [value]).filter(Ref.isRef).length;
      const targetLabel = !field.many && count > 0 ? refLabels[field.name] : undefined;
      refs.push({
        ...named,
        ...(field.target && { target: describeType(known, field.target) }),
        many: field.many,
        count,
        ...(targetLabel && { targetLabel }),
      });
    } else {
      const text = formatField(field, value);
      if (text && text !== label) {
        fields.push({ ...named, value: text });
      }
    }
  }

  return {
    type: describeType(known, Type.getTypename(type)),
    ...(label && { label }),
    fields: fields.slice(0, MAX_CARD_FIELDS),
    hidden: Math.max(0, fields.length - MAX_CARD_FIELDS),
    refs,
  };
};

/** The card of an object whose type is not registered: all that is known is what the type is called. */
export const createUntypedCardModel = (typename: string): CardModel => ({
  type: describeType([], typename),
  fields: [],
  hidden: 0,
  refs: [],
});

const describeType = (types: readonly Type.AnyEntity[], typename: string): CardType => {
  const type = findType(types, typename);
  return {
    typename,
    name: shortTypename(typename),
    ...(type ? getTypeStyle(type) : { hue: getHashHue(typename) }),
  };
};

const labelOf = (type: Type.AnyEntity, values: object): string | undefined =>
  Annotation.getLabelWithSchema(Type.getSchema(type), values) ??
  LABEL_FIELDS.map((name): unknown => Reflect.get(values, name)).find(
    (value): value is string => typeof value === 'string' && value.trim().length > 0,
  );

/** Formats whose stored value does not read as text. */
const DISPLAY_FORMATS: Readonly<Record<string, { type: TypeEnum; format: TypeFormat }>> = {
  [TypeFormat.Currency]: { type: TypeEnum.Number, format: TypeFormat.Currency },
  [TypeFormat.Percent]: { type: TypeEnum.Number, format: TypeFormat.Percent },
  [TypeFormat.DateTime]: { type: TypeEnum.String, format: TypeFormat.DateTime },
  [TypeFormat.Timestamp]: { type: TypeEnum.Number, format: TypeFormat.DateTime },
  [TypeFormat.GeoPoint]: { type: TypeEnum.Object, format: TypeFormat.GeoPoint },
};

const MASK = '••••••';

/** A field's value as text, empty when it has none. */
const formatField = ({ kind, many }: SchemaField, value: unknown): string => {
  const text = summarize(value);
  const display = DISPLAY_FORMATS[kind];
  if (!text || many) {
    return text;
  }
  if (kind === TypeFormat.Password) {
    return MASK;
  }
  return display ? formatForDisplay({ ...display, value }) : text;
};

/** Parts of a list or struct a summary names, at most. */
const MAX_PARTS = 3;

/** Two lines of a card hold less, and a document's text may be of any length. */
const MAX_LENGTH = 200;

const summarize = (value: unknown): string => {
  if (typeof value === 'string') {
    return value.trim().slice(0, MAX_LENGTH);
  }
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
    return String(value);
  }
  if (value === null || typeof value !== 'object' || Ref.isRef(value)) {
    return '';
  }
  if (Array.isArray(value)) {
    return joinParts(value.map(summarize), ', ');
  }
  return joinParts(
    Object.entries(value).map(([key, part]) => (key === 'id' ? '' : summarize(part))),
    ' ',
  );
};

const joinParts = (parts: string[], separator: string): string => {
  const present = parts.filter((part) => part.length > 0);
  const hidden = present.length - MAX_PARTS;
  return [...present.slice(0, MAX_PARTS), ...(hidden > 0 ? [`+${hidden}`] : [])].join(separator);
};
