//
// Copyright 2026 DXOS.org
//

import React, {
  type ComponentPropsWithoutRef,
  type ReactNode,
  forwardRef,
  useCallback,
  useImperativeHandle,
  useMemo,
  useRef,
} from 'react';

import { EmojiPickerToolbarButton, loadEmojiNames } from '@dxos/react-ui-pickers';
import * as Hooks from '@dxos/react-ui/Hooks';
import type * as Util from '@dxos/react-ui/Util';
import { emojiCompletion } from '@dxos/ui-editor';
import { mx } from '@dxos/ui-theme';

import { translationKey } from '#translations';

import { ChatEditor, type ChatEditorController, type ChatEditorProps } from '../ChatEditor/index.ts';

type EditorProps = Pick<
  ChatEditorProps,
  | 'autoFocus'
  | 'extensions'
  | 'markdown'
  | 'maxLines'
  | 'menu'
  | 'onChange'
  | 'onSubmit'
  | 'placeholder'
  | 'selection'
  | 'selectionEnd'
  | 'value'
>;

export type ChatComposerProps = Util.ThemedClassName<
  Omit<ComponentPropsWithoutRef<'div'>, keyof EditorProps | 'children'> &
    EditorProps & {
      /** `field` has a background, and a ring while focused; `plain` has neither, for an input that reads as part of a list. */
      variant?: 'field' | 'plain';
      /** `:` shortcodes, and the emoji button unless `emojiButton` says otherwise. */
      emoji?: boolean;
      /** The button that opens the emoji picker; follows `emoji` by default. */
      emojiButton?: boolean;
      /** Above the text, e.g. the files attached to the message. */
      header?: ReactNode;
      /** Before the text, e.g. a status indicator or an avatar. */
      leading?: ReactNode;
      /** Below the text, e.g. an assistant's actions. */
      toolbar?: ReactNode;
    }
>;

/**
 * The input of a chat, whether with people or an agent: a field around the text and whatever the host puts beside it.
 * Enter sends, and `onSubmit` returns true to accept the message, which clears the text; anything else keeps it.
 */
export const ChatComposer = forwardRef<ChatEditorController, ChatComposerProps>(
  (
    {
      classNames,
      autoFocus,
      emoji = true,
      emojiButton = emoji,
      extensions: extensionsProp,
      header,
      leading,
      markdown = true,
      maxLines,
      menu,
      placeholder,
      selection,
      selectionEnd,
      toolbar,
      value,
      variant = 'field',
      onChange,
      onSubmit,
      ...props
    },
    forwardedRef,
  ) => {
    const { t } = Hooks.useTranslation(translationKey);
    const editorRef = useRef<ChatEditorController>(null);
    // Read on each call, since the editor replaces its controller whenever its extensions change.
    useImperativeHandle(
      forwardedRef,
      () => ({
        get view() {
          return editorRef.current?.view ?? null;
        },
        getText: () => editorRef.current?.getText() ?? '',
        setText: (text, focus) => editorRef.current?.setText(text, focus),
        focus: () => editorRef.current?.focus(),
      }),
      [],
    );

    const extensions = useMemo(
      () => [emoji ? emojiCompletion({ loadEmojis: loadEmojiNames }) : [], extensionsProp ?? []],
      [emoji, extensionsProp],
    );

    const handleEmoji = useCallback((emoji: string) => {
      const view = editorRef.current?.view;
      view?.dispatch(view.state.replaceSelection(emoji), { scrollIntoView: true });
    }, []);

    return (
      <div
        role='group'
        {...props}
        className={mx(
          'flex flex-col min-w-0',
          variant === 'field' && [
            'bg-input-bg rounded-sm',
            // Neutral, as the composer has focus most of the time; from the text only, as the buttons ring themselves.
            'outline-2 -outline-offset-2 outline-transparent [&:has(.cm-content:focus)]:outline-(--dx-focused-color)',
          ],
          classNames,
        )}
      >
        {header}
        <div className={mx('flex items-start min-w-0 py-3 pe-1', !leading && 'ps-3')}>
          {leading}
          <ChatEditor
            autoFocus={autoFocus}
            classNames='flex-1 min-w-0'
            extensions={extensions}
            lineWrapping
            markdown={markdown}
            maxLines={maxLines}
            menu={menu}
            placeholder={placeholder}
            selection={selection}
            selectionEnd={selectionEnd}
            value={value}
            onChange={onChange}
            onSubmit={onSubmit}
            ref={editorRef}
          />
          {emojiButton && (
            <div className='flex shrink-0 items-center h-(--dx-line-height)'>
              <EmojiPickerToolbarButton
                // Fixed, so that picking the same emoji twice inserts it twice.
                emoji=''
                label={t('insert-emoji.label', { defaultValue: 'Insert emoji' })}
                triggerVariant='ghost'
                placement='top-end'
                finalFocusEl={() => editorRef.current?.view?.contentDOM ?? null}
                onChangeEmoji={handleEmoji}
              />
            </div>
          )}
        </div>
        {toolbar}
      </div>
    );
  },
);

ChatComposer.displayName = 'ChatComposer';
