//
// Copyright 2026 DXOS.org
//

import React, { type ReactNode, useState } from 'react';

import { Mosaic, type MosaicStackTileComponent, type MosaicTileProps } from '@dxos/react-ui-mosaic';
import * as Card from '@dxos/react-ui/Card';
import * as DragHandle from '@dxos/react-ui/DragHandle';
import * as Focus from '@dxos/react-ui/Focus';
import * as Layout from '@dxos/react-ui/Layout';
import * as Tag from '@dxos/react-ui/Tag';
import * as Util from '@dxos/react-ui/Util';

import { type Company } from './ShowcaseProvider.tsx';

export type CompanyCardProps = {
  company: Company;
  /** Fills the card's start rail, as a drag handle does. */
  handle?: ReactNode;
  /** Leaves out the stage, where the container already says it. */
  hideStatus?: boolean;
};

/** The card every tiled container shows; the slotted props and ref come from the tile around it. */
export const CompanyCard = Util.composable<HTMLDivElement, CompanyCardProps>(
  ({ company: { name, description, statusTitle, hue, people }, handle, hideStatus, ...props }, forwardedRef) => (
    <Card.Root {...Util.composableProps(props, { classNames: 'dx-current dx-hover' })} grid ref={forwardedRef}>
      <Card.Header>
        {handle ?? <Layout.Block />}
        <Card.Title>{name}</Card.Title>
      </Card.Header>
      <Card.Body>
        <Card.Description>{description}</Card.Description>
      </Card.Body>
      <Card.Row icon='ph--users--regular'>
        <Card.Text>{people.map(({ name }) => name).join(', ')}</Card.Text>
      </Card.Row>
      {!hideStatus && (
        <Card.Row icon='ph--flag--regular'>
          <Layout.Flex>
            <Tag.Tag hue={hue}>{statusTitle}</Tag.Tag>
          </Layout.Flex>
        </Card.Row>
      )}
    </Card.Root>
  ),
);

CompanyCard.displayName = 'CompanyCard';

type TileProps = MosaicTileProps<Company> & Pick<CompanyCardProps, 'hideStatus'>;

const Tile = ({ hideStatus, ...props }: TileProps) => {
  // State rather than a ref: the tile must render again once the handle exists.
  const [dragHandle, setDragHandle] = useState<HTMLButtonElement | null>(null);
  return (
    <Mosaic.Tile {...props} asChild dragHandle={dragHandle}>
      <Focus.Item asChild selected={props.binding?.['aria-selected']}>
        <CompanyCard
          company={props.data}
          hideStatus={hideStatus}
          handle={<DragHandle.DragHandle ref={setDragHandle} />}
        />
      </Focus.Item>
    </Mosaic.Tile>
  );
};

/** A company in a stack. */
export const CompanyTile: MosaicStackTileComponent<Company> = (props) => <Tile {...props} />;

/** A company in a board column, whose heading is the stage. */
export const CompanyBoardTile: MosaicStackTileComponent<Company> = (props) => <Tile {...props} hideStatus />;
