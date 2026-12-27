//
// Copyright 2024 DXOS.org
//

import type * as Schema from 'effect/Schema';
import { type FC, type FocusEvent, type ReactElement } from 'react';

import { type Database, type Entity, type Format, type Obj, type Type } from '@dxos/echo';
import * as SchemaAST from '@dxos/effect/SchemaAST';
import { type URI } from '@dxos/keys';
import { type ProjectionModel } from '@dxos/schema';
import { type Palette } from '@dxos/ui-types';

//
// Field component contracts.
//

/**
 * Validation status of a field.
 */
export type FormFieldStatus = {
  status?: 'error';
  error?: string;
  /** The field shows no value until it is edited (see `FormFieldOverride.indeterminate`). */
  indeterminate?: boolean;
};

/**
 * Per-instance overrides for one field (keyed by json-path in `Form.Root`'s `fieldOverrides`), for what the schema
 * cannot say about this use of the form: e.g. a value several edited objects disagree on.
 */
export type FormFieldOverride = {
  /**
   * Show no value until the user edits it (several edited objects disagree on it); the placeholder says so and a
   * required field is not flagged. The form's values should still hold a valid value here so the form validates.
   */
  indeterminate?: boolean;
  label?: string;
  /** Draw no label: the control names itself, or the section heading above it already does. */
  hideLabel?: boolean;
  /** Overrides the form's `layout` for this field alone. */
  presentation?: FormPresentation;
  description?: string;
  /**
   * An input's or a reference picker's placeholder; for an array of values or owned objects, the text shown in place
   * of its rows while it has none.
   */
  placeholder?: string;
  /** The field's glyph, shown where its value has none of its own (an unset tag, an option without an icon). */
  icon?: string;
  readonly?: boolean;
  /** This use of the form always holds a value, though the schema allows none: a select offers no "None". */
  required?: boolean;
  hidden?: boolean;
  /** A text control takes the focus as the form is drawn, ahead of the Cancel a dialog or a popover would focus. */
  autoFocus?: boolean;
  /**
   * Numeric bounds and step for this use of the field, narrower than the schema's: e.g. a range the editor
   * offers that stored data need not satisfy (a check on the schema would reject such a record outright).
   */
  min?: number;
  max?: number;
  step?: number;
  /** A nested object's group: whether it is open, for a host that keeps the state (unset, it starts open). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** A button at the end of a text control that sets its value. */
  action?: FormFieldAction;
  /**
   * An array's value for the row its add button creates, from the rows it has. A host that stores a new row differently
   * from the schema's empty value (a minted key, default text) gives the stored value here, so the form holds no edit
   * the source never matches.
   */
  newItem?: (values: readonly unknown[]) => unknown;
  /** An array's rows top their handle, cells and remove button on the row's first line, for cells that wrap. */
  rowAlign?: 'start';
  /** An array keeps its handle and remove columns while read-only, so a form that toggles read-only moves nothing. */
  keepColumns?: boolean;
  /** The label sits beside the control, in the shared label column, rather than above it. */
  inlineLabel?: boolean;
  /** The value's text colour: `muted` for text that annotates the row rather than states it. */
  tone?: 'muted';
  /**
   * Edits the string through the binding the form's `extensions` give the field's editor (`createDataExtensions`), so
   * its edits reach the object directly rather than `onValuesChanged`.
   */
  collaborative?: boolean;
};

export type FormFieldAction = {
  label: string;
  icon: string;
  /** The field's new value from its current one; `undefined` keeps the current value. */
  run: (value: string | undefined) => Promise<string | undefined>;
};

/**
 * FormPresentation mode.
 * - full: Show label, control, and status.
 * - compact: Show label and control.
 * - inline: Control only.
 * - static: Plain DOM; omit all undefined values.
 * - tag: Control only, as a `Tag` sized to its value, for a wrapping row of fields.
 * - title: A text control only, edited in place as the page's heading, with no well until it is focused.
 * - plain: A text control only, edited in place as body text, with no well until it is focused.
 * - section: An array as a section of its own, its label the heading and its add button on the heading's row; other
 *   fields show as `compact`.
 */
export type FormPresentation = 'full' | 'compact' | 'inline' | 'static' | 'tag' | 'title' | 'plain' | 'section';

/** When a typed value commits: as each value parses, or only on blur and Enter. */
export type CommitOn = 'change' | 'blur';

/**
 * Dynamic props passed to input components.
 */
export type FormFieldStateProps<T = any> = {
  getStatus: () => FormFieldStatus;
  getValue: () => T | undefined;
  /** Marks the field touched, so its error may show; the event is not read. */
  onBlur: (event?: FocusEvent<HTMLElement>) => void;
  onValueChange: (type: SchemaAST.AST, value: T) => void;
  /** Drops the field's uncommitted edit (Escape), so it shows the committed value again. */
  onRevert: () => void;
};

/**
 * Props passed to input components.
 */
export type FormFieldRendererProps<T = any> = {
  /** Database the form is editing against; populated for fields whose value is an ECHO object/Ref. */
  db?: Database.Database;
  type: SchemaAST.AST;
  format?: Format.TypeFormat;
  readonly?: boolean;
  label: string;
  /**
   * Human-readable description (from the schema's description annotation). Rendered as visible text
   * only when the resolved presentation opts in; otherwise it falls back to the input placeholder.
   */
  description?: string;
  /**
   * Dotted JSON path of this field within the form values (e.g. `runtime.client.storage.persistent`).
   */
  jsonPath?: string;
  /** Key path of this field within the form values. */
  path?: readonly (string | number)[];
  /** Edited through the binding in the form's extensions rather than handing back values (see `FormFieldOverride`). */
  collaborative?: boolean;
  placeholder?: string;
  /** The field's glyph (see `FormFieldOverride.icon`). */
  icon?: string;
  autoFocus?: boolean;
  /** Presentation mode for the field (full/compact/inline/static); see {@link FormPresentation}. */
  presentation?: FormPresentation;
  action?: FormFieldAction;
  /** Whether the field is required AND still unfilled; surfaces a trailing asterisk on the label. */
  required?: boolean;
  /** The field shows no value until it is edited (see `FormFieldOverride.indeterminate`). */
  indeterminate?: boolean;
  /** Numeric bounds and step from the caller's override, applied on top of the schema's. */
  min?: number;
  max?: number;
  step?: number;
} & FormFieldStateProps<T>;

/** Where a row puts its label: above the control, or beside it on one line, after a toggle. */
export type FormFieldLabelPlacement = 'above' | 'beside';

/**
 * A field renderer. The built-in ones are controls the dispatcher places in a `Form.Field` row;
 * `standalone` declares that a control holds several labelled inputs (a coordinate pair), so the
 * row's label is text rather than a `<label>`; `labelPlacement` that the row lays its label beside
 * the control (a toggle). A renderer from `fieldMap` renders its own row.
 */
export type FormFieldRenderer = FC<FormFieldRendererProps> & {
  standalone?: boolean;
  labelPlacement?: FormFieldLabelPlacement;
};

export type FormFieldMap = Record<string, FormFieldRenderer>;

export type FormFieldProvider = (props: {
  prop: string;
  schema: Schema.Codec<any, any>;
  fieldProps: FormFieldRendererProps;
}) => ReactElement | null | undefined;

//
// Ref / create contracts.
//

/**
 * Per-typename override for the ref-field inline create form and its submission handler.
 * The type parameter S links the form schema's decoded type to the createObject values argument,
 * ensuring the schema and the handler agree on the shape of the form data.
 */
export type CreateEntryOverride<S extends Schema.Codec<any, any> = Schema.Codec<any, any>> = {
  /** Replaces the raw ECHO type schema for the inline create form. */
  inputSchema?: S;
  /**
   * Runs instead of the default onCreate(schema, values) path; values are typed from inputSchema.
   * Resolves to `undefined` where the create only starts the work and no object exists yet — the
   * ref slot is then left unset rather than pointed at nothing.
   */
  createObject?: (values: Schema.Schema.Type<S>, db: Database.Database) => Promise<Obj.Unknown | undefined>;
};

/**
 * Configuration for the inline "create a new referenced object" affordance, shared by every
 * surface that can spawn a ref target (the picker, `RefField`, and the `Form*` props that forward
 * to them). `onCreate` is intentionally NOT part of this group: its signature differs per consumer
 * (the picker takes `(values)`, `RefField` takes `(schema, values)`).
 */
export type CreateOptions = {
  createOptionLabel?: [string, { ns: string | readonly string[] }];
  createOptionIcon?: string;
  createInitialValuePath?: string;
  createFieldMap?: FormFieldMap;
};

export type RefOption = {
  id: string;
  label: string;
  /** Muted text after the label on its line in the picker list, truncated before the label is. */
  description?: string;
  /** Muted text between the label and the description, such as a title beside an id. */
  detail?: string;
  /** Optional leading icon in the picker list (e.g. the object's type icon). */
  icon?: string;
  /** The icon's hue name (e.g. a type's `IconAnnotation` hue); a name that is no hue is ignored. */
  iconHue?: string;
  hue?: Palette;
};

/**
 * Data plumbing for resolving and creating ref targets: how to look up the ref type, query
 * candidate objects, map them to options, and persist a newly-created one.
 */
export type RefFieldDataProps = {
  // TODO(burdon): Replace hooks with callbacks?
  useType?: (db?: Database.Database, typeUri?: URI.URI) => Type.AnyEntity;
  /** `targets` names the member types of a union ref (whose `typename` is any object). */
  useResults?: (db?: Database.Database, typename?: string, targets?: readonly string[]) => Entity.Any[];
  getOptions?: (
    objects: Entity.Any[],
    options?: { parentLabel?: boolean; getTypePlaceholder?: (typename: string) => string },
  ) => RefOption[];
  /**
   * Persist a newly-created object. Called after the user fills out the inline create form and
   * clicks Save. Should add the object to the database and return it (sync or async). The returned
   * object is then wired into this slot's form value as a Ref.
   */
  onCreate?: (schema: Type.AnyEntity, values: any) => Obj.Unknown | Promise<Obj.Unknown> | undefined | void;
  /**
   * Supply default values for a newly-created owned object when the user clicks "add" on an owned-ref
   * array field (see `FormCreateAnnotation`). Keyed by the field's json path so a container can pre-populate
   * the new object (e.g. a back-reference to the parent). The returned values are passed to
   * `onCreate(schema, values)` before the object is persisted.
   */
  getCreateDefaults?: (props: { jsonPath: string; schema: Type.AnyEntity }) => Record<string, unknown> | undefined;
  /**
   * Optional resolver that maps a ref's typename to a {@link CreateEntryOverride}, replacing the
   * raw ECHO type schema and/or the default `onCreate` path with plugin-registered create logic
   * (e.g. `SpaceCapabilities.CreateObjectEntry`). When absent or returning `undefined` for a given
   * typename the existing fallback behaviour is preserved.
   */
  resolveCreateEntry?: (typename: string) => CreateEntryOverride | undefined;
};

/**
 * Form-wide field options carried by the form context and threaded down to every field. The
 * canonical source for the config that `FormContextValue`, `FormFieldProps`, and `FormFieldSetProps`
 * all share — so none of them has to reach "up" into another's props to express it.
 */
export type FormFieldOptions = {
  db?: Database.Database;
  readonly?: boolean;
  /**
   * When `readonly`, omit fields whose value is empty (an empty read-only row is just noise).
   * Defaults to `true`; set `false` to keep every schema field visible as a static row.
   */
  hideEmpty?: boolean;
  layout?: FormPresentation;
  projection?: ProjectionModel;
  fieldMap?: FormFieldMap;
  fieldProvider?: FormFieldProvider;
  /**
   * Typename of the ref type that the create props apply to.
   * When set, the create affordance is only offered to ref fields whose typename matches.
   */
  createTypename?: string;
};

/**
 * The subset of {@link RefFieldDataProps} that is forwarded down the field recursion. `useResults`
 * is consumed only by `RefField` itself (it defaults internally), so it is not threaded.
 */
export type RefThreadedProps = Pick<
  RefFieldDataProps,
  'useType' | 'getOptions' | 'onCreate' | 'getCreateDefaults' | 'resolveCreateEntry'
>;

/**
 * Form-wide configuration threaded unchanged down the entire field recursion. This is the single
 * canonical source for the bag that `FormContextValue`, `FormFieldProps`, and `FormFieldSetProps`
 * all carry — so none of them re-Picks fragments of the others.
 */
export type FieldContext = FormFieldOptions & CreateOptions & RefThreadedProps;
