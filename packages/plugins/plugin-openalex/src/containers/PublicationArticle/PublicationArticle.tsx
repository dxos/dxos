//
// Copyright 2026 DXOS.org
//

import React, { useEffect, useState } from 'react';

import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as ObjectCard from '@dxos/app-toolkit/ObjectCard';
import { proxyFetchLegacy } from '@dxos/edge-client';
import { Preview } from '@dxos/plugin-file/components';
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

/** The PDF of a publication that can be read for free. */
export const PublicationArticle = ({ role, subject, attendableId }: PublicationArticleProps) => {
  const { t } = Hooks.useTranslation(OpenAlexNamespace.key);
  const loaded = usePdf(subject.pdf);

  return (
    // No `dx-document`: a PDF uses the full width of the plank.
    <Panel.Root role={role}>
      {loaded?.url ? (
        <Preview.Root type={PDF} url={loaded.url} name={`${subject.title}.pdf`} attendableId={attendableId}>
          <Panel.Header>
            <Preview.Toolbar />
          </Panel.Header>
          <Panel.Body asChild>
            <Preview.Content />
          </Panel.Body>
        </Preview.Root>
      ) : (
        // With no PDF to draw, the record is shown, and the PDF's state is one section of it.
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
                <p className='text-description' role={loaded ? 'alert' : 'status'}>
                  {loaded ? (
                    <a className='underline' href={subject.pdf} target='_blank' rel='noreferrer'>
                      {t('pdf-failed.message')}
                    </a>
                  ) : (
                    t('pdf-loading.message')
                  )}
                </p>
              </Flex>
            </ScrollArea.Viewport>
          </ScrollArea.Root>
        </Panel.Body>
      )}
    </Panel.Root>
  );
};

PublicationArticle.displayName = 'PublicationArticle';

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
  const direct = await fetch(target, { signal }).then(toPdf, () => undefined);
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
