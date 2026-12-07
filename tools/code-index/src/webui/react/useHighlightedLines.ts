//
// Copyright 2026 DXOS.org
//

import { useEffect, useState, useSyncExternalStore } from 'react';

import { diffHighlightStyles } from '@dxos/ui-editor';

import { highlightCard } from '../mdl.ts';

const isDark = () => document.documentElement.classList.contains('dark');

const subscribeTheme = (onChange: () => void) => {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ['class'] });
  return () => observer.disconnect();
};

const mounted = new Set<string>();

/** A highlight style's classes colour nothing until its rules are in the document; outside an editor nobody mounts them. */
const mountRules = (rules: string) => {
  if (!mounted.has(rules)) {
    mounted.add(rules);
    const element = document.createElement('style');
    element.textContent = rules;
    document.head.appendChild(element);
  }
};

/**
 * `code` coloured as the editor colours it, one fragment per line; `undefined` until ready, or for a
 * language the editor does not know, so the caller keeps its plain text.
 */
export const useHighlightedLines = (code: string, language: string): readonly DocumentFragment[] | undefined => {
  const dark = useSyncExternalStore(subscribeTheme, isDark);
  const [lines, setLines] = useState<readonly DocumentFragment[]>();
  useEffect(() => {
    let live = true;
    setLines(undefined);
    const highlighter = diffHighlightStyles[dark ? 'dark' : 'light'];
    mountRules(highlighter.module?.getRules() ?? '');
    highlightCard(code, language, highlighter).then(
      (result) => live && setLines(result),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [code, language, dark]);
  return lines;
};
