//
// Copyright 2025 DXOS.org
//

import { defaultHighlightStyle, syntaxHighlighting } from '@codemirror/language';
import React from 'react';

import { type Ref } from '@dxos/echo';
import { Doc } from '@dxos/echo-doc';
import { useResolveRef } from '@dxos/echo-react';
import { composeRefs } from '@dxos/react-hooks';
import { useTextEditor } from '@dxos/react-ui-editor';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Util from '@dxos/react-ui/Util';
import { type Text } from '@dxos/schema';
import {
  createBasicExtensions,
  createDataExtensions,
  createMarkdownExtensions,
  createThemeExtensions,
  decorateMarkdown,
} from '@dxos/ui-editor';
import { isNonNullable } from '@dxos/util';

import { RoutineNamespace } from '../../namespace.ts';
import { handlebars, xmlDecorator } from './extensions/index.ts';

export type TemplateEditorProps = {
  id: string;
  /** Markdown + Handlebars source text. */
  source?: Ref.Ref<Text.Text>;
  lineNumbers?: boolean;
  readonly?: boolean;
};

export const TemplateEditor = Util.composable<HTMLDivElement, TemplateEditorProps>(
  ({ classNames, id, source, lineNumbers = true, readonly, ...props }, forwardedRef) => {
    const { t } = Hooks.useTranslation(RoutineNamespace.key);
    const themeMode = Hooks.useThemeMode();
    // Bind the live target rather than a snapshot so content edits do not recreate the editor view.
    const target = useResolveRef(source);
    const { parentRef } = useTextEditor(() => {
      if (!target) {
        return {};
      }

      return {
        initialValue: target.content ?? '',
        extensions: [
          createDataExtensions({ id, text: Doc.createAccessor(target, ['content']) }),
          createBasicExtensions({
            bracketMatching: false,
            lineNumbers,
            lineWrapping: true,
            placeholder: t('template.placeholder'),
            readOnly: readonly,
          }),
          createThemeExtensions({ themeMode }),
          createMarkdownExtensions(),
          decorateMarkdown(),
          handlebars(),
          // xml(),
          // NOTE: Since we're using markdown only HTML nodes are parsed.
          xmlDecorator(),
          syntaxHighlighting(defaultHighlightStyle),
        ].filter(isNonNullable),
      };
    }, [id, target, themeMode, lineNumbers, readonly]);

    return (
      <div
        {...Util.composableProps(props, {
          role: 'none',
          classNames: ['h-full overflow-hidden', classNames],
        })}
        ref={composeRefs(parentRef, forwardedRef)}
      />
    );
  },
);
