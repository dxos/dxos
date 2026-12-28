//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import React, { useMemo } from 'react';
import { type Wordgard } from 'wordgard/editor';

import { Form } from '@dxos/react-ui-form';

import {
  type DialogRequest,
  type LinkRequest,
  applyImage,
  applyLink,
  isAllowedLinkUrl,
} from '../../extensions/index.ts';
import { FormPopover, ImageForm, type ImageUpload } from '../ImagePicker/index.ts';

/**
 * The request moved to the range it now covers, after the changes made since it opened; `undefined` when what it
 * opened on was deleted meanwhile (e.g., by a peer), so saving does not put it back.
 */
type Latest = <Request extends DialogRequest>(request: Request) => Request | undefined;

//
// Link
//

const LinkSchema = Schema.Struct({
  label: Schema.optional(Schema.String.annotate({ title: 'Label' })),
  url: Schema.optional(
    Schema.String.check(
      Schema.makeFilter((url: string) => isAllowedLinkUrl(url) || 'Use an http, https or mailto link.'),
    ).annotate({ title: 'URL' }),
  ),
});

const linkFieldOverrides = { label: { autoFocus: true } };

type LinkValues = Schema.Schema.Type<typeof LinkSchema>;

type LinkFormProps = { editor: Wordgard; request: LinkRequest; latest: Latest; onClose: () => void };

const LinkForm = ({ editor, request, latest, onClose }: LinkFormProps) => {
  const values = useMemo<LinkValues>(() => ({ label: request.label, url: request.url }), [request]);
  return (
    <Form.Root
      schema={LinkSchema}
      values={values}
      fieldOverrides={linkFieldOverrides}
      testId='document.link-form'
      onSave={(values) => {
        const current = latest(request);
        if (current) {
          applyLink(editor, current, values);
        }
        onClose();
      }}
      onCancel={onClose}
    >
      <Form.Viewport>
        <Form.Content>
          <Form.Fields />
          <Form.Actions iconOnly />
        </Form.Content>
      </Form.Viewport>
    </Form.Root>
  );
};

//
// DialogPopover
//

export type DialogPopoverProps = {
  editor: Wordgard | undefined;
  request: DialogRequest | undefined;
  /** The open request's range now; a form applies to it when saved. */
  getRange?: () => Pick<DialogRequest, 'from' | 'to'> | undefined;
  onClose: () => void;
  /** Offers to upload an image; see `ImageForm`. */
  onImageUpload?: ImageUpload;
};

/** The link and image forms that replace Wordgard's dialogs, anchored where the dialog would have opened. */
export const DialogPopover = ({ editor, request, getRange, onClose, onImageUpload }: DialogPopoverProps) => {
  const latest: Latest = (request) => {
    const range = getRange?.();
    if (!range) {
      return request;
    }
    return request.from < request.to && range.from === range.to
      ? undefined
      : { ...request, from: range.from, to: range.to };
  };
  const handleClose = () => {
    onClose();
    editor?.focus();
  };

  if (!editor) {
    return null;
  }

  return (
    <FormPopover anchor={request?.anchor} onClose={handleClose}>
      {request?.kind === 'link' && <LinkForm editor={editor} request={request} latest={latest} onClose={onClose} />}
      {request?.kind === 'image' && (
        <ImageForm
          values={{ src: request.src, alt: request.alt, style: request.style, width: request.width }}
          styles={request.styles}
          onUpload={onImageUpload}
          onSave={(values) => {
            const current = latest(request);
            if (current) {
              applyImage(editor, current, values);
            }
            onClose();
          }}
          onCancel={onClose}
        />
      )}
    </FormPopover>
  );
};
