//
// Copyright 2025 DXOS.org
//

import * as Match from 'effect/Match';
import React from 'react';

import * as Process from '@dxos/compute/Process';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Icon from '@dxos/react-ui/Icon';
import * as Tooltip from '@dxos/react-ui/Tooltip';

import { translationKey } from '../../translations.ts';

/** A process state as an animated, coloured and tooltipped glyph. */
export const StatusIcon = ({ state, lost = false }: { state: Process.State; lost?: boolean }) => {
  const { t } = Hooks.useTranslation(translationKey);
  return (
    <Tooltip.Trigger content={lost ? t('process-lost.label') : state.toString()}>
      <Icon.Icon
        size='md'
        spin={state === Process.State.RUNNING}
        valence={state === Process.State.FAILED ? 'error' : state === Process.State.SUCCEEDED ? 'success' : undefined}
        icon={Match.value(state).pipe(
          Match.when(Process.State.RUNNING, () => 'ph--spinner-gap--regular'),
          Match.when(Process.State.SUCCEEDED, () => 'ph--check-circle--regular'),
          Match.when(Process.State.FAILED, () => 'ph--warning--regular'),
          Match.when(Process.State.HYBERNATING, () => 'ph--spinner--regular'),
          Match.when(Process.State.IDLE, () => 'ph--moon-stars--regular'),
          Match.when(Process.State.TERMINATING, () => 'ph--x-circle--regular'),
          Match.when(Process.State.TERMINATED, () => 'ph--x-circle--regular'),
          Match.orElse(() => 'ph--spinner-gap--regular'),
        )}
      />
    </Tooltip.Trigger>
  );
};
