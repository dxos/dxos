//
// Copyright 2026 DXOS.org
//

import React, { type PropsWithChildren, type ReactNode } from 'react';

import * as Icon from '@dxos/react-ui/Icon';
import * as Layout from '@dxos/react-ui/Layout';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Tag from '@dxos/react-ui/Tag';
import * as Typography from '@dxos/react-ui/Typography';
import * as Util from '@dxos/react-ui/Util';
import { getStyles, mx } from '@dxos/ui-theme';

//
// Root
//

type DetailRootProps = PropsWithChildren<{
  /** Narrower gutters, for a phone or a side pane. */
  compact?: boolean;
}>;

/**
 * The scrolling page of one catalog entry (a plugin, a service): a 3-column grid of
 * [icon | content | trailing gutter], so every section lines up under the title.
 */
const DetailRoot = Util.composable<HTMLDivElement, DetailRootProps>(({ compact, children, ...props }, forwardedRef) => (
  <ScrollArea.Root {...Util.composableProps(props)} orientation='vertical' ref={forwardedRef}>
    <ScrollArea.Viewport>
      {/*
       * Sections occupy `col-start-2 col-span-2` so they stretch from the centre column to the trailing edge; a
       * carousel flattens into the grid so its previous and next controls land in the gutters.
       */}
      <Layout.Grid
        cols={compact ? ['2.5rem', 'minmax(0, 1fr)', '2.5rem'] : ['4rem', 'minmax(0, 1fr)', '4rem']}
        align='start'
        classNames='dx-document gap-x-4 p-4'
      >
        {children}
      </Layout.Grid>
    </ScrollArea.Viewport>
  </ScrollArea.Root>
));

DetailRoot.displayName = 'Detail.Root';

//
// Header
//

type DetailHeaderProps = {
  icon: string;
  /** A palette hue for the icon's tile. */
  hue?: string;
  title: ReactNode;
  /** Beside the title, e.g. a failure badge. */
  badge?: ReactNode;
  /** Trailing control, level with the title. */
  action?: ReactNode;
  /** Under the title, e.g. the entry's key and author. */
  subtitle?: ReactNode;
  compact?: boolean;
};

const DetailHeader = ({ icon, hue = 'neutral', title, badge, action, subtitle, compact }: DetailHeaderProps) => {
  const styles = getStyles(hue);
  return (
    <>
      <Icon.Icon
        classNames={mx('row-start-1 p-1 rounded-md', compact ? 'size-8' : 'size-14', styles.bg, styles.fg)}
        icon={icon}
      />
      <Layout.Grid cols={['fill', 'min']} classNames='row-start-1 col-start-2 col-span-2 gap-x-3 w-full pt-1'>
        <Layout.Flex align='center' gap='sm' classNames='min-w-0'>
          <h2 className='text-xl truncate'>{title}</h2>
          {badge}
        </Layout.Flex>
        {action ?? <span />}
        {subtitle && (
          <Layout.Flex align='center' gap='xs' wrap classNames='pt-0.5 text-sm text-fg-muted'>
            {subtitle}
          </Layout.Flex>
        )}
      </Layout.Grid>
    </>
  );
};

DetailHeader.displayName = 'Detail.Header';

//
// Section
//

type DetailSectionProps = Util.ThemedClassName<PropsWithChildren<{ title: string }>>;

const DetailSection = ({ title, classNames, children }: DetailSectionProps) => (
  <>
    <h2 className='col-start-2 col-span-2 pt-6 pb-2 uppercase text-sm font-medium text-fg-subtle'>{title}</h2>
    <Layout.Flex column gap='sm' classNames={['col-start-2', classNames]}>
      {children}
    </Layout.Flex>
  </>
);

DetailSection.displayName = 'Detail.Section';

//
// Link
//

/** A link out of the app, marked as one. */
const DetailLink = ({ href, children }: PropsWithChildren<{ href: string }>) => (
  <Typography.Link href={href} classNames='text-sm text-fg-muted'>
    {children}
    <Icon.Icon icon='ph--arrow-square-out--regular' size='xs' classNames='ml-1 inline-block align-[-0.125em]' />
  </Typography.Link>
);

DetailLink.displayName = 'Detail.Link';

//
// Chip
//

type DetailChipProps = {
  id: string;
  name: string;
  onClick?: (id: string) => void;
};

/** A named reference, a button when it navigates. */
const DetailChip = ({ id, name, onClick }: DetailChipProps) => (
  <Tag.Tag title={id} onClick={onClick ? () => onClick(id) : undefined} classNames='dx-hover'>
    {name}
  </Tag.Tag>
);

DetailChip.displayName = 'Detail.Chip';

/** The layout of a catalog entry's page, shared by the plugin and service details. */
export const Detail = {
  Root: DetailRoot,
  Header: DetailHeader,
  Section: DetailSection,
  Link: DetailLink,
  Chip: DetailChip,
};

export type { DetailChipProps, DetailHeaderProps, DetailRootProps, DetailSectionProps };
