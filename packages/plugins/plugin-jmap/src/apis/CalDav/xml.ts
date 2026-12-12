//
// Copyright 2026 DXOS.org
//

import * as Predicate from 'effect/Predicate';
import { XMLParser } from 'fast-xml-parser';

//
// WebDAV multistatus (RFC 4918 §13) reading. Namespace prefixes are stripped, so `d:href`, `D:href`
// and an unprefixed `href` read alike; CalDAV and DAV property names do not collide.
//

/** One `<response>`: its href, its own status (a removed member in sync-collection), and its 200 props. */
export type DavResponse = {
  readonly href: string;
  readonly status?: number;
  readonly props: Readonly<Record<string, unknown>>;
};

export type Multistatus = {
  readonly responses: readonly DavResponse[];
  /** The collection's new sync-token (RFC 6578 sync-collection). */
  readonly syncToken?: string;
};

const ARRAY_ELEMENTS = new Set(['response', 'propstat', 'href', 'comp']);

const parser = new XMLParser({
  removeNSPrefix: true,
  ignoreAttributes: false,
  attributeNamePrefix: '@',
  parseTagValue: false,
  isArray: (tagName) => ARRAY_ELEMENTS.has(tagName),
});

export const asRecord = (value: unknown): Record<string, unknown> | undefined =>
  Predicate.isObject(value) && !Array.isArray(value) ? { ...value } : undefined;

export const asArray = (value: unknown): readonly unknown[] =>
  Array.isArray(value) ? value : value === undefined ? [] : [value];

/** The text of an element, whether it parsed as a string or as an object carrying `#text`. */
export const asText = (value: unknown): string | undefined => {
  if (typeof value === 'string') {
    return value;
  }
  const record = asRecord(value);
  const inner = record?.['#text'];
  return typeof inner === 'string' ? inner : undefined;
};

/** The first element of a (possibly repeated) element, as text. */
export const firstText = (value: unknown): string | undefined => asText(asArray(value)[0]);

/** Reads the code from a `HTTP/1.1 404 Not Found` status line. */
export const parseStatus = (line: string | undefined): number | undefined => {
  const match = line ? /HTTP\/\d(?:\.\d)?\s+(\d{3})/.exec(line) : null;
  return match ? Number(match[1]) : undefined;
};

/** Parses an XML document into plain records. */
export const parseXml = (xml: string): Record<string, unknown> => asRecord(parser.parse(xml)) ?? {};

/** Reads a 207 multistatus body. Props from non-2xx propstats (unsupported or missing props) are dropped. */
export const parseMultistatus = (xml: string): Multistatus => {
  const multistatus = asRecord(parseXml(xml).multistatus) ?? {};
  const responses = asArray(multistatus.response).flatMap((entry): DavResponse[] => {
    const response = asRecord(entry);
    const href = firstText(response?.href);
    if (!response || !href) {
      return [];
    }
    const props: Record<string, unknown> = {};
    for (const propstatEntry of asArray(response.propstat)) {
      const propstat = asRecord(propstatEntry);
      const status = parseStatus(asText(propstat?.status));
      if (status !== undefined && (status < 200 || status >= 300)) {
        continue;
      }
      Object.assign(props, asRecord(propstat?.prop) ?? {});
    }
    const status = parseStatus(asText(response.status));
    return [{ href, ...(status !== undefined ? { status } : {}), props }];
  });
  const syncToken = asText(multistatus['sync-token']);
  return { responses, ...(syncToken ? { syncToken } : {}) };
};

/** Escapes text for an XML element body. */
export const escapeXml = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
