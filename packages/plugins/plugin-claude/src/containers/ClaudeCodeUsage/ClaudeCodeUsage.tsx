//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import React, { useEffect, useState } from 'react';

import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import { type Connection } from '@dxos/link';
import { isManagedAccessToken } from '@dxos/protocols';
import { Form } from '@dxos/react-ui-form';
import * as Button from '@dxos/react-ui/Button';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Status from '@dxos/react-ui/Status';

import { type Limit, getUsage, toLimits } from '../../api/usage.ts';
import { ClaudeNamespace } from '../../namespace.ts';

const formatReset = (date: Date) =>
  date.toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });

export type ClaudeCodeUsageProps = {
  connection: Connection.Connection;
};

/** The Claude subscription's plan usage, as Claude Code's `/usage` shows it: each limit, how much is used, and when it resets. */
export const ClaudeCodeUsage = ({ connection }: ClaudeCodeUsageProps) => {
  const { t } = UiHooks.useTranslation(ClaudeNamespace.key);
  const token = connection.accessToken?.target?.token;
  // A server-custodied token holds a placeholder here, which the usage endpoint cannot take.
  const readable = token !== undefined && !isManagedAccessToken(token) ? token : undefined;
  const [limits, setLimits] = useState<Limit[]>();
  // Shown in the section rather than as a toast: it repeats on every visit to the page.
  const [failure, setFailure] = useState<'scope' | 'error'>();
  const load = ToolkitHooks.useAction(
    () =>
      readable === undefined
        ? Effect.void
        : getUsage(readable).pipe(
            Effect.tap((usage) =>
              Effect.sync(() => {
                setFailure(undefined);
                setLimits(toLimits(usage));
              }),
            ),
            // The endpoint wants the `user:profile` scope, which a `claude setup-token` token never has.
            Effect.tapError((error) => Effect.sync(() => setFailure(error.status === 403 ? 'scope' : 'error'))),
          ),
    { errorToast: false },
  );
  const { run, cancel } = load;
  // A request for a replaced token is cancelled, so its limits never land under the new one.
  useEffect(() => {
    cancel();
    run();
  }, [run, cancel, readable]);

  if (readable === undefined) {
    return null;
  }

  return (
    <Form.FieldSet
      label={t('plan-usage.label')}
      actions={
        <Button.Root
          variant='ghost'
          iconOnly
          icon='ph--arrow-clockwise--regular'
          label={t('plan-usage-refresh.label')}
          disabled={load.pending}
          onClick={() => run()}
        />
      }
    >
      {failure ? (
        <Status.Empty>
          {t(failure === 'scope' ? 'plan-usage-scope.label' : 'plan-usage-unavailable.label')}
        </Status.Empty>
      ) : limits === undefined ? (
        <Status.Empty>{t(load.pending ? 'plan-usage-loading.label' : 'plan-usage-unavailable.label')}</Status.Empty>
      ) : limits.length === 0 ? (
        <Status.Empty>{t('plan-usage-empty.label')}</Status.Empty>
      ) : (
        limits.map((limit) => {
          const percent = Math.round(limit.used * 100);
          return (
            <Form.Field
              key={limit.label}
              standalone
              label={t(`plan-usage-${limit.label}.label`)}
              description={
                limit.resetsAt
                  ? t('plan-usage-used-resets.label', { percent, resetsAt: formatReset(limit.resetsAt) })
                  : t('plan-usage-used.label', { percent })
              }
            >
              <Status.Progress value={limit.used} label={t('plan-usage-used.label', { percent })} />
            </Form.Field>
          );
        })
      )}
    </Form.FieldSet>
  );
};
