//
// Copyright 2026 DXOS.org
//
// @vitest-environment happy-dom

import { renderHook } from '@testing-library/react';
import React, { type PropsWithChildren } from 'react';
import { describe, test } from 'vitest';

import { isErrorRow } from '@dxos/react-ui-assistant';
import * as Theme from '@dxos/react-ui/Theme';

import { translations } from '#translations';

import { AiUsageQuotaError, PromptNotSentError, parseError } from '../../chat-model/index.ts';
import { type UseErrorRowOptions, useErrorRow } from './useErrorRow.ts';

describe('useErrorRow', () => {
  // The real translations, whose `t` is stable between renders as it is in the app.
  const wrapper = ({ children }: PropsWithChildren) => (
    <Theme.TranslationsProvider resourceExtensions={translations}>{children}</Theme.TranslationsProvider>
  );
  const setup = (options: UseErrorRowOptions) =>
    renderHook((props: UseErrorRowOptions) => useErrorRow(props), { initialProps: options, wrapper });

  test('a failed request is a row with its message and Retry', ({ expect }) => {
    const { result } = setup({ error: new Error('Invalid request.'), retryable: true, viewUsage: true });
    expect(result.current && isErrorRow(result.current)).toBe(true);
    expect(payload(result.current).title).toBe('AI service error');
    expect(payload(result.current).message).toBe('Invalid request.');
    expect(actions(result.current)).toEqual([['retry', 'Retry']]);
  });

  test('a prompt held back by an unsaved change says so, and offers Retry', ({ expect }) => {
    const { result } = setup({ error: parseError(new PromptNotSentError()), retryable: true });
    expect(payload(result.current).title).toBe('Message not sent');
    expect(payload(result.current).message).toContain('was not saved');
    expect(actions(result.current)).toEqual([['retry', 'Retry']]);
  });

  test('a request over quota offers the usage dashboard, where the chat has one', ({ expect }) => {
    const error = parseError('Quota exhausted');
    expect(error).toBeInstanceOf(AiUsageQuotaError);
    const { result, rerender } = setup({ error, viewUsage: true });
    expect(actions(result.current)).toEqual([['view-usage', 'View usage']]);
    rerender({ error, viewUsage: false });
    expect(actions(result.current)).toEqual([]);
  });

  test('the row goes when the error does, and keeps its identity until then', ({ expect }) => {
    const error = new Error('Invalid request.');
    const { result, rerender } = setup({ error, retryable: true });
    const row = result.current;
    rerender({ error, retryable: true });
    expect(result.current).toBe(row);
    rerender({});
    expect(result.current).toBeUndefined();
  });
});

/** The payload the row's widget renders. */
const payload = (row: ReturnType<typeof useErrorRow>) => {
  const block = row?.blocks[0];
  const [, json] = (block?._tag === 'text' ? block.text : '').match(/^<host-error-\w+>(.*)<\/host-error-\w+>$/) ?? [];
  return JSON.parse(json ?? 'null');
};

const actions = (row: ReturnType<typeof useErrorRow>) =>
  payload(row)?.actions.map(({ action, label }: { action: string; label: string }) => [action, label]);
