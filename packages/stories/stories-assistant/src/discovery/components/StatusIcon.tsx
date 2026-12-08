//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Icon from '@dxos/react-ui/Icon';

import { type ScriptStatus } from '../types.ts';

const ICONS: Record<ScriptStatus, { icon: string; valence: 'info' | 'success' | 'error'; spin?: boolean }> = {
  running: { icon: 'ph--circle-notch--regular', valence: 'info', spin: true },
  done: { icon: 'ph--check-circle--regular', valence: 'success' },
  failed: { icon: 'ph--x-circle--regular', valence: 'error' },
};

export type StatusIconProps = { status: ScriptStatus };

/** A script's status as an icon: spinning while it runs, a check or a cross once it ends. */
export const StatusIcon = ({ status }: StatusIconProps) => {
  const { icon, valence, spin } = ICONS[status];
  return <Icon.Icon icon={icon} valence={valence} spin={spin} label={status} />;
};
