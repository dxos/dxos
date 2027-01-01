//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import React, { type MouseEvent, useMemo } from 'react';

import { Entity } from '@dxos/echo';
import { Listbox } from '@dxos/react-ui-list';
import * as Card from '@dxos/react-ui/Card';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Icon from '@dxos/react-ui/Icon';
import { Block, Grid } from '@dxos/react-ui/Layout';
import * as Menu from '@dxos/react-ui/Menu';
import * as Util from '@dxos/react-ui/Util';
import { osTranslations } from '@dxos/ui-theme';

import { ExplorerNamespace } from '../../namespace.ts';
import { type CardModelOptions, type CardRef, createCardModel, createUntypedCardModel } from './card-model.ts';

/** Marks an object whose type has no icon. */
export const DEFAULT_ICON = 'ph--cube--regular';

/** The name of a field takes a fixed track, so that values line up down a card and from card to card. */
const FIELD_COLUMNS = ['5.5rem', 'fill'] as const;

const RefItem = ({ path, label: name, target, many, count, targetLabel, end }: CardRef) => {
  const { t } = Hooks.useTranslation(ExplorerNamespace.key);
  const label = end ? t(`object-card.${end}.label`) : name;
  return (
    <Listbox.Item id={path} data-testid='object-card.ref' data-path={path}>
      <Listbox.ItemIcon icon={target?.icon ?? DEFAULT_ICON} hue={target?.hue} />
      <Listbox.ItemText title={label}>{label}</Listbox.ItemText>
      {targetLabel && <Listbox.ItemDescription>{targetLabel}</Listbox.ItemDescription>}
      <Card.Text variant='muted'>
        {target?.name ?? t('object-card.any-type.label')}
        {many && ` ${count}`}
      </Card.Text>
      {/* The cell stays without its caret, so the names of the types line up. */}
      <Block>{count > 0 && <Icon.Icon icon='ph--caret-right--regular' />}</Block>
    </Listbox.Item>
  );
};

export type ObjectCardProps = Util.ThemedClassName<
  CardModelOptions & {
    object: Entity.Unknown;
    /** The card is the chosen one of its list. */
    selected?: boolean;
    /** The card is on the path to what is selected elsewhere, so it is marked without the selection's colour. */
    current?: boolean;
    /** The path of the selected ref row, which then carries the selection in place of the card. */
    selectedRef?: string;
    onSelect?: (event: { additive: boolean }) => void;
    /** Also called for the selected row when it is clicked again, so that the owner can clear it. */
    onRefSelect?: (path: string) => void;
    /** Leaves the name of the type out, where the list says it already. */
    hideType?: boolean;
    starred?: boolean;
    /** Puts an entry in the card's menu that sets and clears its star, which the card's owner keeps. */
    onStarredChange?: (starred: boolean) => void;
    /** Puts an entry in the card's menu that opens the object as a place of its own. */
    onOpen?: () => void;
  }
>;

/**
 * An object or a relation drawn from its schema: its label and type, the fields that have a value, and a row for each field that
 * holds a ref or a collection of them, nested ones and the ends of a relation included, which is selected on its own.
 */
export const ObjectCard = Util.composable<HTMLDivElement, Omit<ObjectCardProps, 'classNames'>>(
  (
    {
      object,
      types,
      refLabels,
      selected,
      current,
      selectedRef,
      hideType,
      starred = false,
      onSelect,
      onRefSelect,
      onStarredChange,
      onOpen,
      onClick,
      children: _,
      ...props
    },
    forwardedRef,
  ) => {
    const { t } = Hooks.useTranslation(ExplorerNamespace.key);
    const snapshot = useAtomValue(Entity.atom(object));
    const type = Entity.getType(object);
    const model = useMemo(
      () =>
        type
          ? createCardModel(type, snapshot, { types, refLabels })
          : createUntypedCardModel(Entity.getTypename(snapshot) ?? '', snapshot.id),
      [type, snapshot, types, refLabels],
    );
    const items = useMemo(
      () => model.refs.map(({ path, label, count }) => ({ value: path, label, disabled: count === 0 })),
      [model],
    );
    const handleClick = (event: MouseEvent<HTMLDivElement>) => {
      onClick?.(event);
      onSelect?.({ additive: event.shiftKey || event.metaKey || event.ctrlKey });
    };
    const { icon, hue, name } = model.type;
    const marked = selected || current;
    const neutral = marked && (!selected || selectedRef !== undefined);

    return (
      <Card.Root
        {...Util.composableProps(props, {
          classNames: neutral ? 'border-separator bg-current-surface' : undefined,
        })}
        grid
        size='sm'
        selected={marked}
        onClick={onSelect || onClick ? handleClick : undefined}
        data-testid='object-card'
        data-id={snapshot.id}
        ref={forwardedRef}
      >
        <Card.Header>
          <Block>
            <Icon.Icon icon={icon ?? DEFAULT_ICON} hue={hue} />
          </Block>
          <Card.Title truncate data-testid='object-card.title'>
            {model.label}
          </Card.Title>
          {!hideType && (
            <Card.Text variant='muted' classNames='shrink-0 px-2'>
              {name}
            </Card.Text>
          )}
          {starred && (
            <Block>
              <Icon.Icon icon='ph--star--fill' data-testid='object-card.starred' />
            </Block>
          )}
          {(onOpen || onStarredChange) && (
            <Card.Menu label={t('toolbar-menu.label', { ns: osTranslations })}>
              {onOpen && (
                <Menu.Item
                  item={{ value: 'open', label: t('object-card.open.label'), icon: 'ph--arrow-square-out--regular' }}
                  data-testid='object-card.open'
                  onClick={onOpen}
                />
              )}
              {onStarredChange && (
                <Menu.Item
                  item={{
                    value: 'star',
                    label: t(starred ? 'object-card.unstar.label' : 'object-card.star.label'),
                    icon: starred ? 'ph--star--fill' : 'ph--star--regular',
                  }}
                  data-testid='object-card.star'
                  onClick={() => onStarredChange(!starred)}
                />
              )}
            </Card.Menu>
          )}
        </Card.Header>
        {model.fields.length > 0 && (
          <Card.Body>
            {model.fields.map(({ property, label, value }) => (
              <Card.Row key={property} span='end' data-testid='object-card.field' data-property={property}>
                <Grid cols={FIELD_COLUMNS} gap='sm'>
                  <Card.Text variant='muted' truncate title={label}>
                    {label}
                  </Card.Text>
                  <Card.Text truncate title={value}>
                    {value}
                  </Card.Text>
                </Grid>
              </Card.Row>
            ))}
            {model.hidden > 0 && (
              <Card.Row>
                <Card.Text variant='muted'>{t('schema.more-fields.label', { count: model.hidden })}</Card.Text>
              </Card.Row>
            )}
          </Card.Body>
        )}
        {model.refs.length > 0 && (
          <Listbox.Root
            items={items}
            value={selectedRef}
            onValueChange={onRefSelect}
            onDeselect={() => selectedRef !== undefined && onRefSelect?.(selectedRef)}
            selectionStyle='outline'
            classNames='border-t border-separator'
            data-place='full'
            // The row leads to what it refers to, not to the card around it.
            onClick={(event) => event.stopPropagation()}
          >
            <Listbox.Content gutter='none' aria-label={t('object-card.refs.label')}>
              {model.refs.map((ref) => (
                <RefItem key={ref.path} {...ref} />
              ))}
            </Listbox.Content>
          </Listbox.Root>
        )}
      </Card.Root>
    );
  },
);

ObjectCard.displayName = 'ObjectCard';
