//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { type PlayerView } from '@dxos/autocue/player';
import { useObject } from '@dxos/echo-react';
import * as Panel from '@dxos/react-ui/Panel';

import { BundleView } from '#components';
import { type Demo } from '#types';

export type AutocueCompanionProps = AppSurface.ObjectArticleProps<Demo.Demo> & { view: PlayerView };

/** One of the player's views (chapters, spec, …) beside its plank; it follows and seeks the plank's player. */
export const AutocueCompanion = ({ role, subject, view }: AutocueCompanionProps) => {
  const [demo] = useObject(subject);
  return (
    <Panel.Root role={role}>
      <Panel.Body>
        <BundleView id={subject.id} url={demo.url} view={view} />
      </Panel.Body>
    </Panel.Root>
  );
};
