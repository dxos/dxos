//
// Copyright 2025 DXOS.org
//

import './emoji.css';

import React, { Suspense, lazy, useCallback, useRef, useState } from 'react';

import { useControllableState } from '@dxos/react-hooks';
import * as Button from '@dxos/react-ui/Button';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Icon from '@dxos/react-ui/Icon';
import * as Popover from '@dxos/react-ui/Popover';
import type * as Util from '@dxos/react-ui/Util';
import { osTranslations } from '@dxos/ui-theme';

/**
 * emoji-mart plus its emoji database is ~480 KB; loading it with the barrel put it in every
 * tab's boot graph, so the panel loads on first open instead.
 */
const EmojiMartPanel = lazy(() => import('./EmojiMartPanel.tsx'));

/**
 * Opens the popover on the picker's search field. emoji-mart focuses it too, but once the panel has loaded it does so
 * before the popover, which would then take focus for itself.
 */
const useSearchFocus = () => {
  const contentRef = useRef<HTMLDivElement>(null);
  const initialFocusEl = useCallback(
    () => contentRef.current?.querySelector('em-emoji-picker')?.shadowRoot?.querySelector<HTMLElement>('input') ?? null,
    [],
  );
  return { contentRef, initialFocusEl };
};

export type EmojiPickerProps = Util.ThemedClassName<{
  disabled?: boolean;
  size?: Button.RootProps['size'];
  defaultEmoji?: string;
  emoji?: string;
  onChangeEmoji?: (nextEmoji: string) => void;
  onClickClear?: Button.RootProps['onClick'];
  triggerVariant?: Button.RootProps['variant'];
}>;

export type EmojiPickerToolbarButtonProps = Omit<EmojiPickerProps, 'onClickClear'> & {
  /** What picking an emoji does here, already translated. */
  label?: string;
  /** Where the picker opens; below the button by default. */
  placement?: NonNullable<Popover.RootProps['positioning']>['placement'];
  /** What takes focus when the picker closes; the button by default. */
  finalFocusEl?: Popover.RootProps['finalFocusEl'];
};

/**
 * An icon button for picking an emoji, for a toolbar or a control's adornment. Unable to unset the value.
 */
export const EmojiPickerToolbarButton = ({
  size,
  emoji,
  disabled,
  defaultEmoji,
  onChangeEmoji,
  triggerVariant,
  label,
  placement = 'bottom',
  finalFocusEl,
}: EmojiPickerToolbarButtonProps) => {
  const { t } = Hooks.useTranslation(osTranslations);
  const themeMode = Hooks.useThemeMode();

  const [_emojiValue, setEmojiValue] = useControllableState<string>({
    prop: emoji,
    onChange: onChangeEmoji,
    defaultProp: defaultEmoji,
  });

  const [emojiPickerOpen, setEmojiPickerOpen] = useState<boolean>(false);
  const { contentRef, initialFocusEl } = useSearchFocus();

  return (
    <Popover.Root
      open={emojiPickerOpen}
      onOpenChange={({ open: nextOpen }) => {
        setEmojiPickerOpen(nextOpen);
      }}
      positioning={{ placement }}
      initialFocusEl={initialFocusEl}
      finalFocusEl={finalFocusEl}
    >
      <Popover.Trigger asChild>
        <Button.Root
          size={size}
          variant={triggerVariant}
          label={label ?? t('select-emoji.label')}
          icon='ph--smiley--regular'
          iconOnly
          tooltipSide='bottom'
          disabled={disabled}
        />
      </Popover.Trigger>
      <Popover.Content
        ref={contentRef}
        onKeyDownCapture={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation();
            setEmojiPickerOpen(false);
          }
        }}
      >
        <Suspense fallback={null}>
          <EmojiMartPanel
            onEmojiSelect={({ native }: { native?: string }) => {
              if (native) {
                setEmojiValue(native);
                setEmojiPickerOpen(false);
              }
            }}
            themeMode={themeMode}
          />
        </Suspense>
      </Popover.Content>
    </Popover.Root>
  );
};

/**
 * A button for picking an emoji alongside a button for unsetting it.
 */
export const EmojiPickerBlock = ({
  disabled,
  defaultEmoji,
  emoji,
  onChangeEmoji,
  onClickClear,
  triggerVariant = 'ghost',
  classNames,
}: EmojiPickerProps) => {
  const { t } = Hooks.useTranslation(osTranslations);
  const [isMd] = Hooks.useMediaQuery('md');

  const [emojiValue, setEmojiValue] = useControllableState<string>({
    prop: emoji,
    onChange: onChangeEmoji,
    defaultProp: defaultEmoji,
  });

  const [emojiPickerOpen, setEmojiPickerOpen] = useState<boolean>(false);
  const { contentRef, initialFocusEl } = useSearchFocus();

  return (
    <Button.Group classNames={classNames}>
      <Popover.Root
        open={emojiPickerOpen}
        onOpenChange={({ open }) => setEmojiPickerOpen(open)}
        positioning={{ placement: 'right', gutter: isMd ? 0 : -310, overflowPadding: 8 }}
        initialFocusEl={initialFocusEl}
      >
        <Popover.Trigger asChild>
          <Button.Root variant={triggerVariant} classNames='text-xl' disabled={disabled}>
            <span className='sr-only'>{t('select-emoji.label')}</span>
            <span>{emojiValue}</span>
            <Icon.Icon icon='ph--caret-down--bold' size='xs' />
          </Button.Root>
        </Popover.Trigger>
        {/* Portalled, like `EmojiPickerToolbarButton` above and `PickerButton` (which is why the hue
            picker never had this problem): rendered in place, a 300px panel is clipped by the first
            scrolling ancestor — in the profile page, the settings panel's own overflow. */}
        <Popover.Content
          classNames='p-0'
          ref={contentRef}
          onKeyDownCapture={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation();
              setEmojiPickerOpen(false);
            }
          }}
        >
          <Suspense fallback={null}>
            <EmojiMartPanel
              onEmojiSelect={({ native }: { native?: string }) => {
                if (native) {
                  setEmojiValue(native);
                  setEmojiPickerOpen(false);
                }
              }}
            />
          </Suspense>
        </Popover.Content>
      </Popover.Root>
      <Button.Root
        icon='ph--arrow-counter-clockwise--regular'
        iconOnly
        label={t('clear.label')}
        tooltipSide='right'
        variant={triggerVariant}
        onClick={onClickClear}
        disabled={disabled}
      />
    </Button.Group>
  );
};
