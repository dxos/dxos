//
// Copyright 2026 DXOS.org
//

/** An address that is safe to link: whoever pushed a run wrote it, so nothing but a web page is let through. */
export const webPage = (url: string | undefined): string | undefined =>
  url !== undefined && URL.canParse(url) && new URL(url).protocol === 'https:' ? url : undefined;
