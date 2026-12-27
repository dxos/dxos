//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import * as StatusBar from '@dxos/plugin-status-bar/StatusBar';
import { ProgressMeter } from '@dxos/react-ui-components';
import * as Button from '@dxos/react-ui/Button';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import * as Popover from '@dxos/react-ui/Popover';

import { ProgressNamespace } from '../namespace.ts';

/**
 * R0 rail status indicator: shows a spinner icon while any provider is active and, on click, a
 * popover listing every active provider as a {@link ProgressMeter}. While offline the icon says so
 * instead, since remote work cannot progress; local work stays listed in the popover.
 */
export const ProgressStatusIndicator = () => {
  const { t } = UiHooks.useTranslation(ProgressNamespace.key);
  const registry = Hooks.useCapability(AppCapabilities.ProgressRegistry);
  const monitors = ToolkitHooks.useProgressMonitors();
  const online = ToolkitHooks.useProgressOnline();
  const active = monitors.filter((monitor) => monitor.status === 'running' || monitor.status === 'pending');

  return (
    <StatusBar.Item>
      <Popover.Root positioning={{ placement: 'left' }}>
        <Popover.Trigger asChild>
          <Button.Root
            variant='ghost'
            icon={online ? 'ph--circle-notch--regular' : 'ph--wifi-slash--regular'}
            iconOnly
            label={t(online ? 'progress-indicator.label' : 'progress-indicator.offline.label')}
            iconClassNames={active.length > 0 && ['text-amber-text', online && 'animate-spin-slow']}
          />
        </Popover.Trigger>
        {active.length > 0 && (
          <Popover.Content>
            <Layout.Flex column gap='xs' classNames='w-[18rem] p-1 overflow-hidden'>
              {active.map((monitor) => (
                <ProgressMeter
                  key={monitor.name}
                  delay={0}
                  state={monitor}
                  onCancel={() => registry.cancel(monitor.name)}
                />
              ))}
            </Layout.Flex>
          </Popover.Content>
        )}
      </Popover.Root>
    </StatusBar.Item>
  );
};

ProgressStatusIndicator.displayName = 'ProgressStatusIndicator';
