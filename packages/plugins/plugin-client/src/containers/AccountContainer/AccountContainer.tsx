//
// Copyright 2026 DXOS.org
//

import { useAtom, useAtomSet } from '@effect/atom-react/Hooks';
import React, { type FormEvent, useCallback, useState } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as Surface from '@dxos/app-framework/Surface';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import { Context } from '@dxos/context';
import { useIdentity } from '@dxos/halo-react';
import { Form } from '@dxos/react-ui-form';
import * as Banner from '@dxos/react-ui/Banner';
import * as Button from '@dxos/react-ui/Button';
import * as Field from '@dxos/react-ui/Field';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Icon from '@dxos/react-ui/Icon';
import * as Input from '@dxos/react-ui/Input';
import * as Layout from '@dxos/react-ui/Layout';

import { ClientCapabilities, ClientSurface } from '#types';

import { RESET_DIALOG } from '../../constants.ts';
import { useAccountUrl, useHubHttpClient } from '../../hooks/index.ts';
import { ClientNamespace } from '../../namespace.ts';

type AccountState = 'loading' | 'present' | 'missing' | 'error';

export const AccountContainer = () => {
  const { t } = UiHooks.useTranslation(ClientNamespace.key);
  const identity = useIdentity();
  const { invokePromise } = Hooks.useOperationInvoker();
  const accountCacheAtom = Hooks.useCapability(ClientCapabilities.AccountCache);
  const [cache] = useAtom(accountCacheAtom);
  const setCache = useAtomSet(accountCacheAtom);
  const [resendStatus, setResendStatus] = useState<string | null>(null);
  const [lookupState, setLookupState] = useState<AccountState>(cache.account ? 'present' : 'loading');
  // The cache also gains an account made elsewhere in the app, after the lookup here found none.
  const accountState: AccountState = cache.account ? 'present' : lookupState;
  const [requestEmail, setRequestEmail] = useState('');
  const [requestSubmitted, setRequestSubmitted] = useState(false);

  // Single shared instance keeps the VP-auth handshake (request → 401 → signed
  // retry) at one round-trip per session instead of one per panel.
  const hubHttp = useHubHttpClient();
  const { openAccountPage } = useAccountUrl();

  UiHooks.useAsyncEffect(async () => {
    if (!hubHttp) {
      return;
    }
    try {
      const account = await hubHttp.getAccount(new Context());
      setCache((prev) => ({ ...prev, account, fetchedAt: Date.now() }));
      setLookupState('present');
    } catch (err: any) {
      if (err?.data?.type === 'no_account') {
        setCache((prev) => ({ ...prev, account: undefined, fetchedAt: Date.now() }));
        setLookupState('missing');
      } else {
        setLookupState((prev) => (prev === 'present' ? 'present' : 'error'));
      }
    }
  }, [hubHttp, setCache]);

  const handleResend = useCallback(async () => {
    if (!hubHttp) {
      return;
    }
    try {
      const result = await hubHttp.resendVerificationEmail(new Context());
      if (result.sent) {
        setResendStatus(t('verification-sent.message'));
      } else if (result.cooldownSecondsRemaining) {
        setResendStatus(t('verification-cooldown.message', { seconds: result.cooldownSecondsRemaining }));
      } else {
        setResendStatus(t('verification-failed.message'));
      }
    } catch {
      setResendStatus(t('verification-failed.message'));
    }
  }, [hubHttp, t]);

  const handleRequestAccess = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const email = requestEmail.trim();
      if (!email || !hubHttp) {
        return;
      }
      try {
        const identityDid = identity?.did;
        await hubHttp.requestAccess(new Context(), { email, identityDid });
      } catch {
        // Surface a generic confirmation; failure details would leak signal.
      }
      setRequestSubmitted(true);
    },
    [hubHttp, identity, requestEmail],
  );

  // Opens the standard reset confirmation dialog. The `onBeforeReset` hook
  // deletes the hub account first; if that fails the reset is aborted so the
  // local identity is not wiped while the server record remains.
  const handleDeleteAccount = useCallback(() => {
    if (!hubHttp) {
      return;
    }
    void invokePromise(LayoutOperation.UpdateDialog, {
      subject: RESET_DIALOG,
      blockAlign: 'start',
      props: {
        mode: 'reset-storage',
        onBeforeReset: async () => {
          await hubHttp.deleteAccount(new Context());
          setCache(() => ({}));
        },
      },
    });
  }, [hubHttp, invokePromise, setCache]);

  const account = cache.account;

  return (
    <Form.Root variant='settings'>
      <Form.Viewport scroll>
        <Form.Content>
          <Form.FieldSet label={t('account-section.title')} description={t('account-section.description')}>
            {accountState === 'loading' ? null : accountState === 'missing' ? (
              <>
                <Banner.Root valence='warning'>
                  <Banner.Title icon='ph--warning--duotone'>{t('no-edge-access.title')}</Banner.Title>
                  <Banner.Body>{t('no-edge-access.description')}</Banner.Body>
                </Banner.Root>
                <Form.Field standalone label={t('request-access.label')} description={t('request-access.description')}>
                  {requestSubmitted ? (
                    <span className='text-sm text-fg-muted'>{t('access-request-submitted.message')}</span>
                  ) : (
                    <form onSubmit={handleRequestAccess} className='flex gap-2 items-center justify-end'>
                      <Field.Root>
                        <Input.Root
                          type='email'
                          required
                          placeholder={t('access-request-email.placeholder')}
                          value={requestEmail}
                          onChange={(event) => setRequestEmail(event.target.value)}
                          classNames='w-64 max-w-full min-w-0'
                        />
                      </Field.Root>
                      <Button.Root type='submit' size='sm'>
                        {t('request-access.label')}
                      </Button.Root>
                    </form>
                  )}
                </Form.Field>
                <Surface.Surface type={ClientSurface.AccountMissing} data={{}} />
              </>
            ) : accountState === 'error' && !account ? (
              <Banner.Root valence='error'>
                <Banner.Title icon='ph--cloud-x--duotone'>{t('account-offline.title')}</Banner.Title>
                <Banner.Body>{t('account-offline.description')}</Banner.Body>
              </Banner.Root>
            ) : account ? (
              <>
                <Form.Field standalone label={t('email.label')} description={account.email}>
                  {account.emailVerified ? (
                    <Icon.Icon
                      icon='ph--check-circle--duotone'
                      size='lg'
                      classNames='justify-self-end'
                      valence='success'
                    />
                  ) : (
                    <Layout.Flex column gap='xs' align='end'>
                      <Button.Root
                        icon='ph--paper-plane-tilt--regular'
                        label={t('resend-verification.label')}
                        onClick={handleResend}
                        size='sm'
                      />
                      {resendStatus ? <span className='text-xs text-fg-muted'>{resendStatus}</span> : null}
                    </Layout.Flex>
                  )}
                </Form.Field>
                <Form.Field standalone label={t('delete-account.label')} description={t('delete-account.description')}>
                  <Button.Root variant='destructive' onClick={handleDeleteAccount}>
                    {t('delete-account.label')}
                  </Button.Root>
                </Form.Field>
              </>
            ) : null}
          </Form.FieldSet>
          {account ? (
            <Form.FieldSet label={t('account-page-section.title')} description={t('account-page-section.description')}>
              <Form.Field
                standalone
                label={t('open-account-page.label')}
                description={t('open-account-page.description')}
              >
                <Button.Root
                  icon='ph--arrow-square-out--regular'
                  label={t('open-account-page.label')}
                  variant='default'
                  onClick={openAccountPage}
                />
              </Form.Field>
            </Form.FieldSet>
          ) : null}
        </Form.Content>
      </Form.Viewport>
    </Form.Root>
  );
};

AccountContainer.displayName = 'AccountContainer';
