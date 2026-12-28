//
// Copyright 2025 DXOS.org
//

import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';
import React, { useCallback, useMemo } from 'react';

import type * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import { Annotation, Obj, Type } from '@dxos/echo';
import { useObject, useType } from '@dxos/echo-react';
import { type AnyProperties } from '@dxos/echo/internal';
import * as SchemaEx from '@dxos/effect/SchemaEx';
import { Form, type FormPresentation, type FormUpdateMeta, getFormProperties, omitId } from '@dxos/react-ui-form';
import * as Card from '@dxos/react-ui/Card';
import * as Hooks from '@dxos/react-ui/Hooks';
import { type ProjectionModel } from '@dxos/schema';

import { PreviewNamespace } from '../namespace.ts';

export type FormCardProps = AppSurface.ObjectCardProps & {
  projection?: ProjectionModel;
  readonly?: boolean;
  layout?: FormPresentation;
};

/**
 * Default/fallback card for any ECHO object.
 * Renders a `Form` against the object's schema — either the static schema
 * from `Obj.getSchema` or, for runtime/mutable schemas, the reactive
 * schema looked up via `useType`.
 */
export const FormCard = ({ subject, projection, readonly: readonlyProp = true, layout }: FormCardProps) => {
  const { t } = Hooks.useTranslation(PreviewNamespace.key);
  const readonly = ToolkitHooks.useReadOnly() || readonlyProp;
  const [snapshot] = useObject(subject);
  // Readonly cards default to the `static` presentation — plain DOM, undefined values
  // omitted — which reads as a preview rather than a form. Editable cards keep the
  // `compact` form layout. Callers can override either via the explicit `layout` prop.
  const resolvedLayout: FormPresentation = layout ?? (readonly ? 'static' : 'compact');

  // Try the static schema first; fall back to the runtime/database schema for
  // dynamic types whose schema isn't reachable via `Obj.getSchema` (DXN mismatch).
  const staticType = Obj.getType(subject);
  const db = Obj.getDatabase(subject);
  // `Obj.getTypeURI` throws on corrupted objects that are missing a type; swallow that
  // and fall through to the "unable to create preview" path rather than crashing the card.
  const fallbackTypeUri = useMemo(() => {
    if (staticType) {
      return undefined;
    }
    try {
      return Obj.getTypeURI(subject);
    } catch {
      return undefined;
    }
  }, [staticType, subject]);
  const runtimeType = useType(db, fallbackTypeUri);
  const schema = useMemo((): Schema.Codec<any, any> | undefined => {
    const resolvedType = runtimeType ?? staticType;
    return resolvedType ? omitId(Type.getSchema(resolvedType)) : undefined;
  }, [runtimeType, staticType]);

  // The card's header already shows the label, so a read-only card leaves out the field it is read from.
  const labelField = useMemo(() => {
    const resolvedType = runtimeType ?? staticType;
    const fields = resolvedType
      ? Annotation.LabelAnnotation.get(Type.getSchema(resolvedType)).pipe(Option.getOrElse((): string[] => []))
      : [];
    return readonly ? fields.find((field) => Reflect.get(snapshot, field) != null) : undefined;
  }, [runtimeType, staticType, readonly, snapshot]);
  const fieldOverrides = useMemo(() => (labelField ? { [labelField]: { hidden: true } } : undefined), [labelField]);

  // Predict whether the form would render anything visible. Without this guard,
  // readonly + compact mode produces an empty scrollarea when every form-renderable
  // field is unset (e.g., a Table object whose `view`/`sizes` are FormInput-hidden
  // and whose `name` is undefined).
  //
  // - In editable mode (`!readonly`), the form renders empty fields, so we only
  //   bail when there are no form-renderable properties at all.
  // - In readonly mode, the form hides fields with null/undefined values, so we
  //   bail when no form-renderable property has a non-null value.
  const hasRenderableContent = useMemo(() => {
    if (!schema) {
      return false;
    }
    const properties = getFormProperties(schema.ast);
    if (properties.length === 0) {
      return false;
    }
    if (!readonly) {
      return true;
    }
    return properties.some((prop) => prop.name !== labelField && Reflect.get(snapshot, prop.name) != null);
  }, [schema, snapshot, readonly, labelField]);

  const handleSave = useCallback(
    (values: AnyProperties, { changed }: FormUpdateMeta<AnyProperties>) => {
      const paths = (Object.keys(changed) as SchemaEx.JsonPath[]).filter((path) => changed[path]);
      Obj.update(subject, (subject) => {
        for (const path of paths) {
          const parts = SchemaEx.splitJsonPath(path);
          const value = Obj.getValue(values as any, parts);
          Obj.setValue(subject, parts, value);
        }
      });
    },
    [subject],
  );

  // An object that holds its label alone is its header.
  if (schema && labelField && !hasRenderableContent) {
    return null;
  }

  if (!schema || !hasRenderableContent) {
    return (
      <Card.Body>
        <Card.Row>
          <Card.Text variant='muted'>{t('unable-to-create-preview.message')}</Card.Text>
        </Card.Row>
      </Card.Body>
    );
  }

  return (
    <Card.Body>
      <Form.Root
        schema={schema}
        projection={projection}
        fieldOverrides={fieldOverrides}
        values={snapshot}
        readonly={readonly}
        layout={resolvedLayout}
        autoSave={!readonly}
        onSave={readonly ? undefined : handleSave}
      >
        {/* Joins the card's rails, so the fields start at the header's text edge rather than a gutter further in. */}
        <Form.Viewport gutter='inherit' width='full'>
          <Form.Content>
            <Form.Fields />
          </Form.Content>
        </Form.Viewport>
      </Form.Root>
    </Card.Body>
  );
};
