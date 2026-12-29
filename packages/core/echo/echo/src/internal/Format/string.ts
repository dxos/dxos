//
// Copyright 2024 DXOS.org
//

import * as Schema from 'effect/Schema';

import * as SchemaAST from '@dxos/effect/SchemaAST';

import { FormatAnnotation, TypeFormat } from './types.ts';

/**
 * Email address (RFC 5321). The local part also allows an apostrophe, which real mail carries (`o'day@corp.com`).
 * https://datatracker.ietf.org/doc/html/rfc5321#section-4.1.2
 */
export const Email = Schema.String.pipe(
  Schema.check(Schema.isPattern(/^[a-zA-Z0-9._%+'-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/u)),
  FormatAnnotation.set(TypeFormat.Email),
  Schema.annotate({
    title: 'Email',
    description: 'Email address',
  }),
);

/**
 *
 */
// TODO(burdon): Implement.
export const Formula = Schema.String.pipe(FormatAnnotation.set(TypeFormat.Formula));

/**
 *
 */
// TODO(burdon): Implement.
export const Hostname = Schema.String.pipe(FormatAnnotation.set(TypeFormat.Hostname));

/**
 * Regex
 * https://json-schema.org/understanding-json-schema/reference/regular_expressions
 * https://ecma-international.org/publications-and-standards/standards/ecma-262
 */
// TODO(burdon): Implement.
export const Regex = Schema.String.pipe(FormatAnnotation.set(TypeFormat.Regex));

/**
 * Multi-line text.
 */
export const Text = Schema.String.pipe(FormatAnnotation.set(TypeFormat.Text));

/**
 * Multi-line text written as Markdown; a form renders it in an editor with Markdown decorations.
 */
export const Markdown = Schema.String.pipe(FormatAnnotation.set(TypeFormat.Markdown));

// One repetition of the path class: a repeated group of it backtracks exponentially on a path that does not match.
const URL_PATTERN = /^(\w+?:\/\/)?([\da-z.-]+)\.([a-z.]{2,6})([/\w .-]*)\/?$/i;

/**
 * https://datatracker.ietf.org/doc/html/rfc3986#section-1.1.3
 */
export const URL = Schema.String.pipe(
  // JSON Schema patterns take no flags, so the case-sensitive source is exported rather than dropped.
  Schema.check(
    Schema.isPattern(URL_PATTERN, {
      toJsonSchema: () => ({ pattern: URL_PATTERN.source }),
    }),
  ),
  FormatAnnotation.set(TypeFormat.URL),
  Schema.annotate({
    title: 'URL',
    description: 'URL',
  }),
);

/**
 * UUID (RFC 4122)
 * https://datatracker.ietf.org/doc/html/rfc4122
 */
export const UUID = Schema.String.check(Schema.isUUID()).pipe(
  FormatAnnotation.set(TypeFormat.UUID),
  Schema.annotate({
    [SchemaAST.ExamplesAnnotationId]: ['3e4666bf-d5e5-4aa7-b8ce-cefe41c7568a'],
  }),
);
