//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import React, { useMemo, useRef, useState } from 'react';

import { Form } from '@dxos/react-ui-form';
import * as Hooks from '@dxos/react-ui/Hooks';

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

  const inputRef = useRef<HTMLInputElement>(null);
  const fieldOverrides = useMemo(() => {
    const upload = async (file: File) => {
      setUploading(true);
      try {
        const src = await onUpload?.(file);
        if (src) {
          setValues((values) => ({ ...values, src, alt: values.alt || file.name.replace(/\.[^.]+$/, '') }));
        }
      } finally {
        setUploading(false);
      }
    };

    // Resolves with no value of its own, since an upload sets the alternative text too; the field shows a rejection.
    const run = () =>
      new Promise<undefined>((resolve, reject) => {
        const input = inputRef.current;
        if (!input) {
          resolve(undefined);
          return;
        }
        // Cleared so that picking the same file again is a change.
        input.value = '';
        input.onchange = () => {
          const file = input.files?.[0];
          if (file) {
            upload(file).then(() => resolve(undefined), reject);
          }
        };
        input.click();
      });

    return {
      src: {
        autoFocus: true,
        readonly: uploading,
        ...(onUpload && { action: { label: t('image.upload.label'), icon: 'ph--upload-simple--regular', run } }),
      },
    };
  }, [onUpload, uploading, t]);

  return (
    <Form.Root
      schema={schema}
      values={values}
      fieldOverrides={fieldOverrides}
      testId='document.image-form'
      onValuesChanged={setValues}
      onSave={(values) => {
        // `Mod-Enter` saves past the disabled button, and would close the form before the file has an address.
        if (!uploading) {
          onSave(values);
        }
      }}
      onCancel={onCancel}
    >
      <Form.Viewport>
        <Form.Content>
          {onUpload && <input hidden type='file' accept='image/*' ref={inputRef} />}
          <Form.Fields />
          <Form.Actions iconOnly submitDisabled={uploading} />
        </Form.Content>
      </Form.Viewport>
    </Form.Root>
  );
};
