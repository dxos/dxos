//
// Copyright 2026 DXOS.org
//

import React, { useCallback, useState } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import { Obj, Ref } from '@dxos/echo';
import type * as Mailbox from '@dxos/plugin-inbox/Mailbox';
import * as Button from '@dxos/react-ui/Button';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Input from '@dxos/react-ui/Input';
import * as Select from '@dxos/react-ui/Select';

import { DebugOperation } from '#types';

import { DebugNamespace } from '../../namespace.ts';
import { DebugSection } from './DebugSection.tsx';

const DATASETS = DebugOperation.SampleMailDataset.literals;
const TOAST_DURATION = 5_000;

export type SampleMailPanelProps = { object: Mailbox.Mailbox };

/** Appends a count of a sample space's mail to the mailbox's feed, for filling an inbox a pipeline watches. */
export const SampleMailPanel = ({ object }: SampleMailPanelProps) => {
  const { t } = UiHooks.useTranslation(DebugNamespace.key);
  const { invokePromise } = Hooks.useOperationInvoker();
  const [count, setCount] = useState(DebugOperation.DEFAULT_SAMPLE_MAIL_COUNT);
  const [dataset, setDataset] = useState<DebugOperation.SampleMailDataset>('triage');
  const [pending, setPending] = useState(false);
  const valid = Number.isInteger(count) && count >= 1 && count <= DebugOperation.MAX_SAMPLE_MAIL_COUNT;

  const handleAdd = useCallback(async () => {
    setPending(true);
    const { data } = await invokePromise(
      DebugOperation.AddSampleMail,
      { mailbox: Ref.make(object), dataset, count },
      {
        spaceId: Obj.getDatabase(object)?.spaceId,
        notify: { error: ['sample-mail-panel.error.title', { ns: DebugNamespace.key }] },
      },
    );
    setPending(false);
    if (data) {
      // The count is known only from the result, which `notify` labels cannot carry.
      await invokePromise(LayoutOperation.AddToast, {
        id: `${DebugNamespace.key}/sample-mail`,
        icon: 'ph--envelope-simple--regular',
        duration: TOAST_DURATION,
        title: ['sample-mail-panel.toast.title', { ns: DebugNamespace.key }],
        description: ['sample-mail-panel.toast.description', { ns: DebugNamespace.key, count: data.ids.length }],
      });
    }
  }, [invokePromise, object, dataset, count]);

  return (
    <DebugSection title={t('sample-mail-panel.title')}>
      <dt className='text-description self-center'>{t('sample-mail-panel.count.label')}</dt>
      <dd>
        <Input.Root
          type='number'
          min={1}
          max={DebugOperation.MAX_SAMPLE_MAIL_COUNT}
          value={Number.isNaN(count) ? '' : count}
          onChange={(event) => setCount(parseInt(event.target.value, 10))}
          aria-label={t('sample-mail-panel.count.label')}
          data-testid='debug.sampleMail.count'
        />
      </dd>
      <dt className='text-description self-center'>{t('sample-mail-panel.dataset.label')}</dt>
      <dd>
        <Select.Root
          value={[dataset]}
          onValueChange={({ value: [value] }) => {
            const next = DATASETS.find((candidate) => candidate === value);
            if (next) {
              setDataset(next);
            }
          }}
          items={DATASETS.map((value) => ({ value, label: t(`sample-mail-panel.dataset.${value}.label`) }))}
        >
          <Select.Trigger placeholder={t('sample-mail-panel.dataset.label')} data-testid='debug.sampleMail.dataset' />
          <Select.Content>
            {DATASETS.map((value) => (
              <Select.Item key={value} item={{ value, label: t(`sample-mail-panel.dataset.${value}.label`) }} />
            ))}
          </Select.Content>
        </Select.Root>
      </dd>
      <dt />
      <dd>
        <Button.Root
          icon='ph--envelope-simple--regular'
          label={t('sample-mail-panel.add.label')}
          disabled={!valid || pending}
          onClick={() => void handleAdd()}
          data-testid='debug.sampleMail.add'
        />
      </dd>
    </DebugSection>
  );
};
