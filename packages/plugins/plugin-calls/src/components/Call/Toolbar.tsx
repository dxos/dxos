//
// Copyright 2024 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import React, { type ComponentPropsWithoutRef } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as AppGraphNode from '@dxos/app-graph/AppGraphNode';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import { Obj } from '@dxos/echo';
import * as GraphHooks from '@dxos/plugin-graph/Hooks';
import { keySymbols } from '@dxos/react-focus';
import * as Button from '@dxos/react-ui/Button';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Icon from '@dxos/react-ui/Icon';
import * as Layout from '@dxos/react-ui/Layout';
import * as Theme from '@dxos/react-ui/Theme';
import * as UiToolbar from '@dxos/react-ui/Toolbar';
import type * as Util from '@dxos/react-ui/Util';
import { type Channel } from '@dxos/types';
import { hoverableControlItem, mx } from '@dxos/ui-theme';
import { type MenuActionProperties } from '@dxos/ui-types';
import { resolveKeyBinding } from '@dxos/util';

import { CallsCapabilities } from '#types';

import { CallsNamespace } from '../../namespace.ts';

/** A control another plugin adds to the call (e.g. transcription); `checked` shows it as on. */
export type ToolbarItem = {
  id: string;
  properties: MenuActionProperties;
  onClick: () => void;
};

export type ToolbarProps = Util.ThemedClassName<{
  channel?: Channel.Channel;
  items?: ToolbarItem[];
  participants?: number;
  autoHideControls?: boolean;
  isInRoom?: boolean;
  onJoin?: () => void;
  /** Calls service unconfigured: the join control renders disabled rather than doing nothing. */
  joinDisabled?: boolean;
  onLeave?: () => void;
}>;

// TODO(wittjosiah): Use ToolbarMenu.
export const Toolbar = ({
  classNames,
  channel,
  items,
  participants,
  autoHideControls = true,
  isInRoom,
  onJoin,
  joinDisabled,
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

            {items
              ?.filter(({ properties }) => !properties.hidden)
              .map((item) => (
                <ContributedItem key={item.id} {...item} />
              ))}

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
            onClick={onLeave}
          />
        ) : (
          <Button.Root
            variant='primary'
            icon='ph--phone-incoming--regular'
            label={t('join-call.button')}
            disabled={joinDisabled}
            onClick={onJoin}
          />
        )}
      </UiToolbar.Root>
    </Layout.Flex>
  );
};

Toolbar.displayName = 'MeetingToolbar';

/** Another plugin's item, drawn as the variant its properties name, at the size of the call's own controls. */
const ContributedItem = ({ properties, onClick }: ToolbarItem) => {
  const { t } = UiHooks.useTranslation(CallsNamespace.key);
  const label = Theme.toLocalizedString(properties.label, t);
  const shortcut = resolveKeyBinding(properties.keyBinding);
  switch (properties.variant) {
    case 'custom':
      // The contributor owns the element, e.g. a control the action model cannot express.
      return <>{properties.render?.({ collapsed: false })}</>;
    case 'text':
      return (
        <UiToolbar.Text classNames={properties.classNames} data-testid={properties.testId}>
          {label}
        </UiToolbar.Text>
      );
    default: {
      // Icon-only unless the item asks for its label or has no icon, which would leave the button blank.
      const iconOnly = Boolean(properties.icon) && (properties.iconOnly ?? true);
      // An item with a checked state is a toggle, so assistive technology hears on or off.
      const toggle =
        properties.variant === 'toggle' || properties.variant === 'switch' || properties.checked !== undefined;
      return (
        <Button.Root
          {...defaultButtonProps}
          variant={properties.variant === 'primary' ? 'primary' : undefined}
          iconOnly={iconOnly}
          disabled={properties.disabled}
          icon={properties.icon}
          spin={properties.spin}
          label={shortcut ? `${label} (${keySymbols(shortcut).join('')})` : label}
          classNames={[properties.checked && 'bg-accent-bg', properties.classNames]}
          aria-pressed={toggle ? Boolean(properties.checked) : undefined}
          data-testid={properties.testId}
          onClick={onClick}
        />
      );
    }
  }
};

type ButtonProps = ComponentPropsWithoutRef<typeof Button.Root>;

type ToggleButtonState = Pick<ButtonProps, 'icon' | 'label' | 'onClick'> & { classNames?: string };

type ToolbarButtonProps = Pick<ButtonProps, 'disabled'> & {
  active?: boolean;
  state: {
    on: ToggleButtonState;
    off: ToggleButtonState;
  };
};

const defaultButtonProps = {
  iconSize: 'lg',
  iconOnly: true,
} as const satisfies Partial<ButtonProps>;

const ToggleButton = ({ active, disabled, state }: ToolbarButtonProps) => (
  <Button.Root
    {...defaultButtonProps}
    disabled={disabled}
    classNames={[active ? (state.on.classNames ?? 'bg-accent-bg') : state.off.classNames]}
    icon={active ? state.on.icon : state.off.icon}
    label={active ? state.on.label : state.off.label}
    onClick={active ? state.on.onClick : state.off.onClick}
  />
);
