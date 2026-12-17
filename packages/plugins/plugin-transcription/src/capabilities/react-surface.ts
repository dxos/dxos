//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { Transcript } from '@dxos/types';

import { TranscriptionArticle } from '#containers';

export default Capability.makeModule(() =>
  Effect.succeed(
    Capability.contribute(Capabilities.ReactSurface, [
      Surface.create({
        id: 'article.transcript',
        // TODO(wittjosiah): Split into multiple surfaces if this filter proves too strict for non-article roles.
        filter: AppSurface.oneOf(
          AppSurface.object(AppSurface.Article, Transcript.Transcript),
          AppSurface.object(AppSurface.Section, Transcript.Transcript),
        ),
        component: TranscriptionArticle,
        props: ({ role, data }) => ({
          role,
          subject: data.subject,
          attendableId: data.attendableId,
          companionTo: 'companionTo' in data ? data.companionTo : undefined,
        }),
      }),
    ]),
  ),
);
