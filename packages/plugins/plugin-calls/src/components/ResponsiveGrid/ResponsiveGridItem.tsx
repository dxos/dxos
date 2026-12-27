//
// Copyright 2025 DXOS.org
//

import React, { type CSSProperties, type PropsWithChildren, type ReactNode, useEffect, useState } from 'react';

import { Waveform } from '@dxos/react-ui-components';
import * as Button from '@dxos/react-ui/Button';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Icon from '@dxos/react-ui/Icon';
import * as Layout from '@dxos/react-ui/Layout';
import * as Tag from '@dxos/react-ui/Tag';
import * as Util from '@dxos/react-ui/Util';
import { hoverableControlItem, hoverableControls, hoverableFocusedWithinControls, mx } from '@dxos/ui-theme';

import { CallsNamespace } from '../../namespace.ts';

export type ResponsiveGridItemProps<T extends object = any> = PropsWithChildren<
  Util.ThemedClassName<{
    item: T;
    style?: CSSProperties;
    pinned?: boolean;
    name?: string;
    self?: boolean;
    screenshare?: boolean;
    video?: boolean;
    mute?: boolean;
    wave?: boolean;
    speaking?: boolean;
    /** Whether the local user has stopped this participant's sound on their own device. */
    silenced?: boolean;
    /** What the participant is doing, as a tag beside the name; `active` marks it as in progress. */
    status?: { id: string; label: string; active?: boolean };
    debug?: boolean;
    /** Controls shown at the tile's top left while it is hovered. */
    toolbar?: ReactNode;
    onClick?: (item: T) => void;
    /** Toggles `silenced`; without it the tile offers no control for it. */
    onSilence?: () => void;
  }>
>;

/**
 * Cell container.
 */
export const ResponsiveGridItem = <T extends object = any>({
  children,
  classNames,
  item,
  style,
  name,
  self,
  pinned,
  screenshare,
  video,
  mute,
  wave,
  speaking,
  silenced,
  status,
  toolbar,
  onClick,
  onSilence,
}: ResponsiveGridItemProps<T>) => {
  const { t } = Hooks.useTranslation(CallsNamespace.key);
  const iconProps: Record<string, { icon: string; label: string; classNames?: string }> = {
    wave: {
      icon: 'ph--hand-waving--duotone',
      label: t('icon-wave.label'),
      classNames: 'animate-pulse bg-orange-bg',
    },
    mute: {
      icon: 'ph--microphone-slash--regular',
      label: t('icon-muted.label'),
    },
  };

  const props = wave && !pinned ? iconProps.wave : mute ? iconProps.mute : speaking ? iconProps.speaking : undefined;

  // Debounce speaking indicator.
  const [speakingIndicator, setSpeakingIndicator] = useState(speaking);
  useEffect(() => {
    if (speaking) {
      setSpeakingIndicator(true);
    } else {
      const timeout = setTimeout(() => {
        setSpeakingIndicator(false);
      }, 1_000);
      return () => clearTimeout(timeout);
    }
  }, [speaking]);

  return (
    <div
      className={mx(
        // Its own controls container, nested in the call's, so a tile's pin shows only while that tile is hovered.
        'dx-expand relative',
        hoverableControls,
        hoverableFocusedWithinControls,
        // The surface marks the tile's bounds before its video has a frame, or when its camera is off.
        'rounded-md bg-card-surface outline outline-2 outline-neutral-900 transition-[outline-color] duration-500',
        speakingIndicator ? 'outline-green-border' : !video && 'outline-separator',
        classNames,
      )}
      style={style}
      data-testid={self ? 'calls.participant.self' : 'calls.participant.remote'}
    >
      {children}

      {toolbar && (
        <Layout.Flex
          classNames={mx('z-10 absolute top-1 left-1 transition-opacity duration-200', hoverableControlItem)}
        >
          {toolbar}
        </Layout.Flex>
      )}

      {/* Action. */}
      {(onClick || onSilence) && (
        <Layout.Flex gap='xs' classNames='z-10 absolute top-1 right-1'>
          {onSilence && (
            <Button.Root
              // A silenced tile keeps its control in view, since nothing else says why it makes no sound.
              classNames={mx(
                'p-1 min-h-1 rounded-sm transition-opacity duration-200',
                !silenced && hoverableControlItem,
              )}
              iconOnly
              icon={silenced ? 'ph--speaker-slash--regular' : 'ph--speaker-high--regular'}
              iconSize={pinned ? 'lg' : 'md'}
              label={silenced ? t('icon-unsilence.label') : t('icon-silence.label')}
              data-testid='calls.participant.silence'
              onClick={onSilence}
            />
          )}
          {onClick && (
            <Button.Root
              classNames={mx('p-1 min-h-1 rounded-sm transition-opacity duration-200', hoverableControlItem)}
              iconOnly
              icon={pinned ? 'ph--x--regular' : 'ph--arrows-out--regular'}
              iconSize={pinned ? 'lg' : 'md'}
              label={pinned ? t('icon-unpin.label') : t('icon-pin.label')}
              onClick={() => onClick?.(item)}
            />
          )}
        </Layout.Flex>
      )}

      {/* Name and status, in one row that starts clear of the activity indicator, so neither covers the other. */}
      {(name || status) && (
        <Layout.Flex justify='end' gap='xs' align='center' classNames='z-10 absolute bottom-1 left-8 right-1'>
          {/* TODO(burdon): Replace with avatar for everyone. */}
          {/* {self && <Icon icon='ph--asterisk--regular' size={pinned ? 5 : 4} />} */}
          {screenshare && <Icon.Icon icon='ph--broadcast--regular' size={pinned ? 'lg' : 'md'} />}
          {status && (
            <Tag.Tag
              // Polite: a change of status is read out once whatever is being said is done.
              role='status'
              hue={status.active ? 'info' : 'neutral'}
              // The tag keeps its width and the name beside it truncates, so a narrow tile still says what is going on.
              classNames={mx('shrink-0', status.active && !Util.animationsDisabled() && 'motion-safe:animate-pulse')}
              data-testid='calls.participant.status'
              data-status={status.id}
            >
              {status.label}
            </Tag.Tag>
          )}
          {name && (
            <div
              data-testid='calls.participant.name'
              className={mx(
                'bg-neutral-800 text-neutral-100 py-0.5 truncate rounded-sm',
                pinned ? 'px-2' : 'px-1 text-xs',
              )}
            >
              {name}
            </div>
          )}
        </Layout.Flex>
      )}

      {/* Activity. */}
      <Layout.Flex classNames='z-10 absolute bottom-1 left-1'>
        {(speaking && <Waveform active size={pinned ? 5 : 4} />) ||
          (props && (
            <Button.Root
              classNames={mx('p-1 min-h-1 rounded-sm', props?.classNames)}
              icon={props?.icon}
              label={props?.label}
              iconSize={pinned ? 'lg' : 'md'}
              iconOnly
            />
          ))}
      </Layout.Flex>
    </div>
  );
};
