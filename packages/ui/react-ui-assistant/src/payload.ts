//
// Copyright 2026 DXOS.org
//

import { type CreateReplacerProps, createReplacer, safeStringify } from '@dxos/util';

/** Longer than this, JSON rendering truncates a string, so a text field is shown as text instead. */
const MAX_JSON_STRING_LENGTH = 128;

/** How much of a tool payload its JSON shows. */
export const PAYLOAD_REPLACER: CreateReplacerProps = {
  maxDepth: 3,
  maxArrayLen: 10,
  maxStringLen: MAX_JSON_STRING_LENGTH,
};

/** Lines a tool payload takes as the tool widget shows it: its text fields as text, anything else as cut-down JSON. */
export const countPayloadLines = (data: unknown): number => {
  const fields = multilineFields(data);
  if (fields) {
    const captions = fields.length > 1 ? fields.length : 0;
    return fields.reduce((lines, [, value]) => lines + value.split('\n').length, captions);
  }
  return (safeStringify(data, createReplacer(PAYLOAD_REPLACER)) ?? '').split('\n').length;
};

/**
 * A string, or the entries of a record whose fields are all strings, when one spans lines or runs
 * long — a code-mode `eval`'s `code` and its printed output. JSON would escape every newline onto
 * one line and cut the string short, so these render as the text they are.
 */
export const multilineFields = (data: unknown): [string, string][] | undefined => {
  if (typeof data === 'string') {
    return isMultiline(data) ? [['', data]] : undefined;
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    return undefined;
  }
  const entries = Object.entries(data);
  const strings = entries.flatMap(([key, value]): [string, string][] =>
    typeof value === 'string' ? [[key, value]] : [],
  );
  return strings.length > 0 && strings.length === entries.length && strings.some(([, value]) => isMultiline(value))
    ? strings
    : undefined;
};

const isMultiline = (value: string): boolean => value.includes('\n') || value.length > MAX_JSON_STRING_LENGTH;
