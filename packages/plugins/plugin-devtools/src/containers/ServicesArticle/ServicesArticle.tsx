//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Hooks from '@dxos/react-ui/Hooks';
import * as Panel from '@dxos/react-ui/Panel';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import { ServiceGraphView } from '../../components/ServiceGraph/index.ts';
import { DevtoolsNamespace } from '../../namespace.ts';
import { HOST_ID, useServices } from '../ServicesPanel/useServices.ts';

export type ServicesArticleProps = {
  role?: string;
};

/** The dependency graph of every service the app's resolver reaches, with the selected provider's card beside it. */
export const ServicesArticle = ({ role }: ServicesArticleProps) => {
  const { t } = Hooks.useTranslation(DevtoolsNamespace.key);
  const services = useServices();
  const remote = services.filter((service) => service.host !== HOST_ID).length;
  return (
    <Panel.Root role={role}>
      <Panel.Header>
        <Toolbar.Root>
          <Toolbar.Text>{t('services-count.label', { local: services.length - remote, remote })}</Toolbar.Text>
        </Toolbar.Root>
      </Panel.Header>
      <Panel.Body>
        <ServiceGraphView hostId={HOST_ID} services={services} orientation='horizontal' />
      </Panel.Body>
    </Panel.Root>
  );
};
