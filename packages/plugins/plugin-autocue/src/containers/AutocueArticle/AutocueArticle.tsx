//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { useObject } from '@dxos/echo-react';
import * as Panel from '@dxos/react-ui/Panel';

import { BundlePlayer } from '#components';
import { type Demo } from '#types';

export type AutocueArticleProps = AppSurface.ObjectArticleProps<Demo.Demo>;

/** Plays the linked autocue bundle; its side panel (chapters, spec, …) is the plank's companion (`AutocueCompanion`). */
export const AutocueArticle = ({ role, subject, attendableId }: AutocueArticleProps) => {
  const [demo] = useObject(subject);
  return (
    <Panel.Root role={role}>
      <Panel.Body>
        <BundlePlayer id={subject.id} url={demo.url} attendableId={attendableId} panel={false} />
      </Panel.Body>
    </Panel.Root>
  );
};
