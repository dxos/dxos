//
// Copyright 2026 DXOS.org
//

import React, { type PropsWithChildren, type ReactNode, useId } from 'react';

import * as Layout from '@dxos/react-ui/Layout';

export type SectionProps = PropsWithChildren<{ title: string; aside?: ReactNode }>;

export const Section = ({ title, aside, children }: SectionProps) => {
  const id = useId();
  return (
    <Layout.Flex asChild column gap='xs' classNames='min-w-0'>
      <section aria-labelledby={id}>
        <Layout.Flex gap='sm' align='center' justify='between' classNames='min-h-8'>
          <h3 id={id} className='text-sm font-semibold truncate'>
            {title}
          </h3>
          {aside}
        </Layout.Flex>
        {children}
      </section>
    </Layout.Flex>
  );
};

Section.displayName = 'Section';
