//
// Copyright 2026 DXOS.org
//

import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';
import * as String from 'effect/String';
import React, { Fragment, type PropsWithChildren, type ReactNode, useMemo } from 'react';

import { Annotation, Format } from '@dxos/echo';
import { type AnyProperties, PropertyMetaAnnotationId } from '@dxos/echo/internal';
import * as SchemaAST from '@dxos/effect/SchemaAST';
import * as SchemaEx from '@dxos/effect/SchemaEx';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import * as Typography from '@dxos/react-ui/Typography';

import { translationKey } from '#translations';
import { type CreateOptions, type FormFieldRenderer, type FormFieldRendererProps, type FormPresentation } from '#types';

import { useFormContext, useFormFieldState, useFormValues } from '../hooks/index.ts';
import { getRefProps, getSchemaAtPath } from '../util/index.ts';
import { FormFieldErrorBoundary } from './field-binding.tsx';
import {
  ArrayField,
  AsyncSelectField,
  AutofillField,
  BooleanField,
  ComboboxField,
  DateField,
  DirectoryField,
  GeoPointField,
  HueField,
  InlineRefField,
  LookupArrayField,
  MarkdownField,
  NumberField,
  PasswordField,
  RefArrayField,
  RefField,
  SelectField,
  type SelectFieldOption,
  TextAreaField,
  TextField,
  VectorField,
  getArrayPresentation,
} from './fields/index.ts';
import { FormDispatchProvider } from './FormDispatchContext.ts';
import { type FormFieldBinding } from './FormFieldContext.ts';
import { FormFieldRow } from './FormFieldRow.tsx';
import { FormFieldSet } from './FormFieldSet.tsx';
import { LayoutHeader } from './layout/LayoutHeader.tsx';
import { type LayoutNode, LayoutParseError, gridTracks, parseLayout } from './layout/parser.ts';
import { resolveLayoutField } from './layout/resolve-layout-field.ts';
import { type FormFieldsProps, toPathSegments, useFormFieldsProperties } from './property-walk.ts';
import {
  type FieldRendererResolution,
  type FormFieldDispatchProps,
  type ScalarKind,
  resolveFieldRenderer,
} from './resolve-field.ts';

/**
 * The control for each scalar kind `resolveFieldRenderer` answers. A function, not a module-level table, so nothing
 * imported is read while the modules of this recursion evaluate.
 */
const scalarField = (kind: ScalarKind): FormFieldRenderer => {
  switch (kind) {
    case 'text':
      return TextField;
    case 'number':
      return NumberField;
    case 'boolean':
      return BooleanField;
    case 'date':
      return DateField;
    case 'geo-point':
      return GeoPointField;
    case 'password':
      return PasswordField;
    case 'text-area':
      return TextAreaField;
    case 'markdown':
      return MarkdownField;
  }
};

export type { FormFieldDispatchProps, FormFieldsProps };

/** One schema property, rendered by the Next renderer for whatever `resolveFieldRenderer` picks. */
export const FormFieldDispatch = (props: FormFieldDispatchProps) => {
  const {
    type,
    name,
    label: labelProp,
    path,
    required: requiredProp,
    projection,
    fieldMap,
    fieldProvider,
    readonly: readonlyProp,
    hideEmpty = true,
    layout,
    createTypename,
    createOptionLabel,
    createOptionIcon,
    createInitialValuePath,
    createFieldMap,
    db,
    useType,
    getOptions,
    onCreate,
    resolveCreateEntry,
    refInline,
    defaultOpen,
  } = props;
  const { t } = Hooks.useTranslation(translationKey);
  const { variant, form } = useFormContext(FormFieldDispatch.displayName);
  // The caller's per-field override wins over what the schema says.
  const override = form.getOverride(path ?? []);
  const title = SchemaEx.getAnnotation<string>(SchemaAST.TitleAnnotationId)(type);
  const description = override?.description ?? SchemaEx.getAnnotation<string>(SchemaAST.DescriptionAnnotationId)(type);
  const examples = SchemaEx.getAnnotation<string[]>(SchemaAST.ExamplesAnnotationId)(type);
  // The field's name even when its label is hidden, for a control that still needs one (a list's accessible name).
  const accessibleLabel = useMemo(
    () => override?.label ?? labelProp ?? title ?? (name == null ? '' : String.capitalize(name)),
    [override?.label, labelProp, title, name],
  );
  const label = override?.hideLabel ? '' : accessibleLabel;
  const readonly = override?.readonly ?? readonlyProp;
  // The override's presentation applies to this field alone; nested fields keep the form's layout.
  const presentation = override?.presentation ?? layout;
  const required = override?.required ?? requiredProp;
  // A settings row shows its description beside the control, so the description never doubles as the placeholder.
  const placeholder = useMemo(
    () =>
      examples?.length
        ? `${t('example.placeholder')}: ${examples[0]}`
        : variant === 'settings'
          ? undefined
          : (description ?? label),
    [examples, description, label, variant, t],
  );

  const fieldState = useFormFieldState(FormFieldDispatch.displayName, path);
  const jsonPath = SchemaEx.createJsonPath(path ?? []);
  const indeterminate = fieldState.getStatus().indeterminate;
  // A field with no value shows the default its schema declares (`default`), which is what a reader of the value
  // uses in its place; the form holds none until the field is edited. A value the selection disagrees on is not unset.
  const fallback = SchemaEx.getAnnotation<unknown>(SchemaAST.DefaultAnnotationId)(type);
  const getValue = useMemo(
    () => (fallback === undefined || indeterminate ? fieldState.getValue : () => fieldState.getValue() ?? fallback),
    [fieldState, fallback, indeterminate],
  );
  const fieldProps: FormFieldRendererProps = {
    type,
    format: Format.FormatAnnotation.getFromAst(type).pipe((annotation) => Option.getOrUndefined(annotation)),
    readonly,
    label,
    description,
    jsonPath,
    path,
    collaborative: override?.collaborative ?? false,
    // An indeterminate value reads as none, so its placeholder says why rather than naming the field.
    placeholder: indeterminate
      ? (override?.placeholder ?? t('indeterminate.placeholder'))
      : (override?.placeholder ?? placeholder),
    icon: override?.icon,
    autoFocus: override?.autoFocus,
    presentation,
    action: override?.action,
    required,
    indeterminate,
    min: override?.min,
    max: override?.max,
    step: override?.step,
    db,
    ...fieldState,
    getValue,
  };

  if (override?.hidden || ((readonly || presentation === 'static') && hideEmpty && fieldState.getValue() == null)) {
    return null;
  }

  const resolution = resolveFieldRenderer({
    type,
    name,
    jsonPath,
    value: fieldState.getValue(),
    fieldMap,
    fieldProvider,
    fieldProps,
    refInline,
  });
  if (!resolution) {
    return null;
  }

  if (resolution.kind === 'custom') {
    const CustomField = resolution.component;
    return <CustomField {...fieldProps} />;
  }
  if (resolution.kind === 'provided') {
    return resolution.element;
  }
  // A vector names its group and labels each axis itself, so it takes no field row.
  if (resolution.kind === 'vector') {
    return <VectorField {...fieldProps} />;
  }
  // An array of refs the form does not own (`FormCreateAnnotation` targets render inline per element) is a
  // RefArrayField: chips (`tag`) in a field row, or (`title`) rows under a header of their own.
  const refProps = resolution.kind === 'array' ? getRefProps(type) : undefined;
  const refArray =
    refProps?.isArray && Option.isNone(Annotation.FormCreateAnnotation.getFromAst(type)) ? refProps : undefined;
  if (resolution.kind === 'array' && !refArray) {
    return (
      <ArrayField
        fieldProps={fieldState}
        label={accessibleLabel}
        hideLabel={override?.hideLabel}
        section={presentation === 'section'}
        placeholder={override?.placeholder}
        newItem={override?.newItem}
        rowAlign={override?.rowAlign}
        keepColumns={override?.keepColumns}
        {...props}
        readonly={readonly || presentation === 'static'}
      />
    );
  }
  const refArrayField = refArray && (
    <RefArrayField
      {...fieldProps}
      {...createOptionsFor(refArray.typename)}
      elementType={refArray.ast}
      db={db}
      useType={useType}
      getOptions={getOptions}
      onCreate={onCreate}
      resolveCreateEntry={resolveCreateEntry}
    />
  );
  if (refArray && getArrayPresentation(type, refArray.typename).display === 'title') {
    return refArrayField;
  }
  if (resolution.kind === 'object') {
    return (
      <FormFieldSet
        label={label}
        collapsible
        nested
        open={override?.open}
        onOpenChange={override?.onOpenChange}
        data-testid={`group.${jsonPath}`}
      >
        <FormFields
          schema={resolution.schema}
          path={path}
          readonly={readonly}
          layout={layout}
          projection={projection}
          fieldMap={fieldMap}
          fieldProvider={fieldProvider}
          db={db}
          useType={useType}
          getOptions={getOptions}
          onCreate={onCreate}
          resolveCreateEntry={resolveCreateEntry}
        />
      </FormFieldSet>
    );
  }

  if (resolution.kind === 'ref' && resolution.inline) {
    return <InlineRefField {...fieldProps} db={db} useType={useType} onCreate={onCreate} defaultOpen={defaultOpen} />;
  }

  const control = renderControl(resolution);
  if (control === undefined) {
    return null;
  }

  const { status, error } = fieldState.getStatus();
  const binding: FormFieldBinding = {
    path: jsonPath,
    type,
    value: fieldState.getValue(),
    setValue: (next) => fieldState.onValueChange(type, next),
    onBlur: fieldState.onBlur,
    status,
    error,
    indeterminate,
    required: fieldProps.required,
    readonly,
    presentation,
  };
  const scalar = resolution.kind === 'scalar' ? scalarField(resolution.scalar) : undefined;
  return (
    <FormFieldRow
      label={label}
      description={description}
      format={fieldProps.format}
      binding={binding}
      standalone={refArray ? true : scalar?.standalone}
      labelPlacement={scalar?.labelPlacement}
      inlineLabel={override?.inlineLabel}
      tone={override?.tone}
      renderStatic={
        resolution.kind === 'select' ? renderSelectStatic(resolution.options, projection, name, type) : undefined
      }
    >
      {control}
    </FormFieldRow>
  );

  /** The form's create options (e.g. a tag's), which apply only to refs of `createTypename`. */
  function createOptionsFor(typename: string | undefined): CreateOptions {
    return !createTypename || typename === createTypename
      ? { createOptionLabel, createOptionIcon, createInitialValuePath, createFieldMap }
      : {};
  }

  function renderControl(resolution: FieldRendererResolution): ReactNode | undefined {
    switch (resolution.kind) {
      case 'scalar': {
        const ScalarField = scalarField(resolution.scalar);
        return ScalarField ? <ScalarField {...fieldProps} /> : undefined;
      }
      case 'select':
        return <SelectField {...fieldProps} options={selectOptions(resolution.options, projection, name, type)} />;
      case 'lookup':
        return resolution.combobox ? (
          <ComboboxField {...fieldProps} lookup={resolution.lookup} />
        ) : (
          <AsyncSelectField {...fieldProps} lookup={resolution.lookup} />
        );
      case 'lookupArray':
        return <LookupArrayField {...fieldProps} lookup={resolution.lookup} ordered={resolution.ordered} />;
      case 'autofill':
        return <AutofillField {...fieldProps} autofill={resolution.autofill} />;
      case 'hue':
        return <HueField {...fieldProps} />;
      case 'directory':
        return <DirectoryField {...fieldProps} />;
      case 'array':
        return refArrayField;
      case 'ref': {
        return (
          <RefField
            {...fieldProps}
            {...resolution.refProps}
            {...createOptionsFor(resolution.refProps.typename)}
            db={db}
            useType={useType}
            getOptions={getOptions}
            onCreate={onCreate}
            resolveCreateEntry={resolveCreateEntry}
          />
        );
      }
      default:
        return undefined;
    }
  }
};

FormFieldDispatch.displayName = 'Form.FieldDispatch';

type SingleSelectOption = { id: string; title?: string; color?: string; icon?: string };

const selectOptions = (
  options: Format.Options[],
  projection: FormFieldDispatchProps['projection'],
  name: string | null,
  type: SchemaAST.AST,
): SelectFieldOption[] => {
  const titles = projection?.getFieldProjections().find((candidate) => candidate.field.path === name)?.props.options;
  const annotated =
    SchemaEx.getAnnotation<{ singleSelect?: { options?: SingleSelectOption[] } }>(PropertyMetaAnnotationId)(type)
      ?.singleSelect?.options ?? [];
  return options.map((option) => {
    const id = globalThis.String(option);
    const meta = annotated.find((candidate) => candidate.id === id);
    return {
      value: option,
      label: titles?.find((candidate) => candidate.id === id)?.title ?? meta?.title ?? option.toString(),
      icon: meta?.icon,
      iconHue: meta?.color,
    };
  });
};

const renderSelectStatic =
  (
    options: Format.Options[],
    projection: FormFieldDispatchProps['projection'],
    name: string | null,
    type: SchemaAST.AST,
  ) =>
  (value: unknown) =>
    selectOptions(options, projection, name, type).find((candidate) => candidate.value === value)?.label ??
    globalThis.String(value ?? '');

//
// Fields
//

const FORM_FIELDS_NAME = 'Form.Fields';

/**
 * Walks the schema at `path`: one row per property, a nested group per object. Renders no element of its own, so its
 * rows are direct children of the enclosing grid. The layout DSL (`Form.Layout`) is out of the spike's scope.
 */
export const FormFields = ({
  path: pathProp,
  include,
  exclude,
  sort,
  filter,
  schema: schemaProp,
  layoutName = Annotation.DEFAULT_LAYOUT_NAME,
  ...props
}: FormFieldsProps<any>) => {
  const { form, variant: _variant, testId: _testId, ...contextProps } = useFormContext(FORM_FIELDS_NAME);
  const path = useMemo(() => toPathSegments(pathProp), [typeof pathProp === 'string' ? pathProp : pathProp?.join('.')]);
  const values = useFormValues<AnyProperties>(FORM_FIELDS_NAME, path);
  const { readonly, layout, projection, ...fieldContext } = { ...contextProps, ...props };
  const schema = useMemo(() => {
    if (schemaProp) {
      return schemaProp;
    }
    if (!form.schema) {
      return undefined;
    }
    const ast = path.length ? getSchemaAtPath(form.schema.ast, path, form.values) : form.schema.ast;
    return ast ? Schema.make<Schema.Codec<any, any>>(ast) : undefined;
    // The AST at a path changes only with the discriminator value it depends on, which `values` carries.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schemaProp, form.schema, path, values]);
  const properties = useFormFieldsProperties({ schema, values, include, exclude, filter, sort, projection });
  if ((readonly || layout === 'static') && values == null) {
    return null;
  }

  // A schema carrying a layout template renders by the DSL instead of one row per property.
  const layouts = schema ? Option.getOrUndefined(Annotation.FormLayoutAnnotation.get(schema)) : undefined;
  if (schema && layouts?.[layoutName] !== undefined) {
    return (
      <FormLayout
        schema={schema}
        name={layoutName}
        path={path}
        readonly={readonly}
        layout={layout}
        projection={projection}
        {...fieldContext}
      />
    );
  }

  return (
    <FormDispatchScope>
      {properties.map((property) => {
        const name = property.name.toString();
        return (
          <FormFieldErrorBoundary key={name} path={[...path, name]}>
            <FormFieldDispatch
              type={property.type}
              name={name}
              path={[...path, name]}
              required={!property.isOptional}
              readonly={readonly}
              layout={layout}
              projection={projection}
              {...fieldContext}
            />
          </FormFieldErrorBoundary>
        );
      })}
    </FormDispatchScope>
  );
};

FormFields.displayName = FORM_FIELDS_NAME;

/** Provides the dispatcher to the fields below that render fields of their own. */
export const FormDispatchScope = ({ children }: PropsWithChildren) => (
  <FormDispatchProvider FormFieldDispatch={FormFieldDispatch} FormFields={FormFields}>
    {children}
  </FormDispatchProvider>
);

//
// Layout
//

const FORM_LAYOUT_NAME = 'Form.Layout';

export type FormLayoutProps = {
  /** Template in the FormLayout DSL (`<grid cols=…><field name=… span=…/></grid>`); else the schema's annotation. */
  template?: string;
  /** The named layout in `FormLayoutAnnotation` when there is no `template`; `'default'` by default. */
  name?: string;
  schema: Schema.Codec<AnyProperties, any>;
} & Pick<FormFieldDispatchProps, 'path' | 'readonly' | 'layout' | 'projection' | 'fieldMap' | 'fieldProvider'>;

/**
 * Lays out schema fields by a FormLayout DSL template: a `<grid cols=N>` is a row Container of N tracks, and a
 * `<field span=N>` a cell spanning N of them (Container `span`). Only the fields the template names render; a dotted
 * name drills into a nested struct, and a struct with a `LabelAnnotation` renders as its label, read-only.
 */
export const FormLayout = ({
  schema,
  template,
  name = Annotation.DEFAULT_LAYOUT_NAME,
  path,
  ...props
}: FormLayoutProps) => {
  const annotated = Option.getOrUndefined(Annotation.FormLayoutAnnotation.get(schema));
  const source = template ?? annotated?.[name];
  if (source === undefined) {
    throw new LayoutParseError(
      annotated
        ? `no layout named "${name}" on schema (available: ${Object.keys(annotated).join(', ') || '∅'})`
        : 'no template provided and schema has no FormLayoutAnnotation',
    );
  }

  const tree = useMemo(() => parseLayout(source), [source]);
  return (
    <FormDispatchScope>
      <LayoutNodeView node={tree} schema={schema} basePath={path ?? []} {...props} />
    </FormDispatchScope>
  );
};

FormLayout.displayName = FORM_LAYOUT_NAME;

type LayoutNodeViewProps = Omit<FormLayoutProps, 'template' | 'name' | 'path'> & {
  node: LayoutNode;
  basePath: (string | number)[];
};

const LayoutNodeView = ({ node, schema, basePath, ...props }: LayoutNodeViewProps) => {
  if (node.kind === 'grid') {
    return (
      <Layout.Container
        layout='row'
        gutter='inherit'
        align={node.header ? undefined : 'start'}
        gap='md'
        columns={gridTracks(node)}
        fixed={node.fixed}
      >
        {node.header && <LayoutHeader grid={node} schema={schema} />}
        {node.children.map((child, index) => (
          <Fragment key={index}>
            <LayoutNodeView
              node={child}
              schema={schema}
              basePath={basePath}
              {...props}
              layout={node.header ? 'inline' : props.layout}
            />
          </Fragment>
        ))}
      </Layout.Container>
    );
  }

  const resolved = resolveLayoutField(schema, node.name);
  if (!resolved) {
    throw new LayoutParseError(`field "${node.name}" not found on schema`);
  }

  const { type, segments, leafName, title, labelType, required } = resolved;
  const path = [...basePath, ...segments];
  return (
    // A cell is its own template root, so a group inside it (a nested object) finds the `content` lines.
    <Layout.Container gutter='none' span={node.span}>
      <FormFieldErrorBoundary path={path}>
        {labelType ? (
          <LabelField
            schema={Schema.make(labelType)}
            label={title ?? String.capitalize(leafName)}
            path={path}
            layout={props.layout}
          />
        ) : (
          <FormFieldDispatch type={type} name={leafName} label={title} path={path} required={required} {...props} />
        )}
      </FormFieldErrorBoundary>
    </Layout.Container>
  );
};

type LabelFieldProps = {
  schema: Schema.Schema<any>;
  label: string;
  path: (string | number)[];
  layout?: FormPresentation;
};

/** A nested struct value as its computed label (`LabelAnnotation`), read-only; an empty value renders nothing. */
const LabelField = ({ schema, label, path, layout }: LabelFieldProps) => {
  const { getValue } = useFormFieldState(FORM_LAYOUT_NAME, path);
  const value = getValue();
  const text = value == null ? undefined : Annotation.getLabelWithSchema(schema, value);
  if (text == null || text.trim().length === 0) {
    return null;
  }

  return (
    <FormFieldRow label={label} readonly standalone presentation={layout}>
      <Typography.Text truncate>{text}</Typography.Text>
    </FormFieldRow>
  );
};
