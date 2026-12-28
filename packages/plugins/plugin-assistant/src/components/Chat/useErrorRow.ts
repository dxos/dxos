//
// Copyright 2026 DXOS.org
//

import { useMemo } from 'react';

import { Obj } from '@dxos/echo';
import { type ErrorRow, errorTag } from '@dxos/react-ui-assistant';
import * as Hooks from '@dxos/react-ui/Hooks';
import { Message } from '@dxos/types';

import { AiUsageQuotaError, PromptNotSentError } from '../../chat-model/index.ts';
import { AssistantNamespace } from '../../namespace.ts';

export type UseErrorRowOptions = {
  /** The failure of the last request, as `parseError` describes it. */
  error?: Error;
  /** Offers to run the request again. */
  retryable?: boolean;
  /** Offers the usage dashboard when the request was over quota. */
  viewUsage?: boolean;
};

/** The transient message that ends the thread with a failed request; it is never written to the feed. */
export const useErrorRow = ({
  error,
  retryable = false,
  viewUsage = false,
}: UseErrorRowOptions): Message.Message | undefined => {
  const { t } = Hooks.useTranslation(AssistantNamespace.key);
  return useMemo(() => {
    if (!error) {
      return undefined;
    }

    const actions: ErrorRow['actions'] = [
      ...(retryable ? [{ action: 'retry' as const, label: t('retry-request.label') }] : []),
      ...(viewUsage && error instanceof AiUsageQuotaError
        ? [{ action: 'view-usage' as const, label: t(error.action.labelKey) }]
        : []),
    ];
    return Obj.make(Message.Message, {
      created: new Date().toISOString(),
      sender: { role: 'assistant' },
      blocks: [
        {
          _tag: 'text',
          text: errorTag({
            title: t(PromptNotSentError.is(error) ? 'prompt-not-sent.label' : 'ai-service-error.label'),
            message: error.message,
            actions,
          }),
        },
      ],
    });
  }, [error, retryable, viewUsage, t]);
};
