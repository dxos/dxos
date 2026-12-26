//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import React, { type ChangeEvent, useMemo, useState } from 'react';

import { log } from '@dxos/log';
import { Form } from '@dxos/react-ui-form';
import * as Button from '@dxos/react-ui/Button';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as SystemButton from '@dxos/react-ui/SystemButton';

import { translationKey } from '#translations';

import { type ImageStyle } from '../../extensions/dialogs.ts';

const baseFields = {
  src: Schema.String.annotate({ title: 'Image source' }),
  alt: Schema.optional(Schema.String.annotate({ title: 'Alternative text' })),
};

const createImageSchema = (styles: readonly ImageStyle[]) =>
  Schema.Struct({
    ...baseFields,
    style: Schema.optional(Schema.Literals(styles).annotate({ title: 'Image style' })),
    width: Schema.optional(Schema.Number.annotate({ title: 'Width in pixels' })),
  });

const fieldOverrides = { src: { autoFocus: true } };

export type ImageValues = Schema.Schema.Type<ReturnType<typeof createImageSchema>>;

/** Stores an image file and returns its address. */
export type ImageUpload = (file: File) => Promise<string | undefined>;

export type ImageFormProps = {
  values: ImageValues;
  /** The styles to choose from; without them the form has no layout fields, which markdown cannot store. */
  styles?: readonly ImageStyle[];
  /** Offers to upload a file, whose address becomes the source. */
  onUpload?: ImageUpload;
  onSave: (values: ImageValues) => void;
  onCancel: () => void;
};

/** An image's address and description, typed or uploaded; the same form for both document formats. */
export const ImageForm = ({ values: initialValues, styles, onUpload, onSave, onCancel }: ImageFormProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  const schema = useMemo<Schema.Codec<ImageValues>>(
    () => (styles ? createImageSchema(styles) : Schema.Struct(baseFields)),
    [styles],
  );
  const [values, setValues] = useState<Partial<ImageValues>>(initialValues);
  const [uploading, setUploading] = useState(false);

  const handleFileChange = async ({ target }: ChangeEvent<HTMLInputElement>) => {
    const file = target.files?.[0];
    // Cleared so that picking the same file again is a change.
    target.value = '';
    if (!file || !onUpload) {
      return;
    }
    setUploading(true);
    try {
      const src = await onUpload(file);
      if (src) {
        setValues((values) => ({ ...values, src, alt: values.alt || file.name.replace(/\.[^.]+$/, '') }));
      }
    } catch (error) {
      log.catch(error);
    } finally {
      setUploading(false);
    }
  };

  return (
    <Form.Root
      schema={schema}
      values={values}
      fieldOverrides={fieldOverrides}
      testId='document.image-form'
      onValuesChanged={setValues}
      onSave={onSave}
      onCancel={onCancel}
    >
      <Form.Viewport>
        <Form.Content>
          {onUpload && (
            <Button.Group fill>
              <SystemButton.Upload
                accept='image/*'
                iconOnly={false}
                label={t('image.upload.label')}
                disabled={uploading}
                onFileChange={handleFileChange}
                data-testid='document.image-form.upload'
              />
            </Button.Group>
          )}
          <Form.Fields />
          <Form.Actions iconOnly submitDisabled={uploading} />
        </Form.Content>
      </Form.Viewport>
    </Form.Root>
  );
};
