//
// Copyright 2025 DXOS.org
//

import { type EditorView } from '@codemirror/view';
import React, { useCallback, useMemo, useState } from 'react';

import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import { MarkdownImagePicker } from '@dxos/react-ui-document/image-picker';
import { Editor, type EditorToolbarProps } from '@dxos/react-ui-editor';
import * as Util from '@dxos/react-ui/Util';

export type MarkdownEditorToolbarProps = {
  id: string;
  // Provided as a getter (not a value prop) so the live `EditorView` is never carried in a React prop
  // that React 19.2's dev render-logger would walk into a cross-origin frame. See
  // `react-ui-editor/.../controller.ts` for the full rationale.
  getView?: () => EditorView | null;
  onFileUpload?: (file: File) => Promise<AppCapabilities.FileInfo | undefined>;
} & Pick<EditorToolbarProps, 'role' | 'customActions' | 'onAction' | 'onViewModeChange' | 'viewModes'>;

export const MarkdownEditorToolbar = Util.composable<HTMLDivElement, MarkdownEditorToolbarProps>(
  (
    { id, role, getView, customActions, onAction, onFileUpload, onViewModeChange, viewModes, ...props },
    forwardedRef,
  ) => {
    const { className, ...rest } = Util.composableProps(props);
    const [picking, setPicking] = useState(false);
    const handleImage = useCallback(() => setPicking(true), []);
    const handleClose = useCallback(() => setPicking(false), []);
    const handleUpload = useMemo(
      () => (onFileUpload ? async (file: File) => (await onFileUpload(file))?.url : undefined),
      [onFileUpload],
    );

    if (!getView?.()) {
      return <div className={className} {...rest} ref={forwardedRef} />;
    }

    return (
      <div className='contents' ref={forwardedRef}>
        <Editor.Toolbar
          {...rest}
          classNames={className}
          attendableId={id}
          role={role}
          customActions={customActions}
          onAction={onAction}
          onImage={handleImage}
          onViewModeChange={onViewModeChange}
          viewModes={viewModes}
        />

        <MarkdownImagePicker getView={getView} open={picking} onClose={handleClose} onUpload={handleUpload} />
      </div>
    );
  },
);
