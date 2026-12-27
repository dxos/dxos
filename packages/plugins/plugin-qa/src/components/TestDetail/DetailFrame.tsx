//
// Copyright 2026 DXOS.org
//

import React, { type PropsWithChildren, type ReactNode } from 'react';

import * as Button from '@dxos/react-ui/Button';
import * as Layout from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import { useTranslation } from '@dxos/react-ui/Theme';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import { QaNamespace } from '../../namespace.ts';

export type DetailFrameProps = PropsWithChildren<{ heading?: string; actions?: ReactNode; onClose?: () => void }>;

/** The panel around the detail, the same while it loads, so closing it never waits for the service. */
export const DetailFrame = ({ heading, actions, onClose, children }: DetailFrameProps) => {
  const { t } = useTranslation(QaNamespace.key);
  return (
    <Panel.Root>
      <Panel.Header>
        <Toolbar.Root>
          <Toolbar.Text classNames='grow truncate'>{heading}</Toolbar.Text>
          {actions}
          {onClose && (
            <Button.Root
              iconOnly
              variant='ghost'
              icon='ph--x--regular'
              label={t('detail.close.label')}
              onClick={onClose}
            />
          )}
        </Toolbar.Root>
      </Panel.Header>
      <Panel.Body asChild>
        <ScrollArea.Root>
          <ScrollArea.Viewport>
            <Layout.Flex column gap='lg' classNames='p-4'>
              {children}
            </Layout.Flex>
          </ScrollArea.Viewport>
        </ScrollArea.Root>
      </Panel.Body>
    </Panel.Root>
  );
};

DetailFrame.displayName = 'DetailFrame';
