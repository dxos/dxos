//
// Copyright 2026 DXOS.org
//

import React, { useState } from 'react';

import * as Hooks from '@dxos/react-ui/Hooks';
import * as Panel from '@dxos/react-ui/Panel';
import * as ToggleGroup from '@dxos/react-ui/ToggleGroup';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import {
  SERVICE_ARRANGEMENTS,
  type ServiceArrangement,
  ServiceGraphView,
  ServiceHypercube,
} from '../../components/ServiceGraph/index.ts';
import { DevtoolsNamespace } from '../../namespace.ts';
import { HOST_ID, useServices } from '../ServicesPanel/useServices.ts';

/** The canvas arrangements, plus the Hypercube, which shows one service with its dependents and requirements. */
type ArticleView = ServiceArrangement | 'hypercube';

const ARTICLE_VIEWS: readonly ArticleView[] = [...SERVICE_ARRANGEMENTS, 'hypercube'];

const isArticleView = (value: string): value is ArticleView => ARTICLE_VIEWS.some((view) => view === value);

export type ServicesArticleProps = {
  role?: string;
};

/** The dependency graph of every service the app's resolver reaches, with the selected provider's card beside it. */
export const ServicesArticle = ({ role }: ServicesArticleProps) => {
  const { t } = Hooks.useTranslation(DevtoolsNamespace.key);
  const services = useServices();
  const [arrangement, setArrangement] = useState<ArticleView>('semantic');
  const remote = services.filter((service) => service.host !== HOST_ID).length;
  return (
    <Panel.Root role={role}>
      <Panel.Header>
        <Toolbar.Root>
          <Toolbar.Text>{t('services-count.label', { local: services.length - remote, remote })}</Toolbar.Text>
          <Toolbar.Separator variant='gap' />
          <Toolbar.ToggleGroup
            type='single'
            value={arrangement}
            // Radix emits '' when the active item is toggled off; ignore it so an arrangement is always selected.
            onValueChange={(next) => isArticleView(next) && setArrangement(next)}
            aria-label={t('services-arrangement.label')}
          >
            {ARTICLE_VIEWS.map((option) => (
              <ToggleGroup.Item key={option} value={option} data-testid={`services-article.arrangement.${option}`}>
                {t(`services-arrangement-${option}.label`)}
              </ToggleGroup.Item>
            ))}
          </Toolbar.ToggleGroup>
        </Toolbar.Root>
      </Panel.Header>
      <Panel.Body>
        {arrangement === 'hypercube' ? (
          <ServiceHypercube hostId={HOST_ID} services={services} />
        ) : (
          <ServiceGraphView hostId={HOST_ID} services={services} arrangement={arrangement} orientation='horizontal' />
        )}
      </Panel.Body>
    </Panel.Root>
  );
};
