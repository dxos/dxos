//
// Copyright 2026 DXOS.org
//

import React, { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { I18nProvider } from 'react-aria-components';

import { SearchList } from '@dxos/react-ui-search';
import { translations as searchTranslations } from '@dxos/react-ui-search/translations';
import * as Button from '@dxos/react-ui/Button';
import * as Dialog from '@dxos/react-ui/Dialog';
import * as Input from '@dxos/react-ui/Input';
import * as Theme from '@dxos/react-ui/Theme';
import { translations } from '@dxos/react-ui/translations';

import { api } from '../client.ts';
import { type Command, captureState, listCommands, registerCommands, subscribeCommands } from '../commands.ts';

/**
 * Cmd+Shift+P: every command the mounted parts registered, filtered as you type. It owns one command of
 * its own, "Submit report", which photographs the page before the form opens, so the report shows
 * what was on screen rather than the form.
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

/** Waits out the menu's close, so the screenshot shows the page and not the menu fading. */
const afterClose = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 150))));

const TRANSPARENT_PIXEL = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';

/** The page as a JPEG `data:` URL; undefined when the capture fails, which files the report without one. */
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
      // An image that cannot load rejects the whole capture, and CodeMirror keeps a src-less `<img>` in every editor.
      filter: (node) => !(node instanceof HTMLImageElement && !node.getAttribute('src')),
      imagePlaceholder: TRANSPARENT_PIXEL,
    });
  } catch (error) {
    console.warn('Screenshot failed', error);
    return undefined;
  }
};

/** Where the report was filed from, beyond what the parts say of themselves. */
const pageMetadata = () => ({
  url: window.location.href,
  time: new Date().toISOString(),
  timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  userAgent: navigator.userAgent,
  viewport: { width: window.innerWidth, height: window.innerHeight, devicePixelRatio: window.devicePixelRatio },
  theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light',
});

type Draft = {
  readonly screenshot?: string;
  readonly state: Record<string, unknown>;
  readonly metadata: Record<string, unknown>;
};

const CommandMenu = () => {
  const commands = useSyncExternalStore(subscribeCommands, listCommands);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState<Draft>();

  const startReport = useCallback(async () => {
    await afterClose();
    // State first: the screenshot takes a moment, and the state should describe the same instant as the picture.
    const state = captureState();
    const metadata = pageMetadata();
    setDraft({ state, metadata, screenshot: await captureScreenshot() });
  }, []);

  useEffect(
    () =>
      registerCommands([
        { id: 'report.submit', label: 'Submit report…', icon: 'ph--bug--regular', run: () => void startReport() },
      ]),
    [startReport],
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

  const handleRun = useCallback((command: Command) => {
    setOpen(false);
    command.run();
  }, []);

  return (
    <>
      <Dialog.Root open={open} onOpenChange={({ open }) => setOpen(open)}>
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
      {draft && <ReportDialog draft={draft} onClose={() => setDraft(undefined)} />}
    </>
  );
};

type Filing =
  | { readonly phase: 'editing' }
  | { readonly phase: 'sending' }
  | { readonly phase: 'filed'; readonly id: string }
  | { readonly phase: 'failed'; readonly message: string };

const ReportDialog = ({ draft, onClose }: { draft: Draft; onClose: () => void }) => {
  const [text, setText] = useState('');
  const [filing, setFiling] = useState<Filing>({ phase: 'editing' });

  const submit = useCallback(async () => {
    if (text.trim() === '') {
      return;
    }
    setFiling({ phase: 'sending' });
    try {
      const report = await api.submitReport({
        text: text.trim(),
        state: JSON.stringify(draft.state),
        metadata: JSON.stringify(draft.metadata),
        screenshot: draft.screenshot,
      });
      setFiling({ phase: 'filed', id: report.id });
    } catch (error) {
      setFiling({ phase: 'failed', message: error instanceof Error ? error.message : String(error) });
    }
  }, [text, draft]);

  return (
    <Dialog.Root open onOpenChange={({ open }) => !open && onClose()}>
      <Dialog.Content data-testid='report-dialog'>
        <Dialog.Header>
          <Dialog.Title>{filing.phase === 'filed' ? `Filed ${filing.id}` : 'Submit report'}</Dialog.Title>
        </Dialog.Header>
        <Dialog.Body classNames='flex flex-col gap-2'>
          {filing.phase === 'filed' ? (
            <p className='text-sm' data-testid='report-filed'>
              Recorded as <span className='font-mono'>{filing.id}</span>, with a screenshot and the page's state. Read
              it with <span className='font-mono'>code-index report show {filing.id}</span>.
            </p>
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
                data-testid='report-text'
                {...{ [Dialog.DIALOG_AUTOFOCUS_ATTRIBUTE]: '' }}
              />
              {draft.screenshot ? (
                <img
                  src={draft.screenshot}
                  alt='The page when the report was started'
                  className='border-separator max-h-48 rounded border object-contain object-left'
                  data-testid='report-screenshot'
                />
              ) : (
                <p className='text-fg-muted text-xs'>No screenshot: the page could not be captured.</p>
              )}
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
            <Button.Root onClick={onClose} data-testid='report-close'>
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
                data-testid='report-submit'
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
