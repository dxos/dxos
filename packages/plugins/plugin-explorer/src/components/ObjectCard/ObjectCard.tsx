//
// Copyright 2026 DXOS.org
//

import React, { type ComponentPropsWithoutRef, type MouseEvent, forwardRef, useMemo } from 'react';

import { Obj } from '@dxos/echo';
import { useObject } from '@dxos/echo-react';
import { Listbox } from '@dxos/react-ui-list';
import * as Card from '@dxos/react-ui/Card';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Icon from '@dxos/react-ui/Icon';
import { Block, Grid } from '@dxos/react-ui/Layout';
import type * as Util from '@dxos/react-ui/Util';

import { ExplorerNamespace } from '../../namespace.ts';
import { type CardModelOptions, type CardRef, createCardModel, createUntypedCardModel } from './card-model.ts';

const DEFAULT_ICON = 'ph--cube--regular';

/** The name of a field takes a fixed track, so that values line up down a card and from card to card. */
const FIELD_COLUMNS = ['5.5rem', 'fill'] as const;

const RefItem = ({ property, label, target, many, count, targetLabel }: CardRef) => {
  const { t } = Hooks.useTranslation(ExplorerNamespace.key);
  return (
    <Listbox.Item id={property} data-testid='object-card.ref' data-property={property}>
      <Listbox.ItemIcon icon={target?.icon ?? DEFAULT_ICON} hue={target?.hue} />
      <Listbox.ItemText>{label}</Listbox.ItemText>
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
  Omit<ComponentPropsWithoutRef<'div'>, 'children' | 'onSelect'> &
    CardModelOptions & {
      object: Obj.Unknown;
      /** The card is the chosen one of its list. */
      selected?: boolean;
      /** The card is on the path to what is selected elsewhere, so it is marked without the selection's colour. */
      current?: boolean;
      /** The property of the selected ref row, which then carries the selection in place of the card. */
      selectedRef?: string;
      onSelect?: (event: { additive: boolean }) => void;
      onRefSelect?: (property: string) => void;
    }
>;

/**
 * An object drawn from its schema: its label and type, the fields that have a value, and a row for each ref field, which
 * is selected on its own.
 */
export const ObjectCard = forwardRef<HTMLDivElement, ObjectCardProps>(
  (
    { classNames, object, types, refLabels, selected, current, selectedRef, onSelect, onRefSelect, onClick, ...props },
    forwardedRef,
  ) => {
    const { t } = Hooks.useTranslation(ExplorerNamespace.key);
    const [snapshot] = useObject(object);
    const type = Obj.getType(object);
    const model = useMemo(
      () =>
        type
          ? createCardModel(type, snapshot, { types, refLabels })
          : createUntypedCardModel(Obj.getTypename(snapshot) ?? ''),
      [type, snapshot, types, refLabels],
    );
    const items = useMemo(
      () => model.refs.map(({ property, label, count }) => ({ value: property, label, disabled: count === 0 })),
      [model],
    );
    const handleClick = (event: MouseEvent<HTMLDivElement>) => {
      onClick?.(event);
      onSelect?.({ additive: event.shiftKey || event.metaKey });
    };
    const { icon, hue, name } = model.type;
    const marked = selected || current;
    const neutral = marked && (!selected || selectedRef !== undefined);

    return (
      <Card.Root
        {...props}
        classNames={[neutral && 'border-separator bg-current-surface', classNames]}
        grid
        size='sm'
        selected={marked}
        onClick={onSelect || onClick ? handleClick : undefined}
        data-testid='object-card'
        ref={forwardedRef}
      >
        <Card.Header>
          <Block>
            <Icon.Icon icon={icon ?? DEFAULT_ICON} hue={hue} />
          </Block>
          <Card.Title truncate>{model.label ?? name}</Card.Title>
          {model.label && (
            <Card.Text variant='muted' classNames='shrink-0 px-2'>
              {name}
            </Card.Text>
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
                  <Card.Text lines={2}>{value}</Card.Text>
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
            selectionStyle='outline'
            classNames='border-t border-separator'
            data-place='full'
            // The row leads to what it refers to, not to the card around it.
            onClick={(event) => event.stopPropagation()}
          >
            <Listbox.Content gutter='none' aria-label={t('object-card.refs.label')}>
              {model.refs.map((ref) => (
                <RefItem key={ref.property} {...ref} />
              ))}
            </Listbox.Content>
          </Listbox.Root>
        )}
      </Card.Root>
    );
  },
);

ObjectCard.displayName = 'ObjectCard';
