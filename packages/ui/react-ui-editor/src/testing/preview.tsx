//
// Copyright 2026 DXOS.org
//

import React, { type PropsWithChildren, useEffect, useState } from 'react';

import { random } from '@dxos/random';
import * as Card from '@dxos/react-ui/Card';
import * as Icon from '@dxos/react-ui/Icon';
import * as Layout from '@dxos/react-ui/Layout';
import * as Popover from '@dxos/react-ui/Popover';
import { type PreviewLinkRef, type PreviewLinkTarget } from '@dxos/ui-types';

import { EditorPreviewProvider, useEditorPreview } from '../components/index.ts';

/** The preview card an object link's anchor opens (in Composer, the preview plugin's card). */
export const PreviewCard = () => {
  const { target } = useEditorPreview('PreviewCard');
  if (!target) {
    return null;
  }

  return (
    <Popover.Content
      data-testid='preview-card'
      classNames={[
        'origin-(--transform-origin)',
        'data-[state=open]:animate-popover-in',
        'data-[state=closed]:animate-popover-out',
      ]}
    >
      <Popover.Body>
        <Card.Root grid border={false} classNames='dx-card-popover'>
          <Card.Header>
            <Layout.Block>
              <Icon.Icon icon='ph--file-text--regular' />
            </Layout.Block>
            <Card.Title>{target.label}</Card.Title>
            <Popover.CloseTrigger asChild>
              <Card.Action system='close' />
            </Popover.CloseTrigger>
          </Card.Header>
          <Card.Row>
            <Card.Text variant='muted'>{target.label}</Card.Text>
          </Card.Row>
        </Card.Root>
      </Popover.Body>
    </Popover.Content>
  );
};

/** Stands in for the app's preview lookup: an object link gets its label back. */
const handleLookup = async ({ label }: PreviewLinkRef): Promise<PreviewLinkTarget> => ({ label });

/** Answers object link anchors with a `PreviewCard`, as the app's preview plugin does. */
export const PreviewProvider = ({ children }: PropsWithChildren) => (
  <EditorPreviewProvider onLookup={handleLookup}>
    {children}
    <PreviewCard />
  </EditorPreviewProvider>
);

export type PreviewBlockCardProps = {
  /** The object's URL (`echo:///…`). */
  eid: string;
  label: string;
};

/** Stands in for an embedded object's surface: a card with its label and some text seeded by its URL. */
export const PreviewBlockCard = ({ eid, label }: PreviewBlockCardProps) => {
  const [text, setText] = useState<string>();
  useEffect(() => {
    random.seed(eid.split('').reduce((acc: number, char: string) => acc + char.charCodeAt(0), 1));
    setText(Array.from({ length: 2 }, () => random.lorem.paragraphs()).join('\n\n'));
  }, [eid]);

  return (
    <Card.Root grid data-testid='preview-block-card'>
      <Card.Header>
        <Layout.Block>
          <Icon.Icon icon='ph--arrow-square-up--regular' />
        </Layout.Block>
        <Card.Title>{label}</Card.Title>
      </Card.Header>
      {text && (
        <Card.Row>
          <Card.Text variant='muted'>{text}</Card.Text>
        </Card.Row>
      )}
    </Card.Root>
  );
};
