//
// Copyright 2026 DXOS.org
//

import React, { useMemo } from 'react';

import { type EditorController } from '@dxos/react-ui-editor';
import { getImage, setImage } from '@dxos/ui-editor';

import { FormPopover } from './FormPopover.tsx';
import { ImageForm, type ImageUpload } from './ImageForm.tsx';

export type MarkdownImagePickerProps = {
  // A getter, since React's dev render logger walks props and would throw on a live `EditorView`.
  getView: () => EditorController['view'];
  open: boolean;
  onClose: () => void;
  onUpload?: ImageUpload;
};

/** The image form for a markdown editor: inserts an image at the caret, or edits the one the caret is in. */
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
      values: { src: image?.url ?? '', alt: image?.alt ?? '' },
      anchor: new DOMRect(left, top, right - left, bottom - top),
    };
  }, [open, getView]);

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
            // Read again from the selection, which the editor has moved through any change made meanwhile.
            const view = getView();
            if (view && src.trim()) {
              setImage({ url: src.trim(), alt })(view);
            }
            handleClose();
          }}
          onCancel={handleClose}
        />
      )}
    </FormPopover>
  );
};
