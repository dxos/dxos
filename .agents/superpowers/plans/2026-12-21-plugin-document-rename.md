# plugin-markdown → plugin-document Rename Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rename the `@dxos/plugin-markdown` package to `@dxos/plugin-document` with no change in behaviour and no
change to any saved key.

**Architecture:** A mechanical move: the folder, package, moon project, plugin entry module, display name and the
containers that show a document change; the plugin key, operation keys, skill key, typename, the `Markdown*` namespaces
and `MarkdownEditor` stay. One lint rule learns that this
package's operation domain is `markdown`, not its short name. Every dependent is updated in the same PR, with no
re-export shim.

**Tech Stack:** pnpm workspaces, moon, oxlint (custom `@dxos/eslint-plugin-rules`), vitest, changesets.

**Spec:** `.agents/superpowers/specs/2026-12-21-document-two-formats-design.md` (§Rename, §Constraints, Order of work
step 1).

## Global Constraints

- Plugin key stays `org.dxos.plugin.markdown` (`MarkdownNamespace` in `src/namespace.ts` is not edited).
- Operation keys stay `org.dxos.operation.markdown.*`; the skill key stays `org.dxos.skill.markdown`.
- `Markdown`, `MarkdownOperation`, `MarkdownCapabilities`, `MarkdownEvents` and the typename `org.dxos.type.document`
  are kept.
- `MarkdownPlugin` → `DocumentPlugin`; display name `'Markdown'` → `'Documents'`.
- Containers: `MarkdownArticle` → `DocumentArticle`, `MarkdownCard` → `DocumentCard`, `EditableMarkdownCard` →
  `EditableDocumentCard`, `MarkdownSettings` → `DocumentSettings`, and the capability module `MarkdownContainer` →
  `DocumentContainer`. `MarkdownEditor` is kept: it is the CodeMirror markdown editor.
- No compatibility re-exports and no `@dxos/plugin-markdown` alias package (AGENTS.md).
- Workspace deps use `workspace:*`; peer deps `workspace:^`.
- Published asset URLs keep their names; the rename moves no remote file.
- History is not rewritten: `CHANGELOG.md` files, dated `.agents/reviews/**`, `.agents/superpowers/{specs,plans,handoffs}/**`
  and `plans/**` keep the old name.
- Text replacements use `perl -pi -e`, not BSD `sed` (no `\b` on macOS).
- `@dxos/plugin-document` must exist on npm with a trusted publisher before the first release that contains it
  (npm-publishing skill). The PR may merge before that; the release may not.

## Review Focus

1. A profile saved by the old build: settings and the enabled-plugins list are keyed by `org.dxos.plugin.markdown`, so
   the plugin stays enabled and keeps its settings. Pinned by the key test in Task 2.
2. An agent, skill or project that stored `org.dxos.operation.markdown.*` or `org.dxos.skill.markdown` keeps working.
   Pinned by the lint fixture in Task 1 and the key test in Task 2.
3. The EDGE bundle: its entry files become `DocumentPlugin.*.mjs`; anything that loads them by name must follow.
   Pinned by `moon run :check-edge-release` in Task 5.
4. Story ids change from `plugins-plugin-markdown-containers-markdownarticle-…` to
   `plugins-plugin-document-containers-documentarticle-…` (and likewise for the cards and settings); links in docs and
   autocue flows must follow. Pinned by the residue greps in Tasks 3 and 4.
5. A stale `dist/` or `node_modules` link to the old path makes a build pass locally and fail in CI. Pinned by the
   clean `pnpm install` and full build in Task 5.

---

### Task 1: Operation domain override in the lint rule

**Files:**

- Modify: `packages/common/eslint-plugin-rules/rules/operation-key-shape.js` (`domainOf`, ~line 186)
- Create: `packages/common/eslint-plugin-rules/src/__fixtures__/operation-keys-override/package.json`
- Test: `packages/common/eslint-plugin-rules/src/operation-key-shape.test.ts`

**Interfaces:**

- Produces: `DOMAIN_OVERRIDES: Record<string, string>` in the rule, with the one entry
  `'@dxos/plugin-document': 'markdown'`. `domainOf(name)` returns the override when present.

- [ ] **Step 1: Write the failing tests.** Add a fixture package named `@dxos/plugin-document` and two cases next to
      the existing fixture cases:
  - `org.dxos.operation.markdown.create` in that package reports nothing.
  - `org.dxos.operation.document.create` in that package reports `wrongDomain` with `domain: 'markdown'`.

- [ ] **Step 2: Run them to see them fail**

  Run: `pnpm --filter @dxos/eslint-plugin-rules exec vitest run src/operation-key-shape.test.ts`
  Expected: the first case FAILS with `wrongDomain` (expected `document`).

- [ ] **Step 3: Implement the override.** Add `DOMAIN_OVERRIDES` above `domainOf` with a one-clause comment saying
      why (operation keys are saved in users' agents, so a renamed package keeps its old domain), and look the name up
      before deriving it. Update the `domainOf` JSDoc example to a package other than plugin-markdown.

- [ ] **Step 4: Run the tests to see them pass** (same command). Expected: PASS.

- [ ] **Step 5: Commit**

  ```bash
  git commit -m "eslint-plugin-rules: let a renamed package keep its operation domain" -- packages/common/eslint-plugin-rules
  ```

### Task 2: Move and rename the package

**Files:**

- Move: `packages/plugins/plugin-markdown/` → `packages/plugins/plugin-document/` (`git mv`)
- Move: `src/MarkdownPlugin.workerd.test.ts` → `src/DocumentPlugin.workerd.test.ts`
- Modify: `package.json` (`name`, `description`; the `./MarkdownPlugin` export → `./DocumentPlugin` and its
  `MarkdownPlugin.*.mjs` outputs, plus the same outputs under `#meta`)
- Modify: `moon.yml` (`plugin-markdown:build` → `plugin-document:build`)
- Modify: `dx.config.ts` (`name: 'Documents'`, `source` URL; the plugin entry, so no source file is renamed)
- Modify: `src/translations.ts` (`'plugin.name': 'Documents'`)
- Modify: `src/plugin.test.ts`, `src/edge-bundle.test.ts` (the `MarkdownPlugin` identifier and bundle file names)
- Modify: `PLUGIN.mdl`, `README.md`, `autocue/**` (package name and paths; add a `## Changelog` entry to `PLUGIN.mdl`
  per the mdl skill, attributed `user: Rich`)
- Test: `packages/plugins/plugin-document/src/plugin.test.ts`

**Interfaces:**

- Consumes: Task 1's override, so lint passes on the moved operations.
- Produces: import paths `@dxos/plugin-document/<subpath>` with the same subpaths as today except
  `./MarkdownPlugin` → `./DocumentPlugin`; the `./DocumentPlugin` subpath exporting `make` and `meta`, as `./MarkdownPlugin` did.

- [ ] **Step 1: Write the key tests** in `src/plugin.test.ts` (import `#meta` as `DocumentPlugin`):

  ```ts
  test('keeps the saved keys', ({ expect }) => {
    expect(DocumentPlugin.meta.profile.key).toBe('org.dxos.plugin.markdown');
    expect(DocumentPlugin.meta.profile.name).toBe('Documents');
  });
  ```

  Add a second test that every operation in `MarkdownOperation` has a key starting with `org.dxos.operation.markdown.`
  and that `Markdown.SKILL_KEY` is `org.dxos.skill.markdown`. The first assertion on `name` fails until Step 2.

- [ ] **Step 2: Move the folder and files** with `git mv`, then edit the files listed above.

- [ ] **Step 3: Run the package's tests**

  Run: `pnpm --filter @dxos/plugin-document exec vitest run --project=node src/plugin.test.ts`
  Expected: PASS.

- [ ] **Step 4: Commit** the move and the package's own edits (dependents are still broken; the PR is not pushed
      until Task 4).

### Task 3: Rename the containers

**Files** (all under `packages/plugins/plugin-document/`, after Task 2's move):

- Move (`git mv`, folder and every file in it, stories included):
  `src/containers/MarkdownArticle/` → `src/containers/DocumentArticle/`,
  `src/containers/MarkdownCard/` → `src/containers/DocumentCard/`,
  `src/containers/EditableMarkdownCard/` → `src/containers/EditableDocumentCard/`,
  `src/containers/MarkdownSettings/` → `src/containers/DocumentSettings/`,
  `src/capabilities/MarkdownContainer.tsx` → `src/capabilities/DocumentContainer.tsx`
- Modify: `src/containers/index.ts`, `src/capabilities/react-surface.ts` (lazy imports and identifiers)
- Modify: each moved file's identifiers, `displayName`s, props types (`MarkdownArticleProps` → `DocumentArticleProps`,
  and so on), `useEditorContext('MarkdownArticle.…')` labels, and story `title`s
  (`plugins/plugin-document/containers/DocumentArticle`, …)
- Modify: `PLUGIN.mdl`, `PLUGIN.review.mdl` (component names; one `## Changelog` entry covers Tasks 2 and 3)
- Modify, outside the package: `plugin-viewport/src/introspect/surfaces.test.ts` (the `component` fixture value), and
  the comments that name `MarkdownArticle` in `plugin-assistant` (`ChatActions.tsx`), `plugin-blogger`
  (`PublicationArticle.tsx`), `plugin-meeting` (`MeetingArticle.tsx`), `plugin-review` (`useMarkdownEditorBinding.tsx`,
  `useVersionedEditor.test.tsx`), `plugin-tasks` (`useMarkdownExtensions.ts`) and `ui-editor`
  (`suggestions-overlay.ts`)
- Modify: living docs that name them (`.agents/skills/composer-plugins/MEMORY.md`, `packages/plugins/AUDIT-ui-classnames.md`,
  `packages/ui/react-ui/docs/AUDIT.md`, `packages/ui/react-ui-menu/docs/TOOLBAR.md`, open `TASKS.md` files)

Not changed: surface ids (`surface.document`, `surface.text`, `surface.pluginSettings`, `surface.editable`,
`surface.preview`) do not contain these names, so no saved state moves; `packages/ui/react-ui/docs/archive/**` and
`.idea/markdown.xml` (a JetBrains component of the same name) are left alone.

**Interfaces:**

- Consumes: Task 2's package at `packages/plugins/plugin-document/`.
- Produces: `DocumentArticle`, `DocumentCard`, `EditableDocumentCard` (lazy, from `src/containers/index.ts`),
  `DocumentArticleProps`, `DocumentSettings`, and the `DocumentContainer` capability module. No other package imports
  any of them, so no export path outside the package changes.

- [ ] **Step 1: Move the folders and file** with `git mv`, then rename the identifiers with `perl -pi -e` using word
      boundaries, longest name first (`EditableMarkdownCard` before `MarkdownCard`), over `git grep -lw` output with the
      history pathspecs and the two exclusions above.

- [ ] **Step 2: Typecheck and test the package**

  Run: `npx tsc --noEmit -p packages/plugins/plugin-document/tsconfig.json` and
  `pnpm --filter @dxos/plugin-document exec vitest run --project=storybook src/containers`
  Expected: no type errors; every container story passes, including `DocumentArticle` › `Rich Text`.

- [ ] **Step 3: Check the residue**

  Run:
  ```bash
  git grep -nwE "MarkdownArticle|MarkdownCard|EditableMarkdownCard|MarkdownSettings|MarkdownContainer" -- ':!**/CHANGELOG.md' ':!.agents/reviews/**' ':!.agents/superpowers/**' ':!plans/**' ':!packages/ui/react-ui/docs/archive/**' ':!.idea/**'
  ```
  Expected: nothing.

- [ ] **Step 4: Commit**

  ```bash
  git add -A && git commit -m "plugin-document: rename the Markdown containers to Document"
  ```

### Task 4: Update every dependent

**Files:** every match of the residue grep below. Known groups:

- 40 `package.json` files (`"@dxos/plugin-markdown": "workspace:*"` → `"@dxos/plugin-document": "workspace:*"`;
  peers keep `workspace:^`).
- Imports in `.ts`/`.tsx` (233 importing files), including `import * as MarkdownPlugin from
  '@dxos/plugin-markdown/MarkdownPlugin'` → `import * as DocumentPlugin from '@dxos/plugin-document/DocumentPlugin'`
  in `packages/apps/composer-app/src/plugin-defs*.tsx`, `src/viewer/plugin-defs.viewer.tsx` and
  `src/stories/SpaceTemplates.stories.tsx`.
- `tsconfig.json` project references (`../plugin-markdown` paths; moon does not sync them).
- `.changeset/config.json` fixed group, `FEATURES.mdl` (feature id and spec paths),
  `packages/e2e/composer-e2e/scripts/check-qa-coverage.mjs`, story titles, living docs
  (`packages/sdk/app-framework/docs/*`, other packages' `PLUGIN.mdl`, `.agents/skills/**`, `AGENTS.md` example).

- [ ] **Step 1: Replace mechanically.** `@dxos/plugin-markdown/MarkdownPlugin` first, then `@dxos/plugin-markdown`,
      then `plugins/plugin-markdown`, then the bare `plugin-markdown` in config and docs, then the `MarkdownPlugin`
      identifier in the composer-app files. Use `perl -pi -e` over `git grep -l` output with the history pathspecs
      excluded. The bare-name pass skips published asset URLs (`https://assets.composer.space/…`,
      `https://media.dxos.network/…`, e.g. the demo video in `dx.config.ts`): the files keep their names, so the links
      do too. The GitHub `source` URL does change, since the folder moves.

- [ ] **Step 2: Reinstall**

  Run: `pnpm install` (background). Expected: lockfile updated, no `ERR_PNPM`.

- [ ] **Step 3: Check the residue**

  Run:
  ```bash
  git grep -n "plugin-markdown\|MarkdownPlugin" -- ':!**/CHANGELOG.md' ':!pnpm-lock.yaml' ':!.agents/reviews/**' ':!.agents/superpowers/**' ':!plans/**'
  ```
  Expected: only the `DOMAIN_OVERRIDES` comment, if any, and published asset URLs
  (`assets.composer.space/demos/2026-10-09-plugin-markdown.mp4`). Every other hit is fixed.

- [ ] **Step 4: Commit**

  ```bash
  git add -A && git commit -m "plugin-document: rename from plugin-markdown"
  ```

### Task 5: Verify and ship

**Files:**

- Create: `.changeset/plugin-document-rename.md` (`'@dxos/plugin-document': minor` — "`@dxos/plugin-markdown` is now
  `@dxos/plugin-document`; import `DocumentPlugin` from `@dxos/plugin-document/DocumentPlugin`. Saved settings,
  operations and skills are unchanged.")

- [ ] **Step 1: Build everything** (background): `moon exec --on-failure continue --quiet :build`. Expected: no
      failures.
- [ ] **Step 2: Test the renamed plugin and its heaviest dependents**:
      `moon run plugin-document:test plugin-review:test plugin-presenter:test plugin-viewport:test`. Expected: PASS, including
      `edge-bundle.test.ts`.
- [ ] **Step 3: EDGE release check**: `moon run :check-edge-release`. Expected: PASS.
- [ ] **Step 4: Lint and format**: `moon run :lint -- --fix`, then `pnpm format`. Expected: clean.
- [ ] **Step 5: Run Composer** (own dev server, free port) on a profile created by `main`: open a document, check the
      plugin is enabled, its settings are unchanged, the settings panel and cards render, and `Markdown` operations run
      from the assistant.
- [ ] **Step 6: Commit, push, open the PR** (submit-pr and pr-description skills). The Safety section states that no
      key changed and that `@dxos/plugin-document` needs its npm bootstrap before the next release.
- [ ] **Step 7: Hand the user the npm bootstrap** (npm-publishing skill): dry run
      `node scripts/publish-package.mjs @dxos/plugin-document --dry-run --trust`, then give the user `npm login` and
      the real run. Follow-ups outside this repo, raised as cards, not done here: deprecate `@dxos/plugin-markdown` on
      npm pointing at the new name; move dxos/edge's catalog pin at its next bump.
