//
// Copyright 2026 DXOS.org
//

import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { I18nProvider } from 'react-aria-components';

import { SearchList } from '@dxos/react-ui-search';
import { translations as searchTranslations } from '@dxos/react-ui-search/translations';
import * as Button from '@dxos/react-ui/Button';
import * as Dialog from '@dxos/react-ui/Dialog';
import * as Input from '@dxos/react-ui/Input';
import * as Theme from '@dxos/react-ui/Theme';
import { translations } from '@dxos/react-ui/translations';

import { api } from '../client.ts';
import {
  type Command,
  ISSUE_COMMAND,
  captureState,
  listCommands,
  registerCommands,
  subscribeCommands,
} from '../commands.ts';

/**
 * Cmd+Shift+P: every command the mounted parts registered, filtered as you type. It owns one command of
 * its own, "Submit issue", which records the page's state when the form opens and photographs the page
 * (without the form) when it is submitted.
 */

/** Whether a label matches a query: every word of the query starts a word of the label, or appears in it. */
const matches = (label: string, query: string): boolean => {
  const haystack = label.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => haystack.includes(word));
};

const TRANSPARENT_PIXEL = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';

/**
 * A dialog's scrim or surface. The capture walks the live page while the form opens over it, so
 * every dialog — the closing menu, the opening form — is left out rather than raced.
 */
const isDialogChrome = (node: Node): boolean =>
  node instanceof HTMLElement &&
  node.dataset.scope === 'dialog' &&
  (node.dataset.part === 'backdrop' || node.dataset.part === 'positioner');

/**
 * Whether an element starts below the window, so the picture would not show it anyway. Only below: dropping
 * an element beside or above the window reflows what is visible, e.g. a code line's newline `<span>` past the
 * right edge joins the next line onto it.
 */
const isBelowWindow = (node: Node): boolean =>
  node instanceof Element && node.getBoundingClientRect().top > window.innerHeight;

/**
 * The computed properties copied onto each cloned element. The library's default is every property the
 * browser knows (~400), which made the inlined SVG tens of megabytes and the capture seconds long.
 */
const CAPTURED_STYLE_PROPERTIES = [
  // Box and layout.
  'display',
  'position',
  'top',
  'right',
  'bottom',
  'left',
  'z-index',
  'box-sizing',
  'width',
  'height',
  'min-width',
  'min-height',
  'max-width',
  'max-height',
  'aspect-ratio',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'flex-direction',
  'flex-wrap',
  'flex-grow',
  'flex-shrink',
  'flex-basis',
  'align-items',
  'align-self',
  'align-content',
  'justify-content',
  'justify-items',
  'justify-self',
  'order',
  'row-gap',
  'column-gap',
  'grid-template-columns',
  'grid-template-rows',
  'grid-column-start',
  'grid-column-end',
  'grid-row-start',
  'grid-row-end',
  'grid-auto-flow',
  'grid-auto-columns',
  'grid-auto-rows',
  'overflow-x',
  'overflow-y',
  'scrollbar-width',
  'scrollbar-color',
  'visibility',
  'opacity',
  'transform',
  'transform-origin',
  'clip-path',
  'filter',
  // Paint.
  'color',
  'background-color',
  'background-image',
  'background-size',
  'background-position',
  'background-repeat',
  'background-clip',
  'border-top-width',
  'border-right-width',
  'border-bottom-width',
  'border-left-width',
  'border-top-style',
  'border-right-style',
  'border-bottom-style',
  'border-left-style',
  'border-top-color',
  'border-right-color',
  'border-bottom-color',
  'border-left-color',
  'border-top-left-radius',
  'border-top-right-radius',
  'border-bottom-left-radius',
  'border-bottom-right-radius',
  'border-collapse',
  'border-spacing',
  'box-shadow',
  'outline-width',
  'outline-style',
  'outline-color',
  'outline-offset',
  // Text.
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'font-variant-ligatures',
  'line-height',
  'letter-spacing',
  'text-align',
  'text-decoration-line',
  'text-decoration-style',
  'text-decoration-color',
  'text-overflow',
  'text-transform',
  'text-indent',
  'text-shadow',
  'white-space',
  'word-break',
  'overflow-wrap',
  'tab-size',
  'vertical-align',
  'list-style-type',
  'direction',
  '-webkit-line-clamp',
  '-webkit-box-orient',
  // Replaced content, pseudo-elements, SVG icons and masked (icon-font) glyphs.
  'object-fit',
  'object-position',
  'content',
  'fill',
  'fill-opacity',
  'stroke',
  'stroke-width',
  'stroke-linecap',
  'stroke-linejoin',
  'mask-image',
  '-webkit-mask-image',
  'mask-size',
  '-webkit-mask-size',
  'mask-repeat',
  '-webkit-mask-repeat',
  'mask-position',
  '-webkit-mask-position',
];

/**
 * The page as a JPEG `data:` URL; undefined when the capture fails, which files the issue without one.
 * It holds the main thread for the whole DOM walk, which is why it runs on submit rather than while typing.
 */
const captureScreenshot = async (): Promise<string | undefined> => {
  try {
    const { toJpeg } = await import('html-to-image');
    const root = document.documentElement;
    return await toJpeg(document.body, {
      quality: 0.8,
      pixelRatio: Math.min(window.devicePixelRatio, 2),
      backgroundColor: getComputedStyle(root).backgroundColor || getComputedStyle(document.body).backgroundColor,
      // Fonts are inlined by fetching every stylesheet's font files; the platform fallback reads as well.
      skipFonts: true,
      includeStyleProperties: CAPTURED_STYLE_PROPERTIES,
      // An image that cannot load rejects the whole capture, and CodeMirror keeps a src-less `<img>` in every editor.
      filter: (node) =>
        !(node instanceof HTMLImageElement && !node.getAttribute('src')) &&
        !isDialogChrome(node) &&
        !isBelowWindow(node),
      imagePlaceholder: TRANSPARENT_PIXEL,
    });
  } catch (error) {
    console.warn('Screenshot failed', error);
    return undefined;
  }
};

/** Where the issue was filed from, beyond what the parts say of themselves. */
const pageMetadata = () => ({
  url: window.location.href,
  time: new Date().toISOString(),
  timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  userAgent: navigator.userAgent,
  viewport: { width: window.innerWidth, height: window.innerHeight, devicePixelRatio: window.devicePixelRatio },
  theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light',
});

type Draft = {
  readonly state: Record<string, unknown>;
  readonly metadata: Record<string, unknown>;
};

const CommandMenu = () => {
  const commands = useSyncExternalStore(subscribeCommands, listCommands);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState<Draft>();

  const startIssue = useCallback(() => {
    setDraft({ state: captureState(), metadata: pageMetadata() });
  }, []);

  useEffect(
    () => registerCommands([{ id: ISSUE_COMMAND, label: 'Submit issue…', icon: 'ph--bug--regular', run: startIssue }]),
    [startIssue],
  );

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.shiftKey && !event.altKey && event.key.toLowerCase() === 'p') {
        event.preventDefault();
        setQuery('');
        setOpen((current) => !current);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const shown = useMemo(() => commands.filter((command) => matches(command.label, query)), [commands, query]);

  // A command runs once the menu has gone: a dialog it opens sooner reads the menu's closing as a click outside, and shuts.
  const pending = useRef<Command | undefined>(undefined);
  const handleRun = useCallback((command: Command) => {
    pending.current = command;
    setOpen(false);
  }, []);
  const handleExitComplete = useCallback(() => {
    const command = pending.current;
    pending.current = undefined;
    command?.run();
  }, []);

  return (
    <>
      <Dialog.Root open={open} onOpenChange={({ open }) => setOpen(open)} onExitComplete={handleExitComplete}>
        <Dialog.Content placement='start' data-testid='command-menu'>
          <Dialog.Body>
            <SearchList.Root onSearch={setQuery} debounceMs={0} resetSelectionOnChange>
              <SearchList.Input
                placeholder='Run a command…'
                data-testid='command-input'
                {...{ [Dialog.DIALOG_AUTOFOCUS_ATTRIBUTE]: '' }}
              />
              <SearchList.Viewport classNames='max-h-[24rem]'>
                {shown.length === 0 && <SearchList.Empty />}
                {shown.map((command) => (
                  <SearchList.Item
                    key={command.id}
                    value={command.id}
                    label={command.label}
                    icon={command.icon}
                    suffix={command.shortcut}
                    onSelect={() => handleRun(command)}
                  />
                ))}
              </SearchList.Viewport>
            </SearchList.Root>
          </Dialog.Body>
        </Dialog.Content>
      </Dialog.Root>
      {draft && <IssueDialog draft={draft} onClose={() => setDraft(undefined)} />}
    </>
  );
};

type Filing =
  | { readonly phase: 'editing' }
  | { readonly phase: 'sending' }
  | { readonly phase: 'filed'; readonly id: string; readonly screenshot?: string }
  | { readonly phase: 'failed'; readonly message: string };

const IssueDialog = ({ draft, onClose }: { draft: Draft; onClose: () => void }) => {
  const [text, setText] = useState('');
  const [filing, setFiling] = useState<Filing>({ phase: 'editing' });

  const submit = useCallback(async () => {
    if (text.trim() === '') {
      return;
    }
    setFiling({ phase: 'sending' });
    try {
      // Two frames let "Filing…" paint before the capture holds the main thread.
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      const screenshot = await captureScreenshot();
      const issue = await api.submitIssue({
        text: text.trim(),
        state: JSON.stringify(draft.state),
        metadata: JSON.stringify(draft.metadata),
        screenshot,
      });
      setFiling({ phase: 'filed', id: issue.id, screenshot });
    } catch (error) {
      setFiling({ phase: 'failed', message: error instanceof Error ? error.message : String(error) });
    }
  }, [text, draft]);

  return (
    <Dialog.Root open onOpenChange={({ open }) => !open && onClose()}>
      <Dialog.Content data-testid='issue-dialog'>
        <Dialog.Header>
          <Dialog.Title>{filing.phase === 'filed' ? `Filed ${filing.id}` : 'Submit issue'}</Dialog.Title>
        </Dialog.Header>
        <Dialog.Body classNames='flex flex-col gap-2'>
          {filing.phase === 'filed' ? (
            <>
              <p className='text-sm' data-testid='issue-filed'>
                Recorded as <span className='font-mono'>{filing.id}</span>, with{' '}
                {filing.screenshot ? 'a screenshot' : 'no screenshot (the page could not be captured)'} and the page's
                state. Read it with <span className='font-mono'>code-index issue show {filing.id}</span>.
              </p>
              {filing.screenshot && (
                <img
                  src={filing.screenshot}
                  alt='The page as filed'
                  className='border-separator max-h-48 rounded border object-contain object-left'
                  data-testid='issue-screenshot'
                />
              )}
            </>
          ) : (
            <>
              <Input.Textarea
                value={text}
                onChange={(event) => setText(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                    event.preventDefault();
                    void submit();
                  }
                }}
                placeholder='What happened, and what did you expect?'
                rows={5}
                disabled={filing.phase === 'sending'}
                data-testid='issue-text'
                {...{ [Dialog.DIALOG_AUTOFOCUS_ATTRIBUTE]: '' }}
              />
              <p className='text-fg-muted text-xs'>The page behind this form is photographed when you submit.</p>
              {filing.phase === 'failed' && (
                <p className='text-error-text text-xs' role='alert'>
                  {filing.message}
                </p>
              )}
            </>
          )}
        </Dialog.Body>
        <Dialog.Footer>
          {filing.phase === 'filed' ? (
            <Button.Root onClick={onClose} data-testid='issue-close'>
              Close
            </Button.Root>
          ) : (
            <>
              <Button.Root variant='ghost' onClick={onClose}>
                Cancel
              </Button.Root>
              <Button.Root
                variant='primary'
                onClick={() => void submit()}
                disabled={text.trim() === '' || filing.phase === 'sending'}
                data-testid='issue-submit'
              >
                {filing.phase === 'sending' ? 'Filing…' : 'Submit ⌘↵'}
              </Button.Root>
            </>
          )}
        </Dialog.Footer>
      </Dialog.Content>
    </Dialog.Root>
  );
};

const subscribeToDocumentClass = (onChange: () => void) => {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ['class'] });
  return () => observer.disconnect();
};

export const CommandMenuIsland = () => {
  const themeMode = useSyncExternalStore(subscribeToDocumentClass, () =>
    document.documentElement.classList.contains('dark') ? ('dark' as const) : ('light' as const),
  );
  return (
    <I18nProvider locale='en-US'>
      <Theme.Provider
        tx={Theme.defaultTx}
        themeMode={themeMode}
        resourceExtensions={[...translations, ...searchTranslations]}
      >
        <CommandMenu />
      </Theme.Provider>
    </I18nProvider>
  );
};
