//
// Copyright 2026 DXOS.org
//

import React, { useEffect, useState } from 'react';

import { AiContext } from '@dxos/assistant';
import { type ReadOnlyEvent } from '@dxos/async';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Toast from '@dxos/react-ui/Toast';

import { AssistantNamespace } from '../../namespace.ts';
import { type ChatEvent } from './events.ts';

export type ChatErrorToastProps = {
  event: ReadOnlyEvent<ChatEvent>;
  /** The conversation whose skills, objects and connectors the chat's controls change. */
  context?: AiContext.Binder;
};

/**
 * Tells of an error of the chat's own controls: a slash command, an answered request, or a change to what the chat can
 * use that was not saved. A failed request is a row of the thread instead.
 */
export const ChatErrorToast = ({ event, context }: ChatErrorToastProps) => {
  const { t } = Hooks.useTranslation(AssistantNamespace.key);
  const [error, setError] = useState<Error>();
  useEffect(() => event.on((ev) => ev.type === 'error' && setError(ev.error)), [event]);
  useEffect(() => context?.subscribeFailures(setError), [context]);
  const notSaved = AiContext.BindingNotSavedError.is(error);

  return (
    <Toast.Root
      data-testid='assistant.error-toast'
      open={!!error}
      duration={20_000}
      onOpenChange={(open) => !open && setError(undefined)}
    >
      <Toast.Header icon='ph--warning--regular'>
        {t(notSaved ? 'context-not-saved.label' : 'ai-service-error.label')}
      </Toast.Header>
      <Toast.Description>{notSaved ? t('context-not-saved.message') : error?.message}</Toast.Description>
    </Toast.Root>
  );
};
