//
// Copyright 2026 DXOS.org
//

import React, { useCallback, useEffect, useState } from 'react';

import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as ObjectCard from '@dxos/app-toolkit/ObjectCard';
import { proxyFetchLegacy } from '@dxos/edge-client';
import * as Preview from '@dxos/plugin-file/Preview';
import * as Button from '@dxos/react-ui/Button';
import * as Card from '@dxos/react-ui/Card';
import * as Field from '@dxos/react-ui/Field';
import * as Hooks from '@dxos/react-ui/Hooks';
import { Flex } from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';

import { type Publication } from '#types';

import { OpenAlexNamespace } from '../../namespace.ts';

const PDF = 'application/pdf';

export type PublicationArticleProps = AppSurface.ObjectArticleProps<Publication.Publication>;

/** A publication's record, with a way to its PDF: in place where it can be read here, else at its publisher. */
export const PublicationArticle = ({ role, subject, attendableId }: PublicationArticleProps) => {
  const { t } = Hooks.useTranslation(OpenAlexNamespace.key);
  const loaded = usePdf(subject.pdf);
  const [reading, open, close] = useReading();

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

/** The articles that show their PDF, in the order they opened it: each added one entry to the browser's history. */
const readers: (() => void)[] = [];

/** Back leaves the entry of the article that opened its PDF last, so that one alone closes. */
const closeLastReader = () => readers.at(-1)?.();

/**
 * Whether the PDF is shown, with the ways in and out of it. Showing it adds an entry to the browser's history, so that
 * Back returns to the record.
 */
const useReading = (): [reading: boolean, open: () => void, close: () => void] => {
  const [reading, setReading] = useState(false);
  const reader = useCallback(() => setReading(false), []);
  useEffect(() => {
    if (!reading) {
      return;
    }
    readers.push(reader);
    if (readers.length === 1) {
      window.addEventListener('popstate', closeLastReader);
    }
    return () => {
      readers.splice(0, readers.length, ...readers.filter((other) => other !== reader));
      if (readers.length === 0) {
        window.removeEventListener('popstate', closeLastReader);
      }
    };
  }, [reading, reader]);
  const open = useCallback(() => {
    window.history.pushState(window.history.state, '', window.location.href);
    setReading(true);
  }, []);
  const close = useCallback(() => {
    // Back closes the last reader, which this one becomes.
    readers.splice(0, readers.length, ...readers.filter((other) => other !== reader), reader);
    window.history.back();
  }, [reader]);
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
