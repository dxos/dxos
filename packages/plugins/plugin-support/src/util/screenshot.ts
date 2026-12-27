//
// Copyright 2026 DXOS.org
//

// Screenshot capture + upload used by FeedbackPanel's "Create GitHub Issue" path.
//
// Two side-effects in one module on purpose:
//   1. `captureScreenshot(target)` — DOM → PNG `Blob` via `html-to-image`.
//      Walks the tree first and obscures sensitive content (inputs, textareas,
//      contenteditable) so we never upload secrets, passwords, or PII to the
//      public image-service CDN.
//   2. `uploadScreenshot(blob, serviceUrl)` — multipart POST to Composer's
//      shared image service (same protocol used by `plugin-crm` and
//      `composer-crx`). Returns a permanent public URL we can drop into the
//      GitHub issue body as `![](url)`.
//
// The `html-to-image` import is dynamic on purpose — pays the ~30 KB only when
// the user actually clicks "Create GitHub Issue", not on every panel mount.

import { log } from '@dxos/log';

/** Hard ceiling on the captured PNG — matches the CRM caller's cap. */
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

/**
 * Replace each input/textarea/contenteditable element under `root` with a span
 * containing dots, returning a cleanup function that restores the originals.
 *
 * We can't simply overwrite the `value` because that mutates the user's draft.
 * Instead we swap each node for a placeholder span, snapshot the original, and
 * re-insert it on cleanup. The capture happens between obscure() and restore(),
 * so the user only ever sees the form re-appear after html-to-image is done.
 */
const obscureInputs = (root: HTMLElement): (() => void) => {
  const swaps: Array<{ original: Element; placeholder: HTMLElement }> = [];

  const placeholderFor = (text: string): HTMLElement => {
    const span = document.createElement('span');
    // `••••` of approximately the same length as the original, capped so we
    // don't blow up the layout when a user has a long body field.
    const dots = '•'.repeat(Math.min(Math.max(text.length, 4), 32));
    span.textContent = dots;
    span.style.color = 'var(--dx-base-fg, currentColor)';
    span.style.fontFamily = 'inherit';
    return span;
  };

  // `[contenteditable]` catches the empty-attribute form (`<div contenteditable>`)
  // and `plaintext-only` in addition to `"true"`; the `:not([contenteditable="false"])`
  // exclusion mirrors the spec's "false explicitly disables" semantics.
  for (const node of root.querySelectorAll(SENSITIVE_SELECTOR)) {
    const text =
      node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement
        ? (node.value ?? '')
        : (node.textContent ?? '');
    if (text.length === 0) {
      continue;
    }
    const placeholder = placeholderFor(text);
    node.parentNode?.replaceChild(placeholder, node);
    swaps.push({ original: node, placeholder });
  }

  return () => {
    for (const { original, placeholder } of swaps) {
      placeholder.parentNode?.replaceChild(original, placeholder);
    }
  };
};

/** What {@link obscureInputs} hides: anything the user types into. */
const SENSITIVE_SELECTOR = 'input, textarea, [contenteditable]:not([contenteditable="false"])';

/** Media that may come from another origin, one of which makes the browser refuse the whole picture. */
const FOREIGN_SELECTOR = 'video, iframe';

/** JPEG quality for the captured screenshot (0-1). 0.8 is a sweet spot between size and legibility. */
const JPEG_QUALITY = 0.8;

/**
 * Computed properties that show in a still picture. Copying all of an element's properties is most of what a capture
 * costs, and it blocks the page.
 */
const VISIBLE_STYLE =
  /^(align|aspect-ratio|background|(border|margin|padding)-(top|right|bottom|left|collapse|spacing|image)|bottom|box-|clip|color|column|content$|counter-|c[xy]$|d$|direction|display|dominant|fill|filter|flex|float|font-(family|size|style|weight|variant)|grid|height|hyphens|isolation|justify|left|letter|line-|list|mask|max-(width|height)|min-(width|height)|mix|object|opacity|order|outline|overflow-(x|y|wrap)|position$|r$|right|rotate|row|r[xy]$|scale|stroke|tab-size|table|text|top|transform|translate|vertical|visibility|white-space|width|word|writing|x$|y$|z-index|zoom|-webkit-(box|line-clamp|mask|text))/;

const styleProperties = (): string[] =>
  Array.from(getComputedStyle(document.documentElement)).filter((name) => VISIBLE_STYLE.test(name));

/** Whether an element is laid out entirely outside the window; one with no box of its own may still have visible children. */
const isOffscreen = (element: Element): boolean => {
  const { width, height, top, right, bottom, left } = element.getBoundingClientRect();
  return (
    width > 0 && height > 0 && (bottom <= 0 || right <= 0 || top >= window.innerHeight || left >= window.innerWidth)
  );
};

/** Resolves once the current state is on screen, since the capture then blocks the page while it copies styles. */
const nextPaint = () => new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve)));

/** Decode a JPEG data URL produced by `html-to-image#toJpeg` into a Blob. */
const dataUrlToBlob = (dataUrl: string): Blob => {
  const commaIndex = dataUrl.indexOf(',');
  const meta = dataUrl.slice(5, commaIndex); // `image/jpeg;base64`
  const payload = dataUrl.slice(commaIndex + 1);
  const mimeType = meta.split(';')[0];
  const binary = atob(payload);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
};

export type CaptureScreenshotOptions = {
  /**
   * Selector of elements to leave out, such as a dialog over the view. With it, inputs are left out of the picture
   * rather than swapped in the page, so the user can keep typing while the capture runs.
   */
  exclude?: string;
};

/**
 * Capture the given DOM subtree as a JPEG `Blob`, with input/textarea contents
 * obscured. JPEG (over PNG) keeps the upload payload small enough not to OOM
 * the image-service Worker (128 MB budget). Returns `undefined` (and logs) if
 * the underlying library fails — the caller should treat capture as
 * best-effort and still file the issue.
 */
export const captureScreenshot = async (
  target: HTMLElement = document.body,
  { exclude }: CaptureScreenshotOptions = {},
): Promise<Blob | undefined> => {
  // The dynamic import + obscure step both happen inside the try block so a
  // module-load failure (rare but possible) doesn't escape — callers treat
  // capture as best-effort and we'd rather drop the screenshot than throw.
  let restore: (() => void) | undefined;
  const excluded = exclude ? `${exclude}, ${SENSITIVE_SELECTOR}, ${FOREIGN_SELECTOR}` : FOREIGN_SELECTOR;
  try {
    const { toJpeg } = await import('html-to-image');
    await nextPaint();
    if (!exclude) {
      restore = obscureInputs(target);
    }
    const dataUrl = await toJpeg(target, {
      // `pixelRatio: 1` avoids generating a Retina-density image whose payload
      // can exceed the worker's memory budget when it decodes + resizes.
      // Triage screenshots don't need 2× density.
      pixelRatio: 1,
      quality: JPEG_QUALITY,
      cacheBust: true,
      backgroundColor: getComputedStyle(target).backgroundColor || '#ffffff',
      // The library defaults to drawing every CSS background image; some apps
      // pull from cross-origin CDNs which taints the canvas. `skipFonts` keeps
      // bundle size down by not inlining custom fonts (we accept the platform
      // font fallback in the screenshot).
      skipFonts: true,
      includeStyleProperties: styleProperties(),
      // The library also passes text nodes, which its types do not say.
      filter: (node: Node) => !(node instanceof Element) || !(node.matches(excluded) || isOffscreen(node)),
    });
    if (!dataUrl || dataUrl === 'data:,') {
      log.warn('html-to-image returned empty data url');
      return undefined;
    }
    const blob = dataUrlToBlob(dataUrl);
    log.info('screenshot blob', { bytes: blob.size, mime: blob.type });
    if (blob.size > MAX_IMAGE_BYTES) {
      log.warn('screenshot exceeds size cap; skipping', { size: blob.size, cap: MAX_IMAGE_BYTES });
      return undefined;
    }
    return blob;
  } catch (err) {
    log.warn('screenshot capture failed', { err });
    return undefined;
  } finally {
    // restore() may be undefined if we threw before obscureInputs ran.
    restore?.();
  }
};

/**
 * Upload an image blob (PNG or JPEG) to the Composer image service. Returns the resulting public
 * URL on success, or `undefined` when the service is unconfigured or on transport / service error
 * so the caller can proceed without an image rather than block the report.
 *
 * Service contract: POST multipart/form-data `file=<blob>` → `{ url }`
 */
export const uploadScreenshot = async (blob: Blob, serviceUrl: string | undefined): Promise<string | undefined> => {
  if (!serviceUrl) {
    log('image service is not configured (runtime.services.edge.url); skipping screenshot upload');
    return undefined;
  }

  const form = new FormData();
  // Filename extension matches the blob mime so the worker can pick the right
  // codec; falls back to `.png` for any non-jpeg blob (e.g. legacy callers).
  const ext = blob.type === 'image/jpeg' ? 'jpg' : 'png';
  form.append('file', blob, `composer-${Date.now()}.${ext}`);

  // Logged on every failure path: a bare `Failed to fetch` names neither the host nor the reason,
  // and triaging DX-1203 needed the endpoint to discover the CORS preflight was the rejection.
  const endpoint = new URL('upload', `${serviceUrl.replace(/\/+$/, '')}/`);

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      body: form,
      // 15s aligns with plugin-crm's external-fetch timeout.
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      log.warn('image-service rejected upload', { endpoint: endpoint.href, status: res.status });
      return undefined;
    }
    const json = (await res.json()) as { url?: string };
    if (!json.url) {
      log.warn('image-service returned no url', { endpoint: endpoint.href, json });
      return undefined;
    }
    return json.url;
  } catch (err) {
    // `TypeError: Failed to fetch` covers CORS rejection, DNS failure, and offline alike, and the
    // browser deliberately withholds which. `bytes` separates a size-driven failure from the rest.
    log.warn('screenshot upload failed', { endpoint: endpoint.href, bytes: blob.size, err });
    return undefined;
  }
};
