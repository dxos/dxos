//
// Copyright 2026 DXOS.org
//

import React, { useRef, useState } from 'react';

import { type Artifact, type Stage } from '@dxos/qa';
import * as Button from '@dxos/react-ui/Button';
import * as Icon from '@dxos/react-ui/Icon';
import * as Layout from '@dxos/react-ui/Layout';
import * as Listbox from '@dxos/react-ui/Listbox';
import * as Media from '@dxos/react-ui/Media';
import { useTranslation } from '@dxos/react-ui/Theme';
import * as Typography from '@dxos/react-ui/Typography';

import { formatValue } from '#model';

import { QaNamespace } from '../../namespace.ts';
import { formatOffset } from './detail.ts';

const ICONS: Record<Artifact['kind'], string> = {
  video: 'ph--film-strip--regular',
  screenshot: 'ph--image--regular',
  trace: 'ph--path--regular',
  profile: 'ph--flame--regular',
  log: 'ph--text-align-left--regular',
  autocue: 'ph--play-circle--regular',
  other: 'ph--file--regular',
};

/** In pixels; three stand beside each other in the panel. */
const PICTURE_WIDTH = { min: 128 };

type Chapter = { name: string; offsetMs: number };

type RecordingProps = { name: string; url: string; chapters: readonly Chapter[] };

/** A native element rather than `Media.Player`, which gives no way to seek. */
const Recording = ({ name, url, chapters }: RecordingProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [timeMs, setTimeMs] = useState(0);
  const [failedUrl, setFailedUrl] = useState<string>();
  const current = chapters.findLast(({ offsetMs }) => offsetMs <= timeMs);

  if (failedUrl === url) {
    return (
      <p role='alert' className='text-sm text-fg-muted'>
        {t('detail.video-error.message')}
      </p>
    );
  }
  return (
    <Layout.Flex column gap='xs'>
      <video
        ref={videoRef}
        src={url}
        controls
        preload='metadata'
        aria-label={name}
        className='w-full max-h-96 rounded-sm bg-group-surface'
        onTimeUpdate={({ currentTarget }) => setTimeMs(currentTarget.currentTime * 1000)}
        onError={() => setFailedUrl(url)}
      />
      {chapters.length > 0 && (
        <Layout.Flex wrap gap='xs' role='group' aria-label={t('detail.chapters.label')}>
          {chapters.map((chapter) => (
            <Button.Root
              key={chapter.name}
              size='sm'
              variant={chapter === current ? 'default' : 'ghost'}
              aria-current={chapter === current ? 'true' : undefined}
              onClick={() => {
                if (videoRef.current) {
                  videoRef.current.currentTime = chapter.offsetMs / 1000;
                  setTimeMs(chapter.offsetMs);
                }
              }}
            >
              <span className='tabular-nums text-fg-muted'>{formatOffset(chapter.offsetMs)}</span>
              <span>{chapter.name}</span>
            </Button.Root>
          ))}
        </Layout.Flex>
      )}
    </Layout.Flex>
  );
};

export type ArtifactsProps = { artifacts: readonly Artifact[]; stages?: readonly Stage[] };

export const Artifacts = ({ artifacts, stages = [] }: ArtifactsProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const chapters = stages.flatMap(({ name, offsetMs }) => (offsetMs === undefined ? [] : [{ name, offsetMs }]));
  const linked = artifacts.flatMap((artifact) => (artifact.url ? [{ ...artifact, url: artifact.url }] : []));
  const videos = linked.filter(({ kind }) => kind === 'video');
  const screenshots = linked.filter(({ kind }) => kind === 'screenshot');
  const pictures = screenshots.map(({ sha256, name, stage }) => ({ value: sha256, label: stage ?? name }));
  const files = artifacts.filter(({ kind, url }) => !url || (kind !== 'video' && kind !== 'screenshot'));
  const items = files.map(({ name }, index) => ({ value: String(index), label: name }));
  return (
    <Layout.Flex column gap='md'>
      {videos.map(({ sha256, name, url }) => (
        <Recording key={sha256} name={name} url={url} chapters={chapters} />
      ))}
      {screenshots.length > 0 && (
        <Layout.Container gutter='none'>
          <Listbox.Root items={pictures} selectionMode='none' tileWidth={PICTURE_WIDTH}>
            <Listbox.Content aria-label={t('detail.screenshots.label')}>
              {screenshots.map(({ sha256, name, stage, url }, index) => (
                <Listbox.Item key={sha256} item={pictures[index]}>
                  <a href={url} target='_blank' rel='noreferrer' className='min-w-0 text-xs text-fg-muted'>
                    <Media.Image src={url} alt={name} fit='contain' />
                    <span className='block truncate pt-1'>{stage ?? name}</span>
                  </a>
                </Listbox.Item>
              ))}
            </Listbox.Content>
          </Listbox.Root>
        </Layout.Container>
      )}
      {files.length > 0 && (
        <Layout.Container gutter='none'>
          <Listbox.Root items={items} selectionMode='none' columns='1.25rem minmax(0, 1fr) auto auto'>
            <Listbox.Content aria-label={t('detail.artifacts.title')} classNames='gap-x-trim-sm'>
              {files.map(({ name, kind, size, url }, index) => (
                <Listbox.Item key={index} item={items[index]} classNames='text-sm'>
                  <span className='text-fg-muted'>
                    <Icon.Icon icon={ICONS[kind]} size='sm' />
                  </span>
                  <span className='truncate'>{url ? <Typography.Link href={url}>{name}</Typography.Link> : name}</span>
                  <span className='text-fg-muted'>
                    {url ? t(`detail.artifact.${kind}.label`) : t('detail.no-link.message')}
                  </span>
                  <span className='text-end tabular-nums text-fg-muted'>{formatValue(size, { unit: 'bytes' })}</span>
                </Listbox.Item>
              ))}
            </Listbox.Content>
          </Listbox.Root>
        </Layout.Container>
      )}
    </Layout.Flex>
  );
};

Artifacts.displayName = 'Artifacts';
