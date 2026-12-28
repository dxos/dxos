# API (always)

Every PR carries this section, so a reviewer sees each changed contract without reading the diff.
Changes are listed by the component that owns them, under the name its `.mdl` spec gives it. Copy the
block verbatim, repeat the entry once per changed component, and replace every `{{…}}` slot.

````markdown
## API

**`{{COMPONENT}}`** ({{KIND}}, {{SPEC}}) — {{CHANGE_KIND}}: {{WHAT}}

```ts
{{SNIPPET}}
```
````

With no API change, the whole section is the heading and one line:

```markdown
## API

None.
```

| Slot              | Fill with                                                                                                                                                                                                                      |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `{{COMPONENT}}`   | The name exactly as the spec declares it (`Extension`, `MachineRef`, `bash`). When no spec declares it, its exported name with its namespace (`Workspace.resolve`), or the command as typed (`dx session prompt`).             |
| `{{KIND}}`        | The spec's block type: `service`, `type`, `component`, `op`, `surface`, `route`, …. Outside a spec, what it is: `module`, `function`, `capability`, `operation`, `CLI command`.                                                |
| `{{SPEC}}`        | A link to the spec that declares it, labelled with its file name: `[HARNESS.mdl](https://github.com/<owner>/<repo>/blob/<head sha>/<path>)`, a pushed commit, since a branch link dies with the branch. When none does, `no spec` and the package: `` no spec, `@dxos/compute` ``.     |
| `{{CHANGE_KIND}}` | `added`, `changed`, `removed`, or `behaviour` (same signature, different contract). Append ` (breaking)` when an existing caller has to change.                                                                                |
| `{{WHAT}}`        | One or two sentences: what a caller can or must now do. For a breaking change, what a caller changes.                                                                                                                          |
| `{{SNIPPET}}`     | TypeScript. For `added`, `changed` and `removed`, cut from the diff: the declarations that changed, JSDoc included, bodies and unchanged members elided with `// …`. For `changed` and `removed`, the old lines under `// Before` and the new under `// After`. For `behaviour`, the lines that make the difference, or a short call you write, with the old and the new result as comments. |

## What to list

A change belongs here when code outside the component can observe it: an exported symbol, type or
schema; an operation, capability, surface or tool; a CLI command or flag; an endpoint, RPC or stored
shape; or which component is responsible for what. Internal refactors, tests and styling do not.

When the changed code is internal, name the component through which others see the change: a helper that
computes a thread's title is listed under the type that carries the title.

Start from the diff against the PR's base (`$BASE`, see [How to pick](../SKILL.md#how-to-pick)). For a PR
that is not checked out, use its fetched head in place of `HEAD`. The first search finds signatures only, so
read the rest of the diff for `behaviour` changes before writing `None.`:

```bash
# Contracts that changed.
git diff -U0 "$BASE"...HEAD -- '*.ts' '*.tsx' ':!*.test.ts*' ':!*.stories.tsx' | grep -E '^(\+\+\+|[-+] *(export|readonly) )'
git diff -U0 "$BASE"...HEAD -- '*package.json' '*.mdl'
# The spec that declares a name, if one does.
git grep -nE '^(type|service|component|op|surface|capability|module|route|skill|tool) <Name>\b' HEAD -- '*.mdl'
```

- A name can be declared by several specs; link the one that governs the changed file, normally in the
  same package.
- A spec and the code can disagree on a component's shape. Name it as the spec does and take the snippet from
  the code.
- A changed `feat`, `req` or `decision` is not an entry of its own: cite its id in the `{{WHAT}}` of the
  component it affects.
- Order: spec components first, grouped by spec, then the ones no spec declares. Within each, breaking
  changes first.
- One entry per component, not per symbol: a new module is one entry whose snippet shows its exports.
- Every declaration and every member shown in a snippet carries its JSDoc, copied from the code. When the code
  has none, write it in the code first, then copy it (rule `jsdoc-every-exported-api`), and push that commit
  before the body is posted; the old lines under `// Before` keep what they had.
- Every identifier in a snippet exists in the diff or the tree; check it with `git grep` before posting.
- A spec component whose code changed while its spec did not is worth a second look: update the spec,
  or say in `{{WHAT}}` why it still holds.
- Package edges go under [architecture](architecture.md), not here.
