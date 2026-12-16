//
// Copyright 2026 DXOS.org
//

/** Resolves a graph label (a string or an i18n `[key, options]` tuple) to display text. */
export type Translate = (label: unknown) => string | undefined;

export type Translator = { t: (key: string, options?: unknown) => string };

/** Best-effort localization: an i18n tuple degrades to its key when no translator is active. */
export const makeTranslate =
  (translator: Translator | undefined): Translate =>
  (label) => {
    if (typeof label === 'string') {
      return label;
    }
    if (Array.isArray(label) && typeof label[0] === 'string') {
      return translator ? translator.t(label[0], label[1]) : label[0];
    }
    return undefined;
  };
