//
// Copyright 2026 DXOS.org
//

import React, { useCallback, useState } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import { Form } from '@dxos/react-ui-form';
import * as Button from '@dxos/react-ui/Button';
import * as UiHooks from '@dxos/react-ui/Hooks';

import { DebugOperation } from '#types';

import { DebugNamespace } from '../../namespace.ts';

/** A row of the Account page for an identity without an account, which gives it a test account. */
export const TestAccountField = () => {
  const { t } = UiHooks.useTranslation(DebugNamespace.key);
  const { invokePromise } = Hooks.useOperationInvoker();
  const [pending, setPending] = useState(false);

  const handleCreate = useCallback(async () => {
    setPending(true);
    await invokePromise(DebugOperation.CreateTestAccount, {}, { notify: DebugOperation.CREATE_TEST_ACCOUNT_NOTIFY });
    setPending(false);
  }, [invokePromise]);

  return (
    <Form.Field standalone label={t('create-test-account.label')} description={t('create-test-account.description')}>
      <Button.Root
        size='sm'
        disabled={pending}
        onClick={handleCreate}
        data-testid='debugPlugin.createTestAccountButton'
      >
        {t('create-test-account.label')}
      </Button.Root>
    </Form.Field>
  );
};

TestAccountField.displayName = 'TestAccountField';
