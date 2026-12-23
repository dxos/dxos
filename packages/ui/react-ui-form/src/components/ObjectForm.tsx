//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Option from 'effect/Option';
import type * as Schema from 'effect/Schema';
import React, { type PropsWithChildren, useCallback, useMemo, useRef } from 'react';

import { type Database, Obj, Ref, Tag, Type } from '@dxos/echo';
import { useObject, useType } from '@dxos/echo-react';
import * as SchemaEx from '@dxos/effect/SchemaEx';
import { invariant } from '@dxos/invariant';
import * as Util from '@dxos/react-ui/Util';
import { FactoryAnnotation } from '@dxos/schema';

import { translationKey } from '#translations';
import { type CreateOptions, type FormFieldMap, type RefFieldDataProps } from '#types';

import { useFormContext, useSubmitOnEnter } from '../hooks/index.ts';
import { omitId } from '../util/index.ts';
import { HueField } from './fields/index.ts';
import { Form } from './Form.tsx';
import { FormField } from './FormField.tsx';
import { type FormRootProps } from './FormRoot.tsx';
import { META_TAGS_KEY, partitionMetaTags, resolveMetaTags, withMetaTags } from './meta-tags.ts';

/** The tags row's create option: `Add tag “{query}”`. */
const CREATE_TAG_LABEL: CreateOptions['createOptionLabel'] = ['add-tag-query.label', { ns: translationKey }];

/** The create form for a tag (the meta-tags row's create target): its `hue` as a hue Select. */
const createFieldMap: FormFieldMap = {
  hue: (props) => (
    <FormField path={props.jsonPath} label={props.label} presentation={props.presentation}>
      <HueField {...props} />
    </FormField>
  ),
};

/** The form's values: the object's properties, and its editable meta tags (an array of Tag refs, per `withMetaTags`). */
type ObjectFormValues = { [META_TAGS_KEY]?: readonly Ref.Ref<Tag.Tag>[] } & Record<string, unknown>;

type ObjectFormModelOptions = {
  object: Obj.Unknown;
  /** The object's snapshot; a fresh value whenever the object changes. */
  snapshot: object;
  db: Database.Database | undefined;
};

/**
 * A form's `onCreate` that adds a ref field's new target to `db`. A type whose structure `Obj.make` alone cannot produce
 * (a required backing ref) declares a `FactoryAnnotation`.
 */
export const useCreateObject = (db: Database.Database | undefined) =>
  useCallback(
    (type: Type.AnyEntity, values: any): Obj.Unknown => {
      invariant(db);
      invariant(Type.isObject(type));
      const factory = Option.getOrUndefined(FactoryAnnotation.get(Type.getSchema(type)));
      const made = factory ? factory(values) : Obj.make(type, values);
      invariant(Obj.isObject(made));
      const added = db.add(made);
      invariant(Obj.isObject(added));
      return added;
    },
    [db],
  );

/**
 * The form model shared by `ObjectForm` and `ObjectProperties`: the object's values with its editable meta tags under
 * {@link META_TAGS_KEY}, a change handler writing changed paths (and tags) back through `Obj.update`, and a create
 * handler that adds a ref field's new target to the object's database.
 */
const useObjectFormModel = ({ object, snapshot, db }: ObjectFormModelOptions) => {
  const storedTags = useAtomValue(Obj.tagsAtom(object));
  // Provider-owned tags are held out of the form and written back untouched (see `partitionMetaTags`).
  const { editable: tags, preserved: preservedTags } = useMemo(() => partitionMetaTags(storedTags), [storedTags]);
  // The picker edits refs; the tags themselves are what meta holds.
  const values = useMemo(() => ({ [META_TAGS_KEY]: tags.map((tag) => Ref.make(tag)), ...snapshot }), [snapshot, tags]);
  const handleCreate = useCreateObject(db);

  const write = useCallback(
    ({ [META_TAGS_KEY]: metaTags, ...values }: ObjectFormValues, changed: Record<SchemaEx.JsonPath, boolean>) => {
      const changedPaths = Object.keys(changed)
        .filter(SchemaEx.isJsonPath)
        .filter((path) => changed[path]);
      const isTagPath = (path: SchemaEx.JsonPath) => SchemaEx.splitJsonPath(path)[0] === META_TAGS_KEY;
      if (changedPaths.some(isTagPath)) {
        Obj.update(object, (object) => {
          // This replaces `tags`, so restore the provider-owned ones held out of the form.
          Obj.getMeta(object).tags = [...preservedTags, ...resolveMetaTags(metaTags ?? [], db, tags)];
        });
      }

      const propertyPaths = changedPaths.filter((path) => !isTagPath(path));
      if (propertyPaths.length > 0) {
        Obj.update(object, (object) => {
          for (const path of propertyPaths) {
            Obj.setValue(object, SchemaEx.splitJsonPath(path), SchemaEx.getValue(values, path));
          }
        });
      }
    },
    [object, preservedTags, db, tags],
  );

  // A live form writes each keystroke, so it must hold back values that do not parse yet.
  const handleChange = useCallback(
    (
      values: ObjectFormValues,
      { isValid, changed }: { isValid: boolean; changed: Record<SchemaEx.JsonPath, boolean> },
    ) => {
      if (isValid) {
        write(values, changed);
      }
    },
    [write],
  );

  // The form validates before it calls `onSave`, and the `isValid` it reports alongside is derived from the
  // error state of the previous render — so the save path writes through `write` rather than re-reading it.
  const handleSave = useCallback(
    (values: ObjectFormValues, { changed }: { changed: Record<SchemaEx.JsonPath, boolean> }) => write(values, changed),
    [write],
  );

  return { values, handleCreate, handleChange, handleSave };
};

export type ObjectFormProps = {
  type: Type.AnyEntity;
  object: Obj.Unknown;
  /**
   * Overrides the rendered fields, e.g. a projection of `type`'s schema; values are still read from and written to
   * `object` by path. Defaults to `type`'s schema.
   */
  schema?: Schema.Codec<any, any>;
  /** Render the meta-tags field. Defaults to `true`. */
  showTags?: boolean;
};

/** An object's properties (and meta tags) as a next Form in its host's grid, writing each change back. */
export const ObjectForm = ({ object, type, schema, showTags = true }: ObjectFormProps) => {
  const db = Obj.getDatabase(object);
  // ECHO reactivity is atom-based: reading the raw object in render does not subscribe, so subscribe explicitly.
  const [snapshot] = useObject(object);
  const { values, handleCreate, handleChange } = useObjectFormModel({ object, snapshot, db });
  const formSchema = useMemo(() => {
    const base = schema ?? Type.getSchema(type);
    return showTags ? withMetaTags(base) : omitId(base);
  }, [schema, type, showTags]);

  return (
    <Form.Root
      schema={formSchema}
      values={values}
      db={db}
      createTypename={Type.getTypename(Tag.Tag)}
      createOptionLabel={CREATE_TAG_LABEL}
      createOptionIcon='ph--tag--regular'
      createInitialValuePath='label'
      createFieldMap={createFieldMap}
      onValuesChanged={handleChange}
      onCreate={handleCreate}
    >
      <Form.Content>
        <Form.Fields />
      </Form.Content>
    </Form.Root>
  );
};

export type ObjectPropertiesProps = PropsWithChildren<
  {
    object: Obj.Unknown;
    /** Render the meta-tags field. Defaults to `true`. */
    showTags?: boolean;
    /**
     * Makes the form a transient editor rather than a live pane: edits are held until Save, which writes them and
     * calls this, while Cancel discards them and calls this. The field that names the object takes the focus, and
     * Enter in a single-line field saves. A host that dismisses on either (a popover) passes its
     * close; a pane that stays open leaves it unset, and every change writes as it is made.
     */
    onClose?: () => void;
    /** Shows the values as static rows, empty ones omitted, and writes nothing. */
    readonly?: boolean;
  } & Pick<RefFieldDataProps, 'getCreateDefaults' | 'resolveCreateEntry'>
>;

type ObjectPropertiesContentProps = PropsWithChildren<{ submitOnEnter: boolean }>;

const ObjectPropertiesContent = ({ children, submitOnEnter }: ObjectPropertiesContentProps) => {
  const {
    form: { canSave, onSave },
  } = useFormContext(ObjectPropertiesContent.displayName);
  const contentRef = useRef<HTMLDivElement>(null);
  useSubmitOnEnter(contentRef, () => canSave && onSave(), { disabled: !submitOnEnter, ownFieldsOnly: true });
  return <Form.Content ref={contentRef}>{children}</Form.Content>;
};

ObjectPropertiesContent.displayName = 'ObjectProperties.Content';

/**
 * An object's properties pane: its type's fields and meta tags in a scrolling form, then `children` (e.g. a plugin's
 * extra rows) in a set of their own. Composable, so a host's `Panel.Body asChild` merges its slot props and ref onto
 * the form's viewport.
 */
export const ObjectProperties = Util.composable<HTMLDivElement, ObjectPropertiesProps>(
  (
    { children, object, showTags = true, onClose, readonly, getCreateDefaults, resolveCreateEntry, ...props },
    forwardedRef,
  ) => {
    const db = Obj.getDatabase(object);
    const [snapshot] = useObject(object);
    const { values, handleCreate, handleChange, handleSave } = useObjectFormModel({ object, snapshot, db });
    const save = useCallback<NonNullable<FormRootProps['onSave']>>(
      (values, meta) => {
        handleSave(values, meta);
        onClose?.();
      },
      [handleSave, onClose],
    );
    // `Obj.getType` misses database-registered (dynamic) schemas, which `useType` resolves by the stored type URI.
    const registered = useType(db, Obj.getTypeURI(object));
    const type = Obj.getType(object) ?? registered;
    const formSchema = useMemo(
      () => (type ? (showTags ? withMetaTags(Type.getSchema(type)) : omitId(Type.getSchema(type))) : undefined),
      [type, showTags],
    );
    const transient = !!onClose && !readonly;
    const labelProperty = Obj.labelProperty(object);
    const fieldOverrides = useMemo(
      () => (transient ? { [labelProperty]: { autoFocus: true } } : undefined),
      [transient, labelProperty],
    );
    if (!formSchema) {
      return null;
    }

    return (
      <Form.Root
        schema={formSchema}
        values={values}
        fieldOverrides={fieldOverrides}
        db={db}
        createTypename={Type.getTypename(Tag.Tag)}
        createOptionLabel={CREATE_TAG_LABEL}
        createOptionIcon='ph--tag--regular'
        createInitialValuePath='label'
        createFieldMap={createFieldMap}
        onCreate={handleCreate}
        getCreateDefaults={getCreateDefaults}
        resolveCreateEntry={resolveCreateEntry}
        readonly={readonly}
        {...(readonly ? {} : onClose ? { onSave: save, onCancel: onClose } : { onValuesChanged: handleChange })}
      >
        {/* The actions sit in the pane's footer, so Save stays put while a form longer than the pane scrolls. */}
        <Form.Viewport {...props} scroll footer={onClose && <Form.Actions />} ref={forwardedRef}>
          <ObjectPropertiesContent submitOnEnter={transient}>
            <Form.Fields />
            {children && <Form.FieldSet>{children}</Form.FieldSet>}
          </ObjectPropertiesContent>
        </Form.Viewport>
      </Form.Root>
    );
  },
);
