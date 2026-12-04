//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';

import { InstrumentArticle, InstrumentCard, PortfolioArticle } from '#containers';
import { Finance } from '#types';

export default Capability.makeModule(() =>
  Effect.succeed(
    Capability.contribute(Capabilities.ReactSurface, [
      Surface.create({
        id: 'portfolioArticle',
        filter: AppSurface.object(AppSurface.Article, Finance.Portfolio),
        component: PortfolioArticle,
        props: ({ role, data: { subject, attendableId } }) => ({ role, subject, attendableId }),
      }),
      Surface.create({
        id: 'instrumentArticle',
        filter: AppSurface.object(AppSurface.Article, Finance.Instrument),
        component: InstrumentArticle,
        props: ({ role, data: { subject, attendableId } }) => ({ role, subject, attendableId }),
      }),
      Surface.create({
        id: 'instrumentCard',
        filter: AppSurface.object(AppSurface.CardContent, Finance.Instrument),
        component: InstrumentCard,
        props: ({ role, data: { subject } }) => ({ role, subject }),
      }),
    ]),
  ),
);
