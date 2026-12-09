//
// Copyright 2026 DXOS.org
//

export { mdl, mdlBlockDescription } from './language.ts';
export { MDL_TOKEN_STYLES, type MdlToken, mdlTokens } from './fences.ts';
export { type MdlBlock, parseMdlBlocks } from './blocks.ts';
export {
  type ChangelogEntry,
  type ChangelogQuestion,
  type LintOptions,
  MISSING_DECISION,
  type QuestionOption,
  checkChangelogChange,
  duplicateSpecMessage,
  isTrivialEdit,
  lintMdl,
  missingItemMessage,
  parseChangelog,
  specReferenceFilter,
  unknownSpecMessage,
} from './check.ts';
export { type MdlSpec, mdlLint, mdlSpec } from './lint.ts';
export { mdlComplete } from './complete.ts';
export { mdlTerms } from './syntax.ts';
export { type Dependency, type SpecRef, findSpecRefs, specDependencies } from './refs.ts';
