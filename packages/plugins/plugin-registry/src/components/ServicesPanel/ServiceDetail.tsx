//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Button from '@dxos/react-ui/Button';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Icon from '@dxos/react-ui/Icon';
import * as Layout from '@dxos/react-ui/Layout';
import * as Typography from '@dxos/react-ui/Typography';
import * as Util from '@dxos/react-ui/Util';

import { RegistryNamespace } from '../../namespace.ts';
import { type CredentialState, type RegistryRow, type ServiceView, needsCredential } from '../../services.ts';
import { Detail } from '../Detail/index.ts';
import { authLabel } from './ServiceResults.tsx';

export type ServiceDetailProps = {
  service: ServiceView;
  /** The source that listed it. */
  registry?: RegistryRow;
  /** Whether the space holds the credential a call needs; read only for a listing that needs one. */
  credential?: CredentialState;
  /** The `AccessToken` source the credential is looked up under; without one no credential state is shown. */
  credentialSource?: string;
  compact?: boolean;
  onClose?: () => void;
};

/** One listing: what it does, its methods with their parameters, what a call costs, and what it needs to run. */
export const ServiceDetail = Util.composable<HTMLDivElement, ServiceDetailProps>(
  ({ service, registry, credential, credentialSource, compact, onClose, ...props }, forwardedRef) => {
    const { t } = Hooks.useTranslation(RegistryNamespace.key);
    return (
      <Detail.Root {...Util.composableProps(props)} compact={compact} data-testid='services.detail' ref={forwardedRef}>
        <Detail.Header
          icon={registry?.icon ?? 'ph--plug--regular'}
          hue={registry?.hue}
          compact={compact}
          title={service.title}
          action={
            onClose && (
              <Button.Root variant='ghost' iconOnly icon='ph--x--regular' label={t('close.label')} onClick={onClose} />
            )
          }
          subtitle={
            <>
              <span className='font-mono'>{service.key}</span>
              {service.version && <span>{service.version}</span>}
              {registry && (
                <span className='dx-tag dx-tag-inline' data-hue='info'>
                  {registry.name}
                </span>
              )}
            </>
          }
        />

        {service.description && (
          <Detail.Section title={t('description.label')}>
            <Typography.Text tone='muted'>{service.description}</Typography.Text>
          </Detail.Section>
        )}

        <Detail.Section title={t('services.methods.label')}>
          {service.methods.length === 0 && (
            <Typography.Text tone='muted'>{t('services.methods.empty.message')}</Typography.Text>
          )}
          {service.methods.map((method) => (
            <Layout.Flex key={method.name} column data-testid={`services.method.${method.name}`}>
              <Typography.Text mono>
                {method.name}(
                {method.parameters
                  .map((parameter) => (method.required.includes(parameter) ? parameter : `${parameter}?`))
                  .join(', ')}
                )
              </Typography.Text>
              {method.summary && (
                <Typography.Text tone='muted' lines={2}>
                  {method.summary}
                </Typography.Text>
              )}
            </Layout.Flex>
          ))}
        </Detail.Section>

        <Detail.Section title={t('services.pricing.label')}>
          {service.pricing.length === 0 && !service.price && (
            <Typography.Text tone='muted'>{t('services.pricing.empty.message')}</Typography.Text>
          )}
          {service.price && <Typography.Text data-testid='services.detail.price'>{service.price}</Typography.Text>}
          {service.pricing.length > 0 && (
            <Layout.Grid cols={['min', 'fill']} classNames='gap-x-4 gap-y-1 text-sm'>
              {service.pricing.map(([label, value]) => (
                <Row key={label} label={label} value={value} />
              ))}
            </Layout.Grid>
          )}
        </Detail.Section>

        <Detail.Section title={t('services.access.label')}>
          <Layout.Flex align='center' gap='sm'>
            <Icon.Icon icon={needsCredential(service) ? 'ph--key--regular' : 'ph--lock-open--regular'} size='sm' />
            <Typography.Text>{authLabel(service.auth, t)}</Typography.Text>
          </Layout.Flex>
          {needsCredential(service) && credential && credentialSource && (
            <Layout.Flex align='center' gap='sm' data-testid='services.detail.credential' data-state={credential}>
              <Icon.Icon
                icon={
                  credential === 'present'
                    ? 'ph--check-circle--regular'
                    : credential === 'missing'
                      ? 'ph--warning-circle--regular'
                      : 'ph--circle-notch--regular'
                }
                classNames={
                  credential === 'present'
                    ? 'text-success-text'
                    : credential === 'missing'
                      ? 'text-warning-text'
                      : 'text-fg-subtle'
                }
                size='sm'
              />
              <Typography.Text tone={credential === 'checking' ? 'muted' : undefined}>
                {t(`services.credential.${credential}.message`, { source: credentialSource })}
              </Typography.Text>
            </Layout.Flex>
          )}
        </Detail.Section>

        {(service.url || service.categories.length > 0) && (
          <Detail.Section title={t('resources.label')}>
            {service.url && <Detail.Link href={service.url}>{t('services.source.label')}</Detail.Link>}
            {service.categories.length > 0 && (
              <Layout.Flex wrap gap='xs'>
                {service.categories.map((category) => (
                  <Detail.Chip key={category} id={category} name={category} />
                ))}
              </Layout.Flex>
            )}
          </Detail.Section>
        )}
      </Detail.Root>
    );
  },
);

ServiceDetail.displayName = 'ServiceDetail';

const Row = ({ label, value }: { label: string; value: string }) => (
  <>
    <Typography.Text tone='muted' classNames='whitespace-nowrap'>
      {label}
    </Typography.Text>
    <Typography.Text mono>{value}</Typography.Text>
  </>
);
