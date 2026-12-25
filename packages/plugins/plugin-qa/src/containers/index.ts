//
// Copyright 2026 DXOS.org
//

import { type ComponentType, lazy } from 'react';

import { type DashboardArticleProps } from './DashboardArticle/DashboardArticle.tsx';
import { type TestPlanArticleProps } from './TestPlanArticle/TestPlanArticle.tsx';
import { type TestRunArticleProps } from './TestRunArticle/TestRunArticle.tsx';

export const DashboardArticle: ComponentType<DashboardArticleProps> = lazy(
  () => import('./DashboardArticle/DashboardArticle.tsx'),
);
export const TestPlanArticle: ComponentType<TestPlanArticleProps> = lazy(
  () => import('./TestPlanArticle/TestPlanArticle.tsx'),
);
export const TestRunArticle: ComponentType<TestRunArticleProps> = lazy(
  () => import('./TestRunArticle/TestRunArticle.tsx'),
);
