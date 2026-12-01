//
// Copyright 2026 DXOS.org
//

import React, { useState } from 'react';

import { type ServiceRuntime } from '@dxos/compute-runtime';
import type * as ServiceResolver from '@dxos/compute/ServiceResolver';
import { ServiceCard } from '@dxos/react-ui-trace';
import * as Button from '@dxos/react-ui/Button';
import * as Input from '@dxos/react-ui/Input';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Select from '@dxos/react-ui/Select';
import * as Tag from '@dxos/react-ui/Tag';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import { LANGUAGES, PREBAKED_PHRASES } from '../testing/index.ts';
import { useServiceMesh } from './ServiceMeshContext.tsx';

const ROUTES: { value: ServiceRuntime.Route; label: string }[] = [
  { value: 'local', label: 'Local phrasebook' },
  { value: 'remote', label: 'Remote AI translator' },
  { value: 'auto', label: 'Gateway (local first)' },
];

const LANGUAGE_ITEMS = LANGUAGES.map((language) => ({ value: language, label: language }));

/** Story module: a form that sends a translation to the translator the route picks. */
export const TranslateControlModule = () => {
  const { ready, busy, outcome, history, system, translate, resolveSystem } = useServiceMesh();
  const [text, setText] = useState(PREBAKED_PHRASES[1]);
  const [language, setLanguage] = useState<string>(LANGUAGES[0]);
  const [route, setRoute] = useState<ServiceRuntime.Route>('local');

  return (
    <Panel.Root>
      <Panel.Header>
        <Toolbar.Root>
          <Toolbar.Text>Translate</Toolbar.Text>
        </Toolbar.Root>
      </Panel.Header>
      <Panel.Body>
        <ScrollArea.Root>
          <ScrollArea.Viewport>
            <div className='flex flex-col gap-3 p-3'>
              <Input.Textarea
                value={text}
                rows={3}
                placeholder='Text to translate'
                onChange={(event) => setText(event.target.value)}
                data-testid='translate-text'
              />
              <div className='flex flex-wrap gap-1'>
                {PREBAKED_PHRASES.map((phrase) => (
                  <Tag.Tag key={phrase} hue='neutral' onClick={() => setText(phrase)} data-testid='translate-phrase'>
                    {phrase}
                  </Tag.Tag>
                ))}
              </div>
              <div className='grid grid-cols-[6rem_1fr] items-center gap-2'>
                <span className='text-sm text-fg-muted'>Language</span>
                <Select.Root
                  items={LANGUAGE_ITEMS}
                  value={[language]}
                  onValueChange={({ value: [value] }) => value && setLanguage(value)}
                >
                  <Select.Trigger data-testid='translate-language' />
                  <Select.Content>
                    {LANGUAGE_ITEMS.map((item) => (
                      <Select.Item key={item.value} item={item} />
                    ))}
                  </Select.Content>
                </Select.Root>
                <span className='text-sm text-fg-muted'>Translator</span>
                <Select.Root
                  items={ROUTES}
                  value={[route]}
                  onValueChange={({ value: [value] }) => {
                    const next = ROUTES.find((item) => item.value === value);
                    if (next) {
                      setRoute(next.value);
                    }
                  }}
                >
                  <Select.Trigger data-testid='translate-route' />
                  <Select.Content>
                    {ROUTES.map((item) => (
                      <Select.Item key={item.value} item={item} />
                    ))}
                  </Select.Content>
                </Select.Root>
              </div>
              <Button.Root
                icon='ph--translate--regular'
                label={busy ? 'Translating…' : 'Translate'}
                variant='primary'
                disabled={!ready || busy || text.trim().length === 0}
                onClick={() => translate({ text, language, route })}
                data-testid='translate-submit'
              />

              {outcome && (
                <div className='flex flex-col gap-1 p-2 rounded-sm bg-group-surface' data-testid='translate-outcome'>
                  {outcome.result.ok ? (
                    <>
                      <p className='text-lg' data-testid='translate-result'>
                        {outcome.result.text}
                      </p>
                      <p className='text-sm text-fg-muted' data-testid='translate-by'>
                        by {outcome.result.by}
                      </p>
                    </>
                  ) : (
                    <p className='text-error-text' data-testid='translate-error'>
                      {outcome.result.error}
                    </p>
                  )}
                  {outcome.detected && (
                    <p className='text-sm text-fg-muted' data-testid='translate-detected'>
                      Detected: {outcome.detected} (local detector → remote AI)
                    </p>
                  )}
                </div>
              )}

              <div className='flex flex-col gap-1'>
                <span className='text-sm text-fg-muted'>Resolve through the gateway</span>
                {(['ProcessManager', 'Database'] as const).map((name) => (
                  <div key={name} className='flex items-center gap-2'>
                    <Button.Root
                      icon='ph--magnifying-glass--regular'
                      label={name}
                      disabled={!ready}
                      onClick={() => resolveSystem(name)}
                      data-testid={`resolve-${name}`}
                    />
                    <span className='text-sm font-mono truncate' data-testid={`resolved-${name}`}>
                      {system[name]}
                    </span>
                  </div>
                ))}
              </div>

              {history.length > 0 && (
                <div className='flex flex-col gap-1' data-testid='translate-history'>
                  <span className='text-sm text-fg-muted'>History (in the space's database)</span>
                  {history.map((entry, index) => (
                    <p key={index} className='text-sm'>
                      <span className='text-fg-muted'>{entry.source}</span> → {entry.text}{' '}
                      <span className='text-fg-muted'>({entry.language})</span>
                    </p>
                  ))}
                </div>
              )}
            </div>
          </ScrollArea.Viewport>
        </ScrollArea.Root>
      </Panel.Body>
    </Panel.Root>
  );
};

const ServiceList = ({
  title,
  services,
  testId,
}: {
  title: string;
  services: readonly ServiceResolver.ServiceInfo[];
  testId: string;
}) => (
  <Panel.Root>
    <Panel.Header>
      <Toolbar.Root>
        <Toolbar.Text>
          {title}: {services.length}
        </Toolbar.Text>
      </Toolbar.Root>
    </Panel.Header>
    <Panel.Body>
      <ScrollArea.Root>
        <ScrollArea.Viewport>
          <div className='flex flex-col gap-2 p-2' data-testid={testId}>
            {services.map((service) => (
              <ServiceCard key={service.id} service={service} />
            ))}
          </div>
        </ScrollArea.Viewport>
      </ScrollArea.Root>
    </Panel.Body>
  </Panel.Root>
);

/** Story module: the local host's services, read from its runtime by reference. */
export const LocalServicesModule = () => {
  const { local } = useServiceMesh();
  return <ServiceList title='Local services' services={local} testId='local-services' />;
};

/** Story module: the remote host's services, read from its catalog over rpc. */
export const RemoteServicesModule = () => {
  const { remote } = useServiceMesh();
  return <ServiceList title='Remote services (EDGE)' services={remote} testId='remote-services' />;
};
