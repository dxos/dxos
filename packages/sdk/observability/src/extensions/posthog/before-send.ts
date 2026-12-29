//
// Copyright 2026 DXOS.org
//

import { type BeforeSendFn, type Properties } from 'posthog-js';

/**
 * Browser-raised errors with no stack and no effect on the user: a ResizeObserver callback that resized an element
 * mid-delivery is reported this way, and the browser delivers the skipped notifications on the next frame.
 */
const BENIGN_EXCEPTIONS = [/^ResizeObserver loop/];

/** Drops `$exception` events whose every exception is benign. */
export const dropBenignExceptions: BeforeSendFn = (capture) => {
  if (capture?.event !== '$exception') {
    return capture;
  }

  const exceptions: { value?: unknown }[] = capture.properties.$exception_list ?? [];
  const benign =
    exceptions.length > 0 &&
    exceptions.every(
      ({ value }) => typeof value === 'string' && BENIGN_EXCEPTIONS.some((pattern) => pattern.test(value)),
    );
  return benign ? null : capture;
};

/** What an invitation link carries: its codes, and the address the account is for. */
const INVITATION_PARAMS = ['accountInvitationCode', 'email', 'spaceInvitationCode'];

const redactUrl = (value: string): string => {
  if (!value.includes('?')) {
    return value;
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return value;
  }
  const present = INVITATION_PARAMS.filter((param) => url.searchParams.has(param));
  if (present.length === 0) {
    return value;
  }
  present.forEach((param) => url.searchParams.delete(param));
  return url.toString();
};

/** Redacts every string in a property value, including person properties nested as `properties.$set`. */
const redactValue = (value: unknown): unknown => {
  if (typeof value === 'string') {
    return redactUrl(value);
  }
  if (Array.isArray(value)) {
    return value.map(redactValue);
  }
  if (value !== null && typeof value === 'object') {
    return redactProperties(value);
  }
  return value;
};

const redactProperties = (properties: object): Properties =>
  Object.fromEntries(Object.entries(properties).map(([key, value]) => [key, redactValue(value)]));

export const redactInvitationCodes: BeforeSendFn = (capture) =>
  capture && {
    ...capture,
    properties: redactProperties(capture.properties),
    ...(capture.$set && { $set: redactProperties(capture.$set) }),
    ...(capture.$set_once && { $set_once: redactProperties(capture.$set_once) }),
  };
