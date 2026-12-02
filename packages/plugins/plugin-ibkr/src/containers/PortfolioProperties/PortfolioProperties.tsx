//
// Copyright 2026 DXOS.org
//

import React, { useCallback, useMemo, useState } from 'react';

import type * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as Operation from '@dxos/compute/Operation';
import * as Trigger from '@dxos/compute/Trigger';
import { Filter, Obj, Query } from '@dxos/echo';
import { useObject, useQuery } from '@dxos/echo-react';
import type * as Finance from '@dxos/plugin-finance/Finance';
import { Form } from '@dxos/react-ui-form';
import * as Field from '@dxos/react-ui/Field';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Input from '@dxos/react-ui/Input';

import { IbkrNamespace } from '../../namespace.ts';
import { createDailySyncTrigger, findSyncOperation, findSyncTrigger } from '../../sync.ts';

export type PortfolioPropertiesProps = AppSurface.ObjectPropertiesProps<Finance.Portfolio>;

/**
 * Properties panel for an Interactive Brokers portfolio, mirroring the Gmail mailbox properties: a single toggle
 * that creates the portfolio's daily sync trigger on first enable and enables/disables it thereafter.
 */
export const PortfolioProperties = ({ subject }: PortfolioPropertiesProps) => {
  const { t } = Hooks.useTranslation(IbkrNamespace.key);
  const db = useMemo(() => Obj.getDatabase(subject), [subject]);
  const [pending, setPending] = useState(false);

  const triggers = useQuery(db, Query.select(Filter.type(Trigger.Trigger)));
  const operations = useQuery(db, Query.select(Filter.type(Operation.PersistentOperation)));
  const syncTrigger = useMemo(() => findSyncTrigger(triggers, operations, subject), [triggers, operations, subject]);
  const [syncEnabled, setSyncEnabled] = useObject(syncTrigger, 'enabled');

  const handleToggleSync = useCallback(() => {
    if (!db) {
      return;
    }
    // First enable creates the trigger (reusing an orphaned operation if present); later toggles flip it.
    if (syncTrigger) {
      setSyncEnabled((enabled) => !enabled);
      return;
    }
    setPending(true);
    try {
      createDailySyncTrigger(db, subject, findSyncOperation(operations, subject));
    } finally {
      setPending(false);
    }
  }, [db, subject, syncTrigger, operations, setSyncEnabled]);

  return (
    <Form.FieldSet>
      <Field.Root>
        <Field.Label>{t('daily-sync.label')}</Field.Label>
        <Input.Switch checked={syncEnabled ?? false} disabled={pending} onCheckedChange={() => handleToggleSync()} />
      </Field.Root>
    </Form.FieldSet>
  );
};

PortfolioProperties.displayName = 'PortfolioProperties';
