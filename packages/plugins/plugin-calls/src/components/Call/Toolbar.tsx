//
// Copyright 2024 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import React, { type ComponentPropsWithoutRef, type ReactNode } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as AppGraphNode from '@dxos/app-graph/AppGraphNode';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import { Obj } from '@dxos/echo';
import * as GraphHooks from '@dxos/plugin-graph/Hooks';
import { type MenuActions, MenuToolbarItem, useMenuItems } from '@dxos/react-ui-menu';
import * as Button from '@dxos/react-ui/Button';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Icon from '@dxos/react-ui/Icon';
import * as Layout from '@dxos/react-ui/Layout';
import * as Theme from '@dxos/react-ui/Theme';
import * as UiToolbar from '@dxos/react-ui/Toolbar';
import type * as Util from '@dxos/react-ui/Util';
import { type Channel } from '@dxos/types';
import { hoverableControlItem, mx } from '@dxos/ui-theme';

import { CallsCapabilities } from '#types';

import { CallsNamespace } from '../../namespace.ts';

export type ToolbarProps = Util.ThemedClassName<{
  channel?: Channel.Channel;
  /** Other plugins' items (e.g. transcription), drawn after screen share. */
  menu?: MenuActions;
  participants?: number;
  /** The control that invites people to this call, drawn beside the count in the lobby and in the call. */
  invite?: ReactNode;
  autoHideControls?: boolean;
  isInRoom?: boolean;
  onJoin?: () => void;
  /** Calls service unconfigured: the join control renders disabled rather than doing nothing. */
  joinDisabled?: boolean;
  /** Replaces the join control's label, e.g. with why it is disabled. */
  joinLabel?: string;
  onLeave?: () => void;
}>;

// TODO(wittjosiah): Use ToolbarMenu.
export const Toolbar = ({
  classNames,
  channel,
  menu,
  participants,
  invite,
  autoHideControls = true,
  isInRoom,
  onJoin,
  joinDisabled,
  joinLabel,
  onLeave,
}: ToolbarProps) => {
  const { t } = UiHooks.useTranslation(CallsNamespace.key);
  const { graph } = ToolkitHooks.useAppGraph();
  const runAction = GraphHooks.useActionRunner();
  const call = Hooks.useCapability(CallsCapabilities.Manager);
  const audioEnabled = useAtomValue(call.audioEnabledAtom);
  const videoEnabled = useAtomValue(call.videoEnabledAtom);
  const isScreensharing = useAtomValue(call.screensharingAtom);
  const joined = useAtomValue(call.joinedAtom);
  const raisedHand = useAtomValue(call.raisedHandAtom);
  // Room-scoped membership, not the global session: when joined to a *different* room this toolbar
  // must still offer "join". Callers pass `isInRoom`; fall back to global joined when unset.
  const inRoom = isInRoom ?? joined;

  // Channel app graph node.
  const node = GraphHooks.useNode(graph, channel && Obj.getURI(channel));
  const actions = GraphHooks.useActions(graph, node?.id).filter(
    (action) => action.properties.disposition === 'toolbar',
  );

  // Screen sharing.
  const canSharescreen =
    typeof navigator.mediaDevices !== 'undefined' && navigator.mediaDevices.getDisplayMedia !== undefined;

  // TODO(wittjosiah): In order to use toolbar, need to update to actually use the graph action callbacks directly.
  return (
    <Layout.Flex
      justify='center'
      classNames={['z-20 m-8', autoHideControls && mx('transition-opacity duration-200', hoverableControlItem)]}
    >
      <UiToolbar.Root classNames={['p-2 dx-modal-surface rounded-md shadow-md', classNames]}>
        <ToggleButton
          testId='call.toolbar.microphone'
          active={audioEnabled}
          state={{
            on: {
              icon: 'ph--microphone--regular',
              label: t('mic-off.button'),
              onClick: () => call.turnAudioOff(),
              classNames: 'bg-accent-bg',
            },
            off: {
              icon: 'ph--microphone-slash--duotone',
              label: t('mic-on.button'),
              onClick: () => call.turnAudioOn(),
            },
          }}
        />
        <ToggleButton
          testId='call.toolbar.camera'
          active={videoEnabled}
          state={{
            on: {
              icon: 'ph--video-camera--regular',
              label: t('camera-off.button'),
              onClick: () => call.turnVideoOff(),
            },
            off: {
              icon: 'ph--video-camera-slash--duotone',
              label: t('camera-on.button'),
              onClick: () => call.turnVideoOn(),
            },
          }}
        />

        {(participants !== undefined && (
          <Layout.Flex center gap='sm' classNames='w-[5rem] text-xs text-fg-subtle'>
            <Icon.Icon icon='ph--users--regular' />
            <div>{participants}</div>
          </Layout.Flex>
        )) || <UiToolbar.Separator variant='gap' />}
        {invite}

        {inRoom && (
          <>
            <ToggleButton
              disabled={!canSharescreen}
              active={isScreensharing}
              state={{
                on: {
                  icon: 'ph--monitor--regular',
                  label: t('screenshare-off.button'),
                  onClick: () => call.turnScreenshareOff(),
                },
                off: {
                  icon: 'ph--monitor-arrow-up--duotone',
                  label: t('screenshare-on.button'),
                  onClick: () => call.turnScreenshareOn(),
                },
              }}
            />

            {menu && <ContributedItems menu={menu} />}

            {/* Companion actions. */}
            {actions
              .filter((action): action is AppGraphNode.Action => AppGraphNode.isAction(action))
              .map((action) => (
                <Button.Root
                  key={action.id}
                  {...defaultButtonProps}
                  icon={action.properties.icon}
                  label={Theme.toLocalizedString(action.properties.label, t)}
                  classNames={action.properties.classNames}
                  onClick={() => node && void runAction(action, { parent: node })}
                />
              ))}

            <ToggleButton
              active={raisedHand}
              state={{
                on: {
                  icon: 'ph--hand-waving--regular',
                  label: t('lower-hand.button'),
                  onClick: () => call.setRaisedHand(false),
                },
                off: {
                  icon: 'ph--hand-palm--duotone',
                  label: t('raise-hand.button'),
                  onClick: () => call.setRaisedHand(true),
                },
              }}
            />
          </>
        )}
        {inRoom ? (
          <Button.Root
            variant='destructive'
            icon='ph--phone-x--regular'
            label={t('leave-call.button')}
            data-testid='call.toolbar.leave'
            onClick={onLeave}
          />
        ) : (
          <Button.Root
            variant='primary'
            icon='ph--phone-incoming--regular'
            label={joinLabel ?? t('join-call.button')}
            disabled={joinDisabled}
            onClick={onJoin}
          />
        )}
      </UiToolbar.Root>
    </Layout.Flex>
  );
};

Toolbar.displayName = 'MeetingToolbar';

/** Other plugins' items, each drawn by the menu toolbar's own renderer so every item variant behaves as it does there. */
const ContributedItems = ({ menu }: { menu: MenuActions }) => {
  const items = useMenuItems(menu);
  return (
    <>
      {items?.map((item) => (
        <MenuToolbarItem key={item.id} menu={menu} item={item} />
      ))}
    </>
  );
};

type ButtonProps = ComponentPropsWithoutRef<typeof Button.Root>;

type ToggleButtonState = Pick<ButtonProps, 'icon' | 'label' | 'onClick'> & { classNames?: string };

type ToolbarButtonProps = Pick<ButtonProps, 'disabled'> & {
  active?: boolean;
  testId?: string;
  state: {
    on: ToggleButtonState;
    off: ToggleButtonState;
  };
};

const defaultButtonProps = {
  iconSize: 'lg',
  iconOnly: true,
} as const satisfies Partial<ButtonProps>;

const ToggleButton = ({ active, disabled, testId, state }: ToolbarButtonProps) => (
  <Button.Root
    {...defaultButtonProps}
    disabled={disabled}
    data-testid={testId}
    classNames={[active ? (state.on.classNames ?? 'bg-accent-bg') : state.off.classNames]}
    icon={active ? state.on.icon : state.off.icon}
    label={active ? state.on.label : state.off.label}
    onClick={active ? state.on.onClick : state.off.onClick}
  />
);
