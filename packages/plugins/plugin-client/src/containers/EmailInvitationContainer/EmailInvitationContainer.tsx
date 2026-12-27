//
// Copyright 2026 DXOS.org
//

import { useAtom } from '@effect/atom-react/Hooks';
import * as Effect from 'effect/Effect';
import React, { type FormEvent, useRef, useState } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as Account from '@dxos/app-toolkit/Account';
import type * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { Context } from '@dxos/context';
import * as EffectEx from '@dxos/effect/EffectEx';
import { log } from '@dxos/log';
import { Form } from '@dxos/react-ui-form';
import * as Button from '@dxos/react-ui/Button';
import * as Field from '@dxos/react-ui/Field';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Input from '@dxos/react-ui/Input';
import * as Layout from '@dxos/react-ui/Layout';
import * as SystemButton from '@dxos/react-ui/SystemButton';

import { AccountCache, ClientCapabilities } from '#types';

import { useCanAdmitMembers, useHubHttpClient } from '../../hooks/index.ts';
import { ClientNamespace } from '../../namespace.ts';

type Created = { link: string; email: string; newAccount: boolean };

export type EmailInvitationContainerProps = AppSurface.EmailInvitationData;

/** Makes a link that brings one person into the space, and lets them create an account if they have none. */
export const EmailInvitationContainer = ({ space, createLink }: EmailInvitationContainerProps) => {
  const { t } = UiHooks.useTranslation(ClientNamespace.key);
  const [cache, setCache] = useAtom(Hooks.useCapability(ClientCapabilities.AccountCache));
  const hub = useHubHttpClient();
  const canAdmit = useCanAdmitMembers(space);
  const [email, setEmail] = useState('');
  const [created, setCreated] = useState<Created>();
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const issuedRef = useRef(false);

  UiHooks.useAsyncEffect(async () => {
    if (!hub) {
      return;
    }
    await EffectEx.runPromise(
      Effect.tryPromise(() => hub.getAccount(new Context())).pipe(
        Effect.match({
          onSuccess: (account) => {
            // Read before an invitation was issued, the account still counts it as unspent.
            if (!issuedRef.current) {
              setCache((prev) => ({ ...prev, account, fetchedAt: Date.now() }));
            }
          },
          onFailure: (error) => {
            // Offline, the cached account still says how many invitations were left.
            if (Account.isAccountMissing(error)) {
              setCache((prev) => ({ ...prev, account: undefined, fetchedAt: Date.now() }));
            }
          },
        }),
      ),
    );
  }, [hub, setCache]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const address = email.trim();
    if (!hub || pending) {
      return;
    }

    setPending(true);
    setError(undefined);
    await EffectEx.runPromise(
      Account.createInvitationLink({ hub, email: address, createLink: Effect.tryPromise(() => createLink()) }).pipe(
        Effect.match({
          onSuccess: ({ link, code }) => {
            if (code) {
              issuedRef.current = true;
              setCache((prev) => AccountCache.recordIssuedInvitation(prev, code));
            }
            setCreated({ link, email: address, newAccount: code !== undefined });
          },
          onFailure: (error) => {
            const exhausted = Account.accountErrorType(error) === 'no_invitations_remaining';
            if (!exhausted) {
              log.catch(error);
            }
            const message = exhausted
              ? t('email-invitation-exhausted.message', { email: address })
              : t('email-invitation-failed.message');
            setError(
              error instanceof Account.InvitationCleanupError
                ? `${message} ${t('email-invitation-leftover.message')}`
                : message,
            );
          },
        }),
        Effect.ensuring(Effect.sync(() => setPending(false))),
      ),
    );
  };

  // Only an account can issue the invitation, and a deployment without Hub has no accounts.
  if (!hub || !cache.account) {
    return null;
  }

  return (
    <Form.FieldSet label={t('email-invitation.label')} description={t('email-invitation.description')}>
      <Field.Root invalid={error !== undefined} data-testid='emailInvitation'>
        <Layout.Flex asChild gap='sm'>
          <form onSubmit={handleSubmit}>
            <Input.Root
              type='email'
              required
              placeholder={t('email-invitation.placeholder')}
              aria-label={t('email-invitation.placeholder')}
              value={email}
              disabled={!canAdmit || pending}
              onChange={(event) => {
                setEmail(event.target.value);
                setCreated(undefined);
                setError(undefined);
              }}
              data-testid='emailInvitation.email'
            />
            <Button.Root
              type='submit'
              disabled={!canAdmit || pending || created !== undefined || !email.trim()}
              data-testid='emailInvitation.create'
            >
              {t('email-invitation-create.label')}
            </Button.Root>
          </form>
        </Layout.Flex>
        <Field.ErrorText data-testid='emailInvitation.error'>{error}</Field.ErrorText>
        {!error && !created && (
          <Field.HelperText>
            {t('email-invitation-remaining.message', { count: cache.account.invitationsRemaining })}
          </Field.HelperText>
        )}
      </Field.Root>
      {created && (
        <Layout.Container gap='sm' gutter='none' role='status'>
          <p className='text-fg-muted'>
            {t(created.newAccount ? 'email-invitation-new.message' : 'email-invitation-existing.message', {
              email: created.email,
            })}
          </p>
          <Field.Root readOnly>
            <Layout.Flex gap='sm'>
              <Input.Root
                readOnly
                aria-label={t('email-invitation.label')}
                value={created.link}
                data-testid='emailInvitation.link'
              />
              <SystemButton.Clipboard value={created.link} data-testid='emailInvitation.copy' />
            </Layout.Flex>
          </Field.Root>
        </Layout.Container>
      )}
    </Form.FieldSet>
  );
};

EmailInvitationContainer.displayName = 'EmailInvitationContainer';
