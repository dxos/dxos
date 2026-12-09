//
// Copyright 2026 DXOS.org
//

import * as Clock from 'effect/Clock';
import * as Effect from 'effect/Effect';
import { join, normalize } from 'node:path';

import * as Tree from './Tree.ts';

/**
 * Links from a story to where it is published: the preview Storybook (`tools/storybook-react`,
 * deployed daily by `deploy-apps.yml`). Its `index.json` names each story by the file and export
 * that declare it, so the link is the published one exactly, not a recomputed id.
 */

/** The preview environment's Storybook; `CODE_INDEX_STORYBOOK_URL` points at another deployment. */
export const DEFAULT_URL = 'https://preview.storybook-react.dxos.network';

/** Where the Storybook project runs from, which its `importPath`s are relative to. */
const PROJECT_DIR = 'tools/storybook-react';

/** How long a fetched index is trusted, and how soon a failed fetch is tried again. */
const FRESH_MS = 60 * 60 * 1000;
const RETRY_MS = 5 * 60 * 1000;
const FETCH_TIMEOUT_MS = 15_000;

/** Story ids by `<repo path>#<export>`, and each story file's first story. */
export type StoryIndex = { readonly stories: Map<string, string>; readonly files: Map<string, string> };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** Reads a Storybook `index.json` into story ids keyed by the file and export that declare each story. */
export const parseIndex = (json: unknown, projectDir = PROJECT_DIR): StoryIndex => {
  const stories = new Map<string, string>();
  const files = new Map<string, string>();
  const entries = isRecord(json) && isRecord(json.entries) ? Object.values(json.entries) : [];
  for (const entry of entries) {
    if (!isRecord(entry) || entry.type !== 'story') {
      continue;
    }
    const { id, importPath, exportName } = entry;
    if (typeof id !== 'string' || typeof importPath !== 'string' || typeof exportName !== 'string') {
      continue;
    }
    const path = normalize(join(projectDir, importPath)).split('\\').join('/');
    stories.set(`${path}#${exportName}`, id);
    if (!files.has(path)) {
      files.set(path, id);
    }
  }
  return { stories, files };
};

/** The published URL of the story a tree id names: a story export, or a story file (its first story). */
export const storyUrl = (index: StoryIndex, base: string, id: string): string | undefined => {
  const symbol = id.startsWith(Tree.SYMBOL) ? id.slice(Tree.SYMBOL.length) : undefined;
  const file = id.startsWith(Tree.STORY_FILE) ? id.slice(Tree.STORY_FILE.length) : undefined;
  const path = Tree.pathOfSymbol(symbol ?? file);
  if (path === undefined) {
    return undefined;
  }
  const hash = symbol?.indexOf('#') ?? -1;
  const exportName = symbol !== undefined && hash >= 0 ? decodeURIComponent(symbol.slice(hash + 1)) : undefined;
  const story = exportName === undefined ? index.files.get(path) : index.stories.get(`${path}#${exportName}`);
  return story === undefined ? undefined : `${base.replace(/\/+$/, '')}/?path=/story/${story}`;
};

const fetchIndex = (base: string) =>
  Effect.tryPromise(() =>
    fetch(`${base.replace(/\/+$/, '')}/index.json`, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) }).then(
      (response) => (response.ok ? response.json() : Promise.reject(new Error(`HTTP ${response.status}`))),
    ),
  ).pipe(Effect.map((json: unknown) => parseIndex(json)));

/** A story's published URL, from an index fetched on first use and kept for an hour; none while it cannot be read. */
export const make = (base = process.env.CODE_INDEX_STORYBOOK_URL ?? DEFAULT_URL) =>
  Effect.sync(() => {
    let cached: { readonly index: StoryIndex | undefined; readonly until: number } | undefined;
    const index = Effect.gen(function* () {
      const now = yield* Clock.currentTimeMillis;
      if (cached && cached.until > now) {
        return cached.index;
      }
      const value = yield* fetchIndex(base).pipe(Effect.orElseSucceed(() => undefined));
      cached = { index: value, until: now + (value ? FRESH_MS : RETRY_MS) };
      return value;
    });
    return {
      url: (id: string) =>
        Effect.map(index, (loaded) => (loaded === undefined ? undefined : storyUrl(loaded, base, id))),
    };
  });
