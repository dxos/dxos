//
// Copyright 2026 DXOS.org
//

import React, { useCallback } from 'react';
import { useDropzone } from 'react-dropzone';

import * as Hooks from '@dxos/react-ui/Hooks';
import { mx } from '@dxos/ui-theme';

import { FileNamespace } from '../../namespace.ts';

export type FileInputProps = {
  /** Every file of the latest drop or pick, in the order the browser gave them. */
  onChange: (files: File[]) => void;
};

export const FileInput = ({ onChange }: FileInputProps) => {
  const { t } = Hooks.useTranslation(FileNamespace.key);

  const onDropAccepted = useCallback((files: File[]) => onChange?.(files), [onChange]);

  // No client-side size or type filter: the active backend determines the size limit (inline is
  // capped, edge/wnfs are not) and `op:Create` enforces it; every type is accepted.
  const { acceptedFiles, getRootProps, getInputProps, isFocused, isDragAccept, isDragReject } = useDropzone({
    multiple: true,
    onDropAccepted,
  });

  return (
    <div
      {...getRootProps()}
      className={mx(
        'flex flex-col items-center p-8 border border-separator',
        isFocused && 'focus-ring',
        isDragAccept && 'bg-attention-surface',
        isDragReject && 'border-rose-bg',
      )}
    >
      <input {...getInputProps()} />
      {acceptedFiles.length > 0 ? (
        <ul className='flex flex-col items-center'>
          {acceptedFiles.map((file, index) => (
            <li key={`${index}-${file.name}`}>{file.name}</li>
          ))}
        </ul>
      ) : (
        <p>{t('file-input.placeholder')}</p>
      )}
    </div>
  );
};
