//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import React, { useCallback, useEffect, useRef, useState } from 'react';

import * as AppHooks from '@dxos/app-framework/Hooks';
import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as ObjectCard from '@dxos/app-toolkit/ObjectCard';
import { proxyFetchLegacy } from '@dxos/edge-client';
import * as Preview from '@dxos/plugin-file/Preview';
import * as OrmCapabilities from '@dxos/plugin-orm/OrmCapabilities';
import * as Button from '@dxos/react-ui/Button';
import * as Card from '@dxos/react-ui/Card';
import * as Field from '@dxos/react-ui/Field';
import * as Hooks from '@dxos/react-ui/Hooks';
import { Flex } from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Typography from '@dxos/react-ui/Typography';

import { type Publication } from '#types';

import { OpenAlexNamespace } from '../../namespace.ts';

const PDF = 'application/pdf';

export type PublicationArticleProps = AppSurface.ObjectArticleProps<Publication.Publication>;

/** A publication's record, with a way to its PDF: in place where it can be read here, else at its publisher. */
export const PublicationArticle = ({ role, subject, attendableId }: PublicationArticleProps) => {
  const { t } = Hooks.useTranslation(OpenAlexNamespace.key);
  const loaded = usePdf(subject.pdf);
  const [reading, open, close] = useReading();
  const abstract = useAbstract(subject);

  return (
    // No `dx-document`: a PDF uses the full width of the plank.
    <Panel.Root role={role}>
      {reading && loaded?.url ? (
        <Preview.Root
          type={PDF}
          url={loaded.url}
          name={`${subject.title ?? subject.id}.pdf`}
          attendableId={attendableId}
        >
          <Panel.Header>
            <Preview.Toolbar>
              <Button.Root iconOnly icon='ph--arrow-left--regular' label={t('pdf-close.label')} onClick={close} />
            </Preview.Toolbar>
          </Panel.Header>
          <Panel.Body asChild>
            <Preview.Content />
          </Panel.Body>
        </Preview.Root>
      ) : (
        <Panel.Body asChild>
          <ScrollArea.Root orientation='vertical'>
            <ScrollArea.Viewport classNames='p-4 space-y-4'>
              <ObjectCard.Root>
                <ObjectCard.Header subject={subject} />
                <Card.Body>
                  <Surface.Surface type={AppSurface.CardContent} data={{ subject }} limit={1} />
                  {abstract && (
                    // The parts of a read-only row of the form above, so its label reads as theirs.
                    <Field.Root data-static='' classNames='mt-1'>
                      <Field.Header>
                        <Typography.Text truncate>{t('abstract.label')}</Typography.Text>
                      </Field.Header>
                      <Card.Text>{abstract}</Card.Text>
                    </Field.Root>
                  )}
                </Card.Body>
              </ObjectCard.Root>
              <Flex column gap='form' classNames='dx-card-max-width'>
                <Field.Root>
                  <Field.Label>{t('pdf.label')}</Field.Label>
                </Field.Root>
                {loaded?.url ? (
                  <Button.Root classNames='self-start' icon='ph--file-pdf--regular' onClick={open}>
                    {t('pdf-read.label')}
                  </Button.Root>
                ) : loaded ? (
                  // A publisher that answers only a reader's own browser.
                  <Button.Root
                    classNames='self-start'
                    icon='ph--arrow-square-out--regular'
                    onClick={() => window.open(subject.pdf, '_blank', 'noopener,noreferrer')}
                  >
                    {t('pdf-open.label')}
                  </Button.Root>
                ) : (
                  <p className='text-description' role='status'>
                    {t('pdf-loading.message')}
                  </p>
                )}
              </Flex>
            </ScrollArea.Viewport>
          </ScrollArea.Root>
        </Panel.Body>
      )}
    </Panel.Root>
  );
};

PublicationArticle.displayName = 'PublicationArticle';

/** The abstract, which a list of publications leaves out, so the whole record is asked for here. */
const useAbstract = (subject: Publication.Publication): string | undefined => {
  // A mapped object tells no view that it changed, so the abstract is held here once the record is read.
  const [abstract, setAbstract] = useState(subject.abstract);
  // Absent where no source is mounted, as in a story.
  const [complete] = AppHooks.useCapabilities(OrmCapabilities.Complete);
  useEffect(() => {
    setAbstract(subject.abstract);
    if (!complete) {
      return;
    }
    const fiber = Effect.runFork(
      complete(subject).pipe(
        Effect.tap(() => Effect.sync(() => setAbstract(subject.abstract))),
        Effect.tapError((error) => Effect.logWarning('The whole publication was not read', error)),
        Effect.ignore,
      ),
    );
    return () => {
      Effect.runFork(Fiber.interrupt(fiber));
    };
  }, [subject, complete]);
  return abstract;
};

/** Whether the browser tells its history entries apart, which a reader's place in the history is read from. */
const hasNavigation = (): boolean => 'navigation' in window;

/**
 * Whether the PDF is shown, with the ways in and out of it. Showing it adds an entry to the browser's history, and it
 * is shown at that entry and those after it: Back from the entry returns to the record, and Forward to the PDF. A
 * browser with no Navigation API closes it on any step through the history.
 */
const useReading = (): [reading: boolean, open: () => void, close: () => void] => {
  const [reading, setReading] = useState(false);
  const entry = useRef<string | undefined>(undefined);
  /** Whether an entry of this reader is the current one, in a browser that does not tell entries apart. */
  const pushed = useRef(false);
  useEffect(() => {
    if (!hasNavigation()) {
      // Any step through the history leaves the entry, so it closes the PDF.
      const leave = () => {
        pushed.current = false;
        setReading(false);
      };
      window.addEventListener('popstate', leave);
      return () => window.removeEventListener('popstate', leave);
    }
    const sync = () => {
      const own = navigation.entries().findIndex(({ key }) => key === entry.current);
      setReading(own >= 0 && (navigation.currentEntry?.index ?? -1) >= own);
    };
    navigation.addEventListener('currententrychange', sync);
    return () => navigation.removeEventListener('currententrychange', sync);
  }, []);
  const open = useCallback(() => {
    window.history.pushState(window.history.state, '', window.location.href);
    if (hasNavigation()) {
      entry.current = navigation.currentEntry?.key;
    } else {
      pushed.current = true;
    }
    setReading(true);
  }, []);
  const close = useCallback(() => {
    const entries = hasNavigation() ? navigation.entries() : [];
    const before = entries[entries.findIndex(({ key }) => key === entry.current) - 1];
    if (before) {
      // A traversal the browser refuses, as one another navigation interrupts, still closes the PDF.
      navigation.traverseTo(before.key).committed?.catch(() => setReading(false));
    } else if (pushed.current) {
      window.history.back();
    } else {
      setReading(false);
    }
  }, []);
  return [reading, open, close];
};

/** A local address of the PDF at `address`, or none where it could not be read; undefined while it is read. */
const usePdf = (address: string | undefined): { url?: string } | undefined => {
  const [loaded, setLoaded] = useState<{ url?: string }>();
  useEffect(() => {
    setLoaded(undefined);
    if (!address) {
      setLoaded({});
      return;
    }
    const controller = new AbortController();
    let url: string | undefined;
    void readPdf(address, controller.signal).then(
      (blob) => {
        if (!controller.signal.aborted) {
          url = URL.createObjectURL(blob);
          setLoaded({ url });
        }
      },
      () => !controller.signal.aborted && setLoaded({}),
    );
    return () => {
      controller.abort();
      if (url) {
        URL.revokeObjectURL(url);
      }
    };
  }, [address]);
  return loaded;
};

/** Few publishers let a page of another site read their files, so the proxy reads the ones that do not. */
const readPdf = async (address: string, signal: AbortSignal): Promise<Blob> => {
  const target = new URL(address);
  // A body that cannot be read is tried again through the proxy, as a refused request is.
  const direct = await fetch(target, { signal })
    .then(toPdf)
    .catch((error) => (signal.aborted ? Promise.reject(error) : undefined));
  const blob = direct ?? (await proxyFetchLegacy(target, { signal }).then(toPdf));
  if (!blob) {
    throw new Error('Not a PDF');
  }
  return blob;
};

/** A publisher may answer with a page that asks the reader to sign in. */
const toPdf = async (response: Response): Promise<Blob | undefined> => {
  if (!response.ok) {
    return undefined;
  }
  const blob = await response.blob();
  const head = await blob.slice(0, 5).text();
  return head === '%PDF-' ? new Blob([blob], { type: PDF }) : undefined;
};
