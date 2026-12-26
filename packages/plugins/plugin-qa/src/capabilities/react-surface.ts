//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';

import { DashboardArticle, TestPlanArticle, TestRunArticle } from '#containers';
import { TestPlan, TestRun } from '#types';

import { isDashboardSubject } from '../connection.ts';

export default Capability.makeModule(() =>
  Effect.succeed(
    Capability.contribute(Capabilities.ReactSurface, [
      Surface.create({
        id: 'qaDashboard',
        filter: AppSurface.subject(AppSurface.Article, isDashboardSubject),
        component: DashboardArticle,
        props: ({ role, data: { subject } }) => ({ role, design: subject.design, db: subject.db }),
      }),
      Surface.create({
        id: 'testPlanArticle',
        filter: AppSurface.object(AppSurface.Article, TestPlan.TestPlan),
        component: TestPlanArticle,
        props: ({ role, data: { attendableId, subject } }) => ({ role, attendableId, subject }),
      }),
      Surface.create({
        id: 'testRunArticle',
        filter: AppSurface.object(AppSurface.Article, TestRun.TestRun),
        component: TestRunArticle,
        props: ({ role, data: { attendableId, subject } }) => ({ role, attendableId, subject }),
      }),
    ]),
  ),
);
