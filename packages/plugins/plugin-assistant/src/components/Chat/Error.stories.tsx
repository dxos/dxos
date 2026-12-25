//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useMemo } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';

import { Obj } from '@dxos/echo';
import { ChatThread, type ChatThreadEvent } from '@dxos/react-ui-assistant';
import { translations as threadTranslations } from '@dxos/react-ui-assistant/translations';
import { useFeedModel } from '@dxos/react-ui-feed';
import { withLayout, withTheme } from '@dxos/react-ui/testing';
import { Message } from '@dxos/types';

import { translations } from '#translations';

import { AiUsageQuotaError, parseError } from '../../chat-model/index.ts';
import { useErrorRow } from './useErrorRow.ts';

type FailureThreadProps = {
  /**
   * Raw failure exactly as it reaches {@link parseError}. The agent runs in a separate process and its
   * failure cause is rendered to a string before it returns, so production typically surfaces a string
   * here (not a typed error); the scenarios below mirror that.
   */
  rawError: unknown;
  onEvent?: (event: ChatThreadEvent) => void;
};

/**
 * A thread whose last request failed, ended by the row `Chat.Thread` adds. Driving the real {@link parseError} and
 * {@link useErrorRow} keeps the text and the actions identical to production for each failure class.
 */
const FailureThread = ({ rawError, onEvent }: FailureThreadProps) => {
  const error = useMemo(() => parseError(rawError), [rawError]);
  const errorRow = useErrorRow({ error, retryable: !(error instanceof AiUsageQuotaError), viewUsage: true });
  const messages = useMemo(
    () => [
      Obj.make(Message.Message, {
        created: new Date().toISOString(),
        sender: { role: 'user' },
        blocks: [{ _tag: 'text', text: 'Expand each bullet.' }],
      }),
      ...(errorRow ? [errorRow] : []),
    ],
    [errorRow],
  );
  const model = useFeedModel(messages, { stops: 'prompt' });
  return (
    <ChatThread.Root model={model} onEvent={onEvent}>
      <ChatThread.Viewport />
    </ChatThread.Root>
  );
};

const meta = {
  title: 'plugins/plugin-assistant/components/Error',
  render: FailureThread,
  decorators: [withTheme(), withLayout({ layout: 'column' })],
  parameters: { layout: 'fullscreen', translations: [...translations, ...threadTranslations] },
  args: { onEvent: fn() },
} satisfies Meta<typeof FailureThread>;

export default meta;

type Story = StoryObj<typeof meta>;

/**
 * The over-quota (HTTP 429) failure — the case this story exists for. EDGE rejects the request and
 * `@effect/ai` surfaces an `HttpResponseError` whose message embeds the 429 status; the agent process
 * stringifies it before it reaches the chat. Previously this fell through to "An unexpected error
 * occurred."; it is now mapped to the actionable usage-limit message.
 */
export const QuotaExceeded: Story = {
  args: {
    rawError:
      'HttpResponseError: StatusCode: An HTTP response error occurred. (429 POST https://dev.dxos.network/ai/v1/messages)\nResponse Body: {"error":{"message":"You have exceeded your usage quota."}}',
  },
};

/** A configured model that the service does not recognize — the model name is surfaced to the user. */
export const ModelUnavailable: Story = {
  args: {
    rawError: "UnknownError: ChatCompletionsClient.streamText: model 'gemma3:27b' not found",
  },
};

/**
 * The model resolver chain rejecting the configured model before the request leaves the browser —
 * the user's fix is to pick a different model in settings, so the error names the one that failed.
 */
export const ModelNotResolved: Story = {
  args: {
    rawError: 'AiModelNotAvailableError: AI Model not available: dxn:com.anthropic.model.claude-opus-4-8.default',
  },
};

/** Any unrecognized failure falls back to a generic message rather than leaking implementation detail. */
export const UnexpectedError: Story = {
  args: {
    rawError: 'something unexpected blew up',
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByTestId('assistant.error', undefined, { timeout: 10_000 })).toBeVisible();
    await userEvent.click(await canvas.findByTestId('assistant.error.retry'));
    await expect(args.onEvent).toHaveBeenCalledWith({ type: 'retry' });
  },
};
