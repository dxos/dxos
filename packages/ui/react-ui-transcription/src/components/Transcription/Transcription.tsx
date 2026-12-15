//
// Copyright 2025 DXOS.org
//

import React from 'react';

import { Obj } from '@dxos/echo';
import { useTextEditor } from '@dxos/react-ui-editor';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Util from '@dxos/react-ui/Util';
import { type Message, type Transcript } from '@dxos/types';
import {
  type ThemeExtensionsOptions,
  createBasicExtensions,
  createMarkdownExtensions,
  createObjectLinkResolver,
  createThemeExtensions,
  decorateMarkdown,
  objectLinks,
  scroller,
} from '@dxos/ui-editor';
import { mx } from '@dxos/ui-theme';

import { type TranscriptModel } from '../../model/index.ts';
import { transcription } from './transcription-extension.ts';

// Unlike `documentSlots`, the content takes only the right auto margin: the timestamp gutter takes the left one,
// so the two centre as one column instead of the gap between them growing with the plank.
const transcriptionSlots: ThemeExtensionsOptions['slots'] = {
  content: {
    className: mx(
      'dx-container-type-inline-size',
      'pointer-fine:max-w-[min(50rem,100%-4rem)] pointer-coarse:max-w-[min(50rem,100%-2rem)]',
      'mr-auto! w-full py-3!',
    ),
  },
};

export type TranscriptionProps = {
  transcript?: Transcript.Transcript;
  model: TranscriptModel<Message.Message>;
};

// TODO(burdon): Rename Transcript.
export const Transcription = Util.composable<HTMLDivElement, TranscriptionProps>(
  ({ transcript: object, model, children, ...props }, forwardedRef) => {
    const themeMode = Hooks.useThemeMode();
    const db = object && Obj.getDatabase(object);
    const { parentRef } = useTextEditor(() => {
      return {
        extensions: [
          createBasicExtensions({ readOnly: true, lineWrapping: true, search: true }),
          createThemeExtensions({ themeMode, slots: transcriptionSlots }),
          createMarkdownExtensions(),
          decorateMarkdown(),
          // Resolves each linked object so its chip shows the object's type icon.
          objectLinks({ resolve: db ? createObjectLinkResolver(db) : undefined }),
          transcription({ model, started: object?.started ? new Date(object.started) : undefined }),
          scroller(),
        ],
      };
    }, [model, themeMode, db]);

    return (
      <div
        {...Util.composableProps(props, { classNames: 'dx-expand' })}
        data-popover-collision-boundary={true}
        ref={parentRef}
      />
    );
  },
);
