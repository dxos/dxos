//
// Copyright 2026 DXOS.org
//

import React, { type PropsWithChildren } from 'react';

import * as Icon from '@dxos/react-ui/Icon';
import * as Layout from '@dxos/react-ui/Layout';

export type NoticeTone = 'neutral' | 'warning' | 'error';

const PRESENTATION: Record<NoticeTone, { icon: string; border: string; text: string }> = {
  neutral: { icon: 'ph--info--regular', border: 'border-separator', text: 'text-fg-muted' },
  warning: { icon: 'ph--warning--regular', border: 'border-amber-border', text: 'text-amber-text' },
  error: { icon: 'ph--x-circle--regular', border: 'border-red-border', text: 'text-red-text' },
};

export type NoticeProps = PropsWithChildren<{
  tone?: NoticeTone;
  title: string;
  /** Read out as it appears, for something that went wrong while the panel was open. */
  alert?: boolean;
}>;

/** A tinted edge rather than `Banner`'s filled surface, on which a stack trace is hard to read. */
export const Notice = ({ tone = 'neutral', title, alert, children }: NoticeProps) => {
  const { icon, border, text } = PRESENTATION[tone];
  return (
    <Layout.Flex
      column
      align='start'
      gap='sm'
      role={alert ? 'alert' : undefined}
      classNames={`rounded-sm border-s-4 bg-group-surface p-3 text-sm ${border}`}
    >
      <Layout.Flex gap='sm' classNames='font-medium'>
        <span className={`shrink-0 pt-0.5 ${text}`}>
          <Icon.Icon icon={icon} size='sm' />
        </span>
        <p className='wrap-anywhere'>{title}</p>
      </Layout.Flex>
      {children}
    </Layout.Flex>
  );
};

Notice.displayName = 'Notice';
