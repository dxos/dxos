//
// Copyright 2026 DXOS.org
//

import { Annotation, Entity, Ref, Type } from '@dxos/echo';
import { TypeEnum, TypeFormat } from '@dxos/echo/Format';
import { formatForDisplay } from '@dxos/schema';
import { getHashHue } from '@dxos/ui-theme';
import { type Hue } from '@dxos/ui-types';
import { capitalize } from '@dxos/util';

import {
  type RelationEnd,
  type SchemaField,
  SOURCE_PATH,
  TARGET_PATH,
  findType,
  getTypeFields,
  getTypeRefs,
  getTypeStyle,
  readRefTargets,
  readSecrets,
} from '../SchemaDiagram/index.ts';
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

/** A place in the object that holds refs: a field, or a field of a struct, alone or in a list or map. */
export type CardRef = {
  /** The names of the properties that lead to it, joined by dots. */
  path: string;
  label: string;
  /** Absent when the ref may point at any object. */
  target?: CardType;
  many: boolean;
  /** How many refs there are; 0 when it is unset or empty. */
  count: number;
  /** The key of each ref, in order, when a map holds them. */
  keys?: string[];
  /** The label of the object a to-one ref points at, when the caller knows it. */
  targetLabel?: string;
  /** Which end of a relation it is, rather than a field. */
  end?: RelationEnd;
};

export type CardModel = {
  type: CardType;
  /** What tells the object from others of its type. */
  label: string;
  fields: CardField[];
  /** How many fields that have a value are left out. */
  hidden: number;
  /** Those of the type's own fields, set or not, and those inside structs that are set. */
  refs: CardRef[];
};

export type CardModelOptions = {
  /** Types that refs may point at, which give a ref the icon and hue of its target. */
  types?: readonly Type.AnyEntity[];
  /** Labels of the objects that to-one refs point at, by path. */
  refLabels?: Readonly<Record<string, string | undefined>>;
};

/** Fields a card lists, at most. */
export const MAX_CARD_FIELDS = 6;

/** What a card shows of an object of that type. Reads its refs but never resolves them. */
export const createCardModel = (
  type: Type.AnyEntity,
  object: Entity.Unknown | Entity.Snapshot,
  { types = [], refLabels = {} }: CardModelOptions = {},
): CardModel => {
  const known = [type, ...types];
  const schemaFields = getTypeFields(type, types);
  const secrets = readSecrets(type, object);
  const label = titleOf(type, schemaFields, object, refLabels, secrets);
  const fields = schemaFields.flatMap((field): CardField[] => {
    const value = formatField(field, Reflect.get(object, field.name), secrets);
    return value && value !== label ? [{ property: field.name, label: labelOf(field), value }] : [];
  });
  const refs = getTypeRefs(type, types).flatMap((ref): CardRef[] => {
    const { path, properties, targets, many, keyed, end } = ref;
    const found = readRefTargets(ref, object);
    // Structs such as an actor hold refs that are rarely set, whose rows would crowd out the rest.
    if (found.length === 0 && properties.length > 1) {
      return [];
    }
    const targetLabel = !many && found.length > 0 ? refLabels[path] : undefined;
    return [
      {
        path,
        label: end ? readableName(end) : properties.map(labelOf).join(' › '),
        ...(targets.length === 1 && { target: describeType(known, targets[0]) }),
        many,
        count: found.length,
        ...(keyed && { keys: found.map(({ key }) => key ?? '') }),
        ...(targetLabel && { targetLabel }),
        ...(end && { end }),
      },
    ];
  });

  return {
    type: describeType(known, Type.getTypename(type)),
    label,
    fields: fields.slice(0, MAX_CARD_FIELDS),
    hidden: Math.max(0, fields.length - MAX_CARD_FIELDS),
    refs,
  };
};

/** The card of an object whose type is not registered: all that is known is what the type is called. */
export const createUntypedCardModel = (typename: string, id: string): CardModel => ({
  type: describeType([], typename),
  label: shortId(id),
  fields: [],
  hidden: 0,
  refs: [],
});

/** Few relations have an icon of their own. */
const RELATION_ICON = 'ph--arrows-left-right--regular';

export const describeType = (types: readonly Type.AnyEntity[], typename: string): CardType => {
  const type = findType(types, typename);
  return {
    typename,
    name: shortTypename(typename),
    ...(type && Type.isRelation(type) && { icon: RELATION_ICON }),
    ...(type ? getTypeStyle(type) : { hue: getHashHue(typename) }),
  };
};

/** `placedAt` as `Placed At`. */
export const readableName = (name: string): string =>
  name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map(capitalize)
    .join(' ');

export const labelOf = ({ name, title }: Pick<SchemaField, 'name' | 'title'>): string => title ?? readableName(name);

/** Fields that name an object whose type does not say which of its fields is the label. */
const TITLE_FIELDS = ['name', 'title', 'label', 'fullName', 'displayName', 'subject', 'key'];

/** A longer text is prose rather than a name. */
const MAX_TITLE_LENGTH = 60;

/** The title a card gives the object. */
export const getEntityTitle = (
  type: Type.AnyEntity,
  object: Entity.Unknown | Entity.Snapshot,
  types: readonly Type.AnyEntity[] = [],
): string => titleOf(type, getTypeFields(type, types), object, {}, readSecrets(type, object));

const titleOf = (
  type: Type.AnyEntity,
  fields: readonly SchemaField[],
  object: Entity.Unknown | Entity.Snapshot,
  refLabels: Readonly<Record<string, string | undefined>>,
  secrets: ReadonlySet<string>,
): string => {
  // What a relation joins tells it from others better than its fields do.
  const ends = Type.isRelation(type) ? [refLabels[SOURCE_PATH], refLabels[TARGET_PATH]] : [];
  const textOf = (name: string): string | undefined => {
    const value: unknown = Reflect.get(object, name);
    return (typeof value === 'string' && !secrets.has(value) && value.trim()) || undefined;
  };
  // A type may name a password field as its label.
  const annotated = Annotation.getLabelWithSchema(Type.getSchema(type), object);
  const texts = fields.filter(({ kind, many }) => kind === 'string' && !many).map(({ name }) => textOf(name));
  return (
    (annotated !== undefined && secrets.has(annotated) ? undefined : annotated) ??
    TITLE_FIELDS.map(textOf).find((text) => text !== undefined) ??
    (ends.length > 0 && ends.every(Boolean) ? ends.join(' → ') : undefined) ??
    texts.find((text) => text !== undefined && text.length <= MAX_TITLE_LENGTH && !isTimestamp(text)) ??
    keyOf(object, secrets) ??
    // A source may give a row the value of a password column as its id.
    (secrets.has(object.id) ? shortTypename(Type.getTypename(type)) : shortId(object.id))
  );
};

/** The key the object has in its source; that of a row a mount maps is `<table>/<key>`, with each part URI-encoded. */
const keyOf = (object: Entity.Unknown | Entity.Snapshot, secrets: ReadonlySet<string>): string | undefined => {
  const encoded = Entity.getMeta(object).keys[0]?.id.split('/').at(-1);
  const key = encoded && decodeKey(encoded);
  // A source may key its rows by a column that the type maps as a password.
  return key && [...secrets].some((secret) => key.includes(secret)) ? undefined : key;
};

const decodeKey = (key: string): string => {
  try {
    return decodeURIComponent(key);
  } catch {
    return key;
  }
};

/** An id starts with the time it was made, so its end is what differs between objects made together. */
const shortId = (id: string): string => id.slice(-8);

const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}([.,]\d+)?)?(Z|[+-]\d{2}(:?\d{2})?)?$/;

/** Whether a text is a full ISO 8601 date and time. */
const isTimestamp = (text: string): boolean => ISO_TIMESTAMP.test(text) && !Number.isNaN(Date.parse(text));

/** Formats whose stored value does not read as text. */
const DISPLAY_FORMATS: Readonly<Record<string, { type: TypeEnum; format: TypeFormat }>> = {
  [TypeFormat.Currency]: { type: TypeEnum.Number, format: TypeFormat.Currency },
  [TypeFormat.Percent]: { type: TypeEnum.Number, format: TypeFormat.Percent },
  [TypeFormat.DateTime]: { type: TypeEnum.String, format: TypeFormat.DateTime },
  [TypeFormat.Timestamp]: { type: TypeEnum.Number, format: TypeFormat.DateTime },
  [TypeFormat.GeoPoint]: { type: TypeEnum.Object, format: TypeFormat.GeoPoint },
};

const MASK = '••••••';

/** A field's value as text, empty when it has none; `secrets` are the texts to mask wherever they are. */
const formatField = ({ kind, many }: SchemaField, value: unknown, secrets: ReadonlySet<string>): string => {
  const text = summarize(value, secrets);
  // A schema often keeps a time as a plain string.
  const display = DISPLAY_FORMATS[kind === 'string' && isTimestamp(text) ? TypeFormat.DateTime : kind];
  if (!text) {
    return text;
  }
  if (kind === TypeFormat.Password) {
    return MASK;
  }
  if (many) {
    return text;
  }
  return display ? formatForDisplay({ ...display, value }) : text;
};

/** Parts of a list or struct a summary names, at most. */
const MAX_PARTS = 3;

/** Two lines of a card hold less, and a document's text may be of any length. */
const MAX_LENGTH = 200;

const summarize = (value: unknown, secrets: ReadonlySet<string>): string => {
  if (typeof value === 'string') {
    return secrets.has(value) ? MASK : value.trim().slice(0, MAX_LENGTH);
  }
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
    return String(value);
  }
  if (value === null || typeof value !== 'object' || Ref.isRef(value)) {
    return '';
  }
  if (Array.isArray(value)) {
    return joinParts(
      value.map((part) => summarize(part, secrets)),
      ', ',
    );
  }
  return joinParts(
    Object.entries(value).map(([key, part]) => (key === 'id' ? '' : summarize(part, secrets))),
    ' ',
  );
};

const joinParts = (parts: string[], separator: string): string => {
  const present = parts.filter((part) => part.length > 0);
  const hidden = present.length - MAX_PARTS;
  return [...present.slice(0, MAX_PARTS), ...(hidden > 0 ? [`+${hidden}`] : [])].join(separator);
};
