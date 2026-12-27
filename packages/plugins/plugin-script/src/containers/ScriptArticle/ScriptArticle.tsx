//
// Copyright 2023 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import React, { useMemo } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import type * as Script from '@dxos/compute/Script';
import { Obj } from '@dxos/echo';
import { Doc } from '@dxos/echo-doc';
import { useResolveRef } from '@dxos/echo-react';
import { useIdentity } from '@dxos/halo-react';
import { getSpace } from '@dxos/react-client/echo';
import * as Panel from '@dxos/react-ui/Panel';
import { createDataExtensions, editorClassNames, listener } from '@dxos/ui-editor';

import { RunOutput, ScriptToolbar, TypescriptEditor, type TypescriptEditorProps } from '#components';
import { useDeployState, useToolbarState } from '#hooks';
import { Settings } from '#types';

export type ScriptEditorProps = AppSurface.ObjectArticleProps<
  Script.Script,
  {
    settings?: Settings.Settings;
  } & Pick<TypescriptEditorProps, 'env'>
>;

export const ScriptArticle = ({
  role,
  attendableId,
  subject: script,
  settings = { editorInputMode: 'vscode' },
  env,
}: ScriptEditorProps) => {
  const identity = useIdentity();
  const readOnly = ToolkitHooks.useReadOnly();
  const space = getSpace(script);
  const state = useToolbarState();
  useDeployState({ script, state });
  const source = useResolveRef(script.source);
  const { result } = useAtomValue(state.atom);
  const { invokePromise } = Hooks.useOperationInvoker();

  const extensions = useMemo(() => {
    if (!source) {
      return [];
    }

    return [
      createDataExtensions({
        id: script.id,
        text: Doc.createAccessor(source, ['content']),
        messenger: space,
        identity,
      }),
      listener({
        onChange: ({ text }) => {
          if (source?.content !== text) {
            Obj.update(script, (script) => {
              script.changed = true;
            });
          }
        },
      }),
    ];
  }, [identity, space, script, source]);

  if (!extensions.length) {
    return null;
  }

  // A section is the script shown inside another object (a routine's Script tab), whose own toolbar is the one shown.
  const section = role === AppSurface.Section.role;

  return (
    <Panel.Root role={role}>
      {!section && (
        <Panel.Header>
          <ScriptToolbar script={script} attendableId={attendableId} state={state} role={role} invoke={invokePromise} />
        </Panel.Header>
      )}
      <Panel.Body asChild>
        <TypescriptEditor
          classNames={editorClassNames(role)}
          // A section grows with its text, so its editor must not pad the end to the height it fills.
          role={section ? 'section' : 'article'}
          id={script.id}
          env={env}
          initialValue={source?.content}
          extensions={extensions}
          inputMode={settings.editorInputMode}
          options={readOnly ? { readOnly: true } : undefined}
          toolbar
        />
      </Panel.Body>
      {result && (
        <Panel.Footer>
          <RunOutput
            output={result.output}
            failed={result.failed}
            onClear={() => state.update(({ result: _, ...current }) => current)}
          />
        </Panel.Footer>
      )}
    </Panel.Root>
  );
};

ScriptArticle.displayName = 'ScriptArticle';
