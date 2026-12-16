//
// Copyright 2026 DXOS.org
//

import { RegistryContext } from '@effect/atom-react/RegistryContext';
import React, { type PropsWithChildren, useContext, useMemo } from 'react';
import { waitFor } from 'storybook/test';

import { Doc } from '@dxos/echo-doc';
import { Editor } from '@dxos/react-ui-editor';
import { slideMarkdown } from '@dxos/react-ui-slides/editor';
import * as UiHooks from '@dxos/react-ui/Hooks';
import { type Text } from '@dxos/schema';
import { automerge, editorClassNames } from '@dxos/ui-editor';

import { keptTemplate } from '#deck';
import { Presentation } from '#types';

import { PresenterNamespace } from '../namespace.ts';

/**
 * The markdown of a slide in the editor the slide editor edits it with, edited in place, so a story shows what an
 * edit changes on the slide beside it.
 */
export const SourceEditor = ({ text }: { text: Text.Text }) => {
  const { t } = UiHooks.useTranslation(PresenterNamespace.key);
  const themeMode = UiHooks.useThemeMode();
  const registry = useContext(RegistryContext);
  const extensions = useMemo(
    () => [
      slideMarkdown({
        themeMode,
        describeLayout: (layout) => t(`layout.${layout}.label`),
        template: keptTemplate(registry, Presentation.getPresentation(text)),
      }),
      automerge(Doc.createAccessor(text, ['content'])),
    ],
    [text, themeMode, registry, t],
  );

  return (
    // The editor scrolls itself, as the slide editor's own markdown does.
    <Editor.Root>
      <Editor.View classNames={editorClassNames()} extensions={extensions} />
    </Editor.Root>
  );
};

const SUBJECT_TESTID = 'presenter.story.subject';

/** The element that holds the story's subject, once drawn, so a test of the subject does not read the markdown too. */
export const storySubject = (root: HTMLElement): Promise<HTMLElement> =>
  waitFor(
    () => {
      const subject = root.querySelector<HTMLElement>(`[data-testid="${SUBJECT_TESTID}"]`);
      if (!subject) {
        throw new Error('The story has not drawn its subject.');
      }
      return subject;
    },
    { timeout: 10_000 },
  );

/** The story's subject at two thirds of the width, and its markdown in an editor beside it. */
export const WithSource = ({ text, children }: PropsWithChildren<{ text: Text.Text | undefined }>) => (
  <div className='grid grid-cols-[2fr_1fr] grid-rows-1 dx-fill overflow-hidden'>
    <div className='relative flex overflow-hidden' data-testid={SUBJECT_TESTID}>
      {children}
    </div>
    <div
      className='flex min-h-0 min-w-0 flex-col border-l border-separator bg-base-surface'
      data-testid='presenter.story.source'
    >
      {text && <SourceEditor text={text} />}
    </div>
  </div>
);
