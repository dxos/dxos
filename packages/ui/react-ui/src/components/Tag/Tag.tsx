//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import React, { type HTMLAttributes, type KeyboardEvent, type MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { useComposedRefs } from '@dxos/react-hooks';
import { mx } from '@dxos/ui-theme';
import { type ChromaticPalette, type MessageValence, type NeutralPalette } from '@dxos/ui-types';

import { translationKey } from '#translations';

import { Flex } from '../../layout/Flex/Flex.tsx';
import { recipes } from '../../recipes.ts';
import { composable, composableProps } from '../../util/slots.ts';
import * as Icon from '../Icon/Icon.tsx';

export type TagHue = NeutralPalette | ChromaticPalette | MessageValence;

export type TagVariant = 'fill' | 'outline';

export type TagProps = HTMLAttributes<HTMLElement> & {
  /** Maps to ui-theme's `--color-<hue>-surface`/`-fg` tokens; valences use the same hues as the current `Tag`. */
  hue?: TagHue;
  /** `outline` draws the hue as a ring and text on no fill. */
  variant?: TagVariant;
  /**
   * Adds a trailing × delete trigger (Ark TagsInput's "delete trigger") inside the pill; a clickable tag also calls it
   * on Backspace or Delete.
   */
  onDelete?: () => void;
  /** Overrides the delete trigger's translated `tag.delete.label` ("Remove <text>"). */
  deleteLabel?: string;
};

/** Keys that delete a focused clickable tag, as in a tags input. */
const DELETE_KEYS = ['Backspace', 'Delete'];

/**
 * A small pill one inset shorter than a control, so it sits inside a control or a block row. With neither `onClick`
 * nor `onDelete` it is a plain span. With `onClick` alone the root is a `<button>`. With `onDelete` the root is a span
 * holding the text (inside a `<button>` part `trigger` when `onClick` is also set) and a sibling `<button>` part
 * `delete-trigger`, so a button never nests inside another.
 */
export const Tag = composable<HTMLElement, TagProps>(
  (
    { hue = 'neutral', variant = 'fill', onClick, onKeyDown, onDelete, deleteLabel, children, ...props },
    forwardedRef,
  ) => {
    const { t } = useTranslation(translationKey);
    const ref = useComposedRefs<HTMLElement>(forwardedRef);
    const { className, ...rest } = composableProps(props, { classNames: recipes.tag() });
    const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
      onKeyDown?.(event);
      if (onDelete && !event.defaultPrevented && DELETE_KEYS.includes(event.key)) {
        event.preventDefault();
        onDelete();
      }
    };

    if (!onDelete) {
      return onClick ? (
        <button
          type='button'
          {...rest}
          onClick={onClick}
          onKeyDown={onKeyDown}
          data-hue={hue}
          data-variant={variant}
          data-scope='tag'
          data-part='root'
          data-clickable=''
          className={mx(className, recipes.tagClickable())}
          ref={ref}
        >
          {children}
        </button>
      ) : (
        <span
          {...rest}
          onKeyDown={onKeyDown}
          data-hue={hue}
          data-variant={variant}
          data-scope='tag'
          data-part='root'
          className={className}
          ref={ref}
        >
          {children}
        </span>
      );
    }

    const label = deleteLabel ?? t('tag.delete.label', { label: typeof children === 'string' ? children : '' }).trim();
    return (
      <span
        {...rest}
        onKeyDown={onKeyDown}
        data-hue={hue}
        data-variant={variant}
        data-scope='tag'
        data-part='root'
        className={className}
        ref={ref}
      >
        {onClick ? (
          <button
            type='button'
            onClick={onClick}
            onKeyDown={handleKeyDown}
            data-scope='tag'
            data-part='trigger'
            className={recipes.tagTrigger()}
          >
            {children}
          </button>
        ) : (
          children
        )}
        <button
          type='button'
          aria-label={label}
          onClick={(event: MouseEvent<HTMLButtonElement>) => {
            // A tag inside a clickable row or card must not activate it too.
            event.stopPropagation();
            onDelete();
          }}
          data-scope='tag'
          data-part='delete-trigger'
          className={recipes.tagDeleteTrigger()}
        >
          <Icon.Icon icon='ph--x--regular' />
        </button>
      </span>
    );
  },
);

Tag.displayName = 'Tag';

export type TagIconItem = {
  id: string;
  icon: string;
  /** Names the icon for assistive tech, and on hover. */
  label: string;
  hue?: TagHue;
};

export type TagIconGroupProps = Pick<TagProps, 'variant'> & {
  items: readonly TagIconItem[];
  /** The ids of the items that are on; the others are neutral. All are on by default. */
  value?: readonly string[];
  /** Makes each tag a toggle, and is called with the ids that are then on, in the order of `items`. */
  onValueChange?: (value: string[]) => void;
};

/** A spaced row of square tags that each hold only an icon, e.g. the kinds of thing a list accepts. */
export const IconGroup = composable<HTMLDivElement, TagIconGroupProps>(
  ({ items, value, onValueChange, variant, ...props }, forwardedRef) => {
    const isOn = (id: string) => value?.includes(id) ?? true;
    const toggle = (id: string) =>
      onValueChange?.(items.map((item) => item.id).filter((other) => isOn(other) !== (other === id)));

    return (
      <Flex
        {...composableProps(props, { role: onValueChange ? 'group' : 'list' })}
        gap='xs'
        align='center'
        ref={forwardedRef}
      >
        {items.map(({ id, icon, label, hue }) => (
          <Tag
            key={id}
            {...(onValueChange ? { 'aria-pressed': isOn(id), 'onClick': () => toggle(id) } : { role: 'listitem' })}
            title={label}
            hue={isOn(id) ? hue : 'neutral'}
            variant={variant}
            classNames='aspect-square justify-center px-0'
          >
            <Icon.Icon icon={icon} label={label} />
          </Tag>
        ))}
      </Flex>
    );
  },
);

IconGroup.displayName = 'Tag.IconGroup';
