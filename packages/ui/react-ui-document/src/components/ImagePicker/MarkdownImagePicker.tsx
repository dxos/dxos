//
// Copyright 2026 DXOS.org
//

import React, { useLayoutEffect, useMemo } from 'react';

import { type EditorController } from '@dxos/react-ui-editor';
import { getImage, getImageInsertion, getTrackedImage, setImage, trackImage } from '@dxos/ui-editor';

import { FormPopover } from './FormPopover.tsx';
import { ImageForm, type ImageUpload } from './ImageForm.tsx';

export type MarkdownImagePickerProps = {
  // A getter, since React's dev render logger walks props and would throw on a live `EditorView`.
  getView: () => EditorController['view'];
  open: boolean;
  onClose: () => void;
  onUpload?: ImageUpload;
};

/**
 * The image form for a markdown editor: inserts an image at the caret, or edits the one the caret is in. An image by
 * reference is left alone, and the new one goes after it.
 */
export const MarkdownImagePicker = ({ getView, open, onClose, onUpload }: MarkdownImagePickerProps) => {
  const request = useMemo(() => {
    const view = open ? getView() : null;
    if (!view) {
      return undefined;
    }
    const image = getImage(view.state);
    const { left, right, top, bottom } =
      view.coordsAtPos(image?.from ?? view.state.selection.main.from) ?? view.contentDOM.getBoundingClientRect();
    return {
      image,
      values: { src: image?.url ?? '', alt: image?.alt ?? '' },
      anchor: new DOMRect(left, top, right - left, bottom - top),
    };
  }, [open, getView]);

  // Before anything else can change the text, and not while rendering, since it dispatches.
  useLayoutEffect(() => {
    const view = getView();
    if (view && request?.image) {
      trackImage(view, request.image);
    }
  }, [getView, request]);

  const handleClose = () => {
    onClose();
    getView()?.focus();
  };

  return (
    <FormPopover anchor={request?.anchor} onClose={handleClose}>
      {request && (
        <ImageForm
          values={request.values}
          onUpload={onUpload}
          onSave={({ src, alt }) => {
            // Read again, since a peer may have changed the text meanwhile: an image that is gone is not put back, nor
            // does this one take the place of another.
            const view = getView();
            const current = view && getTrackedImage(view.state);
            const range = request.image
              ? current?.url === request.image.url
                ? current
                : undefined
              : view && getImageInsertion(view.state);
            if (view && range && src.trim()) {
              setImage({ url: src.trim(), alt }, range)(view);
            }
            handleClose();
          }}
          onCancel={handleClose}
        />
      )}
    </FormPopover>
  );
};
