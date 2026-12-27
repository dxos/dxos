//
// Copyright 2026 DXOS.org
//

import React, { type ReactNode } from 'react';

import * as Card from '@dxos/react-ui/Card';
import * as Icon from '@dxos/react-ui/Icon';
import * as Layout from '@dxos/react-ui/Layout';
import * as Tag from '@dxos/react-ui/Tag';
import * as Util from '@dxos/react-ui/Util';

import { type CardData, type ColumnKind, KINDS } from './cards.ts';

type FormProps = {
  card: CardData;
  /** Fills the leading cell, as a drag handle does. */
  handle?: ReactNode;
};

/** A card in a line of text. */
export const CardChip = Util.composable<HTMLElement, Pick<FormProps, 'card'>>(
  ({ card: { kind, title }, ...props }, forwardedRef) => (
    <Tag.Tag
      {...Util.composableProps(props, { classNames: 'inline-flex items-center gap-1 align-baseline' })}
      hue={KINDS[kind].hue}
      data-form='chip'
      ref={forwardedRef}
    >
      <Icon.Icon icon={KINDS[kind].icon} />
      {/* The chip stands on the line by its text, where it would by its first item, the icon. */}
      <span className='self-baseline'>{title}</span>
    </Tag.Tag>
  ),
);

CardChip.displayName = 'CardChip';

/** A card as one line of a list. */
export const CardRow = Util.composable<HTMLDivElement, FormProps>(
  ({ card: { kind, title }, handle, ...props }, forwardedRef) => (
    <Card.Root {...Util.composableProps(props, { classNames: 'dx-hover' })} grid data-form='row' ref={forwardedRef}>
      <Card.Row leading={handle ?? <Layout.Block />} end={<Icon.Icon icon={KINDS[kind].icon} hue={KINDS[kind].hue} />}>
        <Card.Text truncate>{title}</Card.Text>
      </Card.Row>
    </Card.Root>
  ),
);

CardRow.displayName = 'CardRow';

/** A card in full. */
export const CardFull = Util.composable<HTMLDivElement, FormProps>(
  ({ card: { kind, title, description }, handle, ...props }, forwardedRef) => (
    <Card.Root {...Util.composableProps(props, { classNames: 'dx-hover' })} grid data-form='card' ref={forwardedRef}>
      <Card.Header>
        {handle ?? <Layout.Block />}
        <Card.Title truncate>{title}</Card.Title>
      </Card.Header>
      <Card.Body>
        <Card.Description>{description}</Card.Description>
      </Card.Body>
      <Card.Row icon={KINDS[kind].icon}>
        <Layout.Flex>
          <Tag.Tag hue={KINDS[kind].hue}>{KINDS[kind].label}</Tag.Tag>
        </Layout.Flex>
      </Card.Row>
    </Card.Root>
  ),
);

CardFull.displayName = 'CardFull';

/** The form a card takes in each container. */
export const CardForm = ({ card, column, handle }: FormProps & { column: ColumnKind }) => {
  switch (column) {
    case 'editor':
      return <CardChip card={card} />;
    case 'list':
      return <CardRow card={card} handle={handle} />;
    case 'board':
      return <CardFull card={card} handle={handle} />;
  }
};
