//
// Copyright 2026 DXOS.org
//

/** Prism's language for each extension whose name Prism does not itself answer to. */
const LANGUAGES: Record<string, string> = {
  ts: 'typescript',
  tsx: 'tsx',
  mts: 'typescript',
  cts: 'typescript',
  js: 'javascript',
  jsx: 'jsx',
  mjs: 'javascript',
  cjs: 'javascript',
  json: 'json',
  jsonc: 'json',
  md: 'markdown',
  mdx: 'markdown',
  yml: 'yaml',
  yaml: 'yaml',
  sh: 'bash',
  bash: 'bash',
  toml: 'toml',
  css: 'css',
  html: 'markup',
  svg: 'markup',
  sql: 'sql',
  rs: 'rust',
  py: 'python',
  // Prism has no MDL grammar: a card renders it with the editor's highlighter instead (`highlightLanguage`).
  mdl: 'mdl',
};

/** The highlighter's language for a card's file: by extension, else plain text. */
export const languageOf = (path: string | undefined): string => {
  const extension = path?.match(/\.([^./]+)$/)?.[1]?.toLowerCase();
  return (extension && LANGUAGES[extension]) ?? 'text';
};
