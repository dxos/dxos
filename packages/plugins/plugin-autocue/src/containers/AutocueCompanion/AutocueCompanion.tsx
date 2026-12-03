//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { useObject } from '@dxos/echo-react';
import * as Panel from '@dxos/react-ui/Panel';

import { BundleView } from '#components';
import { type Demo } from '#types';

export type AutocueCompanionProps = AppSurface.ObjectArticleProps<Demo.Demo>;

/** The player's side panel beside its plank, with its own tab bar; it follows and seeks the plank's player. */
export const AutocueCompanion = ({ role, subject, attendableId }: AutocueCompanionProps) => {
  const [demo] = useObject(subject);
  return (
    <Panel.Root role={role}>
      <Panel.Body>
        <BundleView id={subject.id} url={demo.url} attendableId={attendableId} />
      </Panel.Body>
    </Panel.Root>
  );
};
