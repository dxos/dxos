//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import React, { useMemo } from 'react';
import { type Wordgard } from 'wordgard/editor';

import { Form } from '@dxos/react-ui-form';
import * as Popover from '@dxos/react-ui/Popover';

import {
  type DialogRequest,
  type ImageRequest,
  type LinkRequest,
  applyImage,
  applyLink,
} from '../../extensions/index.ts';

/** The request moved to the range it now covers, after the changes made since it opened. */
type Latest = <Request extends DialogRequest>(request: Request) => Request;

//
// Link
//

const LinkSchema = Schema.Struct({
  label: Schema.optional(Schema.String.annotate({ title: 'Label' })),
  url: Schema.optional(Schema.String.annotate({ title: 'URL' })),
});

type LinkValues = Schema.Schema.Type<typeof LinkSchema>;

type LinkFormProps = { editor: Wordgard; request: LinkRequest; latest: Latest; onClose: () => void };

const LinkForm = ({ editor, request, latest, onClose }: LinkFormProps) => {
  const values = useMemo<LinkValues>(() => ({ label: request.label, url: request.url }), [request]);
  return (
    <Form.Root
      schema={LinkSchema}
      values={values}
      autoFocus
      testId='document.link-form'
      onSave={(values) => {
        applyLink(editor, latest(request), values);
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
// Image
//

const createImageSchema = (styles: ImageRequest['styles']) =>
  Schema.Struct({
    src: Schema.String.annotate({ title: 'Image source' }),
    alt: Schema.optional(Schema.String.annotate({ title: 'Alternative text' })),
    style: Schema.optional(Schema.Literals(styles).annotate({ title: 'Image style' })),
    width: Schema.optional(Schema.Number.annotate({ title: 'Width in pixels' })),
  });

type ImageValues = Schema.Schema.Type<ReturnType<typeof createImageSchema>>;

type ImageFormProps = { editor: Wordgard; request: ImageRequest; latest: Latest; onClose: () => void };

const ImageForm = ({ editor, request, latest, onClose }: ImageFormProps) => {
  const schema = useMemo(() => createImageSchema(request.styles), [request.styles]);
  const values = useMemo<ImageValues>(
    () => ({ src: request.src, alt: request.alt, style: request.style, width: request.width }),
    [request],
  );
  return (
    <Form.Root
      schema={schema}
      values={values}
      autoFocus
      testId='document.image-form'
      onSave={(values) => {
        applyImage(editor, latest(request), values);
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
};

/** The link and image forms that replace Wordgard's dialogs, anchored where the dialog would have opened. */
export const DialogPopover = ({ editor, request, getRange, onClose }: DialogPopoverProps) => {
  const latest: Latest = (request) => {
    const range = getRange?.();
    return range ? { ...request, from: range.from, to: range.to } : request;
  };
  const positioning = useMemo(
    () => ({ placement: 'bottom-start' as const, getAnchorRect: () => request?.anchor ?? null }),
    [request],
  );
  const handleClose = () => {
    onClose();
    editor?.focus();
  };

  if (!editor || !request) {
    return null;
  }

  return (
    <Popover.Root open onOpenChange={({ open }) => !open && handleClose()} positioning={positioning}>
      <Popover.Content classNames='dx-card-popover-width dx-density-md' arrow={false}>
        <Popover.Body>
          {request.kind === 'link' ? (
            <LinkForm editor={editor} request={request} latest={latest} onClose={onClose} />
          ) : (
            <ImageForm editor={editor} request={request} latest={latest} onClose={onClose} />
          )}
        </Popover.Body>
      </Popover.Content>
    </Popover.Root>
  );
};
