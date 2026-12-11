//
// Copyright 2026 DXOS.org
//

import React, { useCallback } from 'react';

import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { ToolWidget, type ToolWidgetProps } from '@dxos/react-ui-assistant';

import { useChatContext } from './context.ts';

/**
 * The package's tool run, with the {@link AppSurface.ToolCallAspect} slot on each call's row and the
 * {@link AppSurface.ToolRunAspect} slot on a run's header (their cost, say), each told the chat the calls ran in.
 */
export const ToolkitWidget = (props: ToolWidgetProps) => {
  const { chat } = useChatContext('ToolkitWidget');
  const renderCallAspect = useCallback(
    (toolCallId: string) => <Surface.Surface type={AppSurface.ToolCallAspect} data={{ toolCallId, subject: chat }} />,
    [chat],
  );
  const renderRunAspect = useCallback(
    (toolCallIds: readonly string[]) => (
      <Surface.Surface type={AppSurface.ToolRunAspect} data={{ toolCallIds, subject: chat }} />
    ),
    [chat],
  );
  return <ToolWidget {...props} renderCallAspect={renderCallAspect} renderRunAspect={renderRunAspect} />;
};
