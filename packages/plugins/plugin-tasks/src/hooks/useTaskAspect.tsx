//
// Copyright 2026 DXOS.org
//

import React, { type ReactNode, useCallback } from 'react';

import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { type Task } from '@dxos/types';

/** Renders the {@link AppSurface.ItemAspect} slot on a task's row, which other plugins fill (a budget, say). */
export const useTaskAspect = (): ((task: Task.Task) => ReactNode) =>
  useCallback((task: Task.Task) => <Surface.Surface type={AppSurface.ItemAspect} data={{ subject: task }} />, []);
