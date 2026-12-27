//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import React, { useCallback, useMemo } from 'react';

import { Form } from '@dxos/react-ui-form';
import { DirectoryAnnotation } from '@dxos/react-ui-form/annotations';
import * as Hooks from '@dxos/react-ui/Hooks';

import { AssistantNamespace } from '../../namespace.ts';

type Values = { folder?: string };

/** A session's folder on this device, and how it is changed. */
export type SessionPropertiesProps = {
  /** The folder on this device the session's tools run in. */
  folder?: string;
  /** The folder it uses while it has none of its own. */
  defaultFolder?: string;
  /** Called with the chosen folder, or `undefined` when it is cleared. */
  onFolderChange?: (folder: string | undefined) => void;
};

/** What a session keeps about this device: the folder it works in. */
export const SessionProperties = ({ folder, defaultFolder, onFolderChange }: SessionPropertiesProps) => {
  const { t } = Hooks.useTranslation(AssistantNamespace.key);
  const schema = useMemo(
    () =>
      Schema.Struct({
        folder: Schema.optional(
          Schema.String.pipe(DirectoryAnnotation.set(true)).annotate({
            title: t('working-folder.label'),
            description: t('working-folder.description'),
            examples: [defaultFolder ?? '/Users/me/code/project'],
          }),
        ),
      }),
    [t, defaultFolder],
  );
  const values = useMemo<Values>(() => ({ folder }), [folder]);
  const handleValuesChanged = useCallback(
    (next: Values) => onFolderChange?.(next.folder?.trim() || undefined),
    [onFolderChange],
  );

  return (
    <Form.Root schema={schema} values={values} onValuesChanged={handleValuesChanged}>
      <Form.Fields />
    </Form.Root>
  );
};

SessionProperties.displayName = 'SessionProperties';
