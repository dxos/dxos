//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Card from '@dxos/react-ui/Card';
import * as Layout from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import * as Typography from '@dxos/react-ui/Typography';

import {
  type Artifact,
  type ClipArtifact,
  type ItineraryArtifact,
  type ServiceView,
  type TableArtifact,
} from '../types.ts';

export type ArtifactPanelProps = {
  artifacts: readonly Artifact[];
  services: readonly ServiceView[];
};

/** What the session produced: clips, the itinerary and data tables, newest first. */
export const ArtifactPanel = ({ artifacts, services }: ArtifactPanelProps) => {
  const sourceOf = (key?: string) => services.find((service) => service.key === key)?.title;
  return (
    <Panel.Root data-testid='artifacts'>
      <Panel.Header>
        <Toolbar.Root>
          <Toolbar.Text>Artifacts</Toolbar.Text>
        </Toolbar.Root>
      </Panel.Header>
      <Panel.Body asChild>
        <ScrollArea.Root orientation='vertical'>
          <ScrollArea.Viewport>
            <Layout.Flex column gap='sm' classNames='p-2'>
              {artifacts.length === 0 && <Typography.Text tone='muted'>Nothing yet.</Typography.Text>}
              {[...artifacts].reverse().map((artifact) => {
                switch (artifact.kind) {
                  case 'clip':
                    return <ClipCard key={artifact.id} artifact={artifact} source={sourceOf(artifact.serviceKey)} />;
                  case 'itinerary':
                    return <ItineraryCard key={artifact.id} artifact={artifact} />;
                  case 'table':
                    return <TableCard key={artifact.id} artifact={artifact} source={sourceOf(artifact.serviceKey)} />;
                }
              })}
            </Layout.Flex>
          </ScrollArea.Viewport>
        </ScrollArea.Root>
      </Panel.Body>
    </Panel.Root>
  );
};

const ClipCard = ({ artifact, source }: { artifact: ClipArtifact; source?: string }) => (
  <Card.Root data-testid={`artifact-${artifact.id}`}>
    <Card.Poster>
      <video
        className='w-full aspect-video object-cover'
        poster={artifact.poster}
        src={artifact.src}
        controls={artifact.src !== undefined}
        muted
        loop
        playsInline
        aria-label={artifact.title}
      />
    </Card.Poster>
    <Card.Row
      icon='ph--film-strip--regular'
      trailing={
        <Typography.Text tone='muted' mono>
          {artifact.seconds.toFixed(1)} s
        </Typography.Text>
      }
    >
      <Typography.Text truncate>{artifact.title}</Typography.Text>
    </Card.Row>
    <Card.Row>
      <Typography.Text tone='muted' classNames='text-sm'>
        {artifact.width}×{artifact.height}
        {source && ` · ${source}`}
      </Typography.Text>
    </Card.Row>
  </Card.Root>
);

const ItineraryCard = ({ artifact }: { artifact: ItineraryArtifact }) => (
  <Card.Root data-testid={`artifact-${artifact.id}`}>
    <Card.Row icon='ph--map-trifold--regular'>
      <Typography.Text truncate>{artifact.title}</Typography.Text>
    </Card.Row>
    {artifact.days.map((day) => (
      <Card.Section key={day.label} title={`${day.label} · ${day.weather}`}>
        {day.items.map((item) => (
          <Card.Row key={item} icon='ph--map-pin--regular'>
            <Typography.Text classNames='text-sm'>{item}</Typography.Text>
          </Card.Row>
        ))}
      </Card.Section>
    ))}
    <Card.Row>
      <Typography.Text tone='muted' classNames='text-sm whitespace-normal'>
        {artifact.notes.join(' ')}
      </Typography.Text>
    </Card.Row>
  </Card.Root>
);

const TableCard = ({ artifact, source }: { artifact: TableArtifact; source?: string }) => (
  <Card.Root data-testid={`artifact-${artifact.id}`}>
    <Card.Row icon='ph--table--regular' trailing={source && <Typography.Text tone='muted'>{source}</Typography.Text>}>
      <Typography.Text truncate>{artifact.title}</Typography.Text>
    </Card.Row>
    <table className='w-full text-sm'>
      <thead>
        <tr className='border-b border-separator text-fg-muted'>
          {artifact.columns.map((column) => (
            <th key={column} className='px-1 py-0.5 text-start font-normal'>
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {artifact.rows.map((row) => (
          <tr key={row.join('|')} className='border-b border-separator-subtle last:border-b-0'>
            {row.map((cell, index) => (
              <td key={index} className='px-1 py-0.5'>
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  </Card.Root>
);
