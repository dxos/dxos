//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { ToolWidget, type ToolWidgetProps } from '@dxos/react-ui-assistant';

const renderCallAspect = (toolCallId: string) => (
  <Surface.Surface type={AppSurface.ToolCallAspect} data={{ toolCallId }} />
);

/** The package's tool run, with the {@link AppSurface.ToolCallAspect} slot on each call's row (its cost, say). */
export const ToolkitWidget = (props: ToolWidgetProps) => <ToolWidget {...props} renderCallAspect={renderCallAspect} />;
