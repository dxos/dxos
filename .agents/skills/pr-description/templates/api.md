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

With no API or architectural change, the whole section is the heading and one line:

```markdown
## API

None.
```

| Slot              | Fill with                                                                                                                                                                                                                      |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `{{COMPONENT}}`   | The name exactly as the spec declares it (`Extension`, `MachineRef`, `bash`). When no spec declares it, its exported name with its namespace (`Workspace.resolve`), or the command as typed (`dx session prompt`).             |
| `{{KIND}}`        | The spec's block type: `service`, `type`, `component`, `op`, `surface`, `route`, …. Outside a spec, what it is: `module`, `function`, `capability`, `operation`, `CLI command`.                                                |
| `{{SPEC}}`        | A link to the spec that declares it, labelled with its file name: `[HARNESS.mdl](https://github.com/<owner>/<repo>/blob/<head branch>/<path>)`. When none does, `no spec` and the package: `` no spec, `@dxos/compute` ``.     |
| `{{CHANGE_KIND}}` | `added`, `changed`, `removed`, or `behaviour` (same signature, different contract). Append ` (breaking)` when an existing caller has to change.                                                                                |
| `{{WHAT}}`        | One or two sentences: what a caller can or must now do. For a breaking change, what a caller changes.                                                                                                                          |
| `{{SNIPPET}}`     | TypeScript cut from the diff: the declarations that changed, bodies and unchanged members elided with `// …`. For `changed` and `removed`, the old lines under `// Before` and the new under `// After`. For `behaviour`, a call showing the new result. |

## What to list

A change belongs here when code outside the component can observe it: an exported symbol, type or
schema; an operation, capability, surface or tool; a CLI command or flag; an endpoint, RPC or stored
shape; or which component is responsible for what. Internal refactors, tests and styling do not.

Find both halves from the diff against the PR's base (`$BASE`, see [How to pick](../SKILL.md#how-to-pick)):

```bash
# Contracts that changed.
git diff -U0 "$BASE"...HEAD -- '*.ts' '*.tsx' ':!*.test.ts*' ':!*.stories.tsx' | grep -E '^(\+\+\+|[-+] *(export|readonly) )'
git diff -U0 "$BASE"...HEAD -- '*package.json' '*.mdl'
# The spec that declares a name, if one does.
git grep -nE '^(type|service|component|op|surface|capability|module|route|skill|tool) <Name>\b' -- '*.mdl'
```

- A name can be declared by several specs; link the one that governs the changed file, normally in the
  same package.
- Order: spec components first, grouped by spec, then the ones no spec declares. Within each, breaking
  changes first.
- One entry per component, not per symbol: a new module is one entry whose snippet shows its exports.
- Every identifier in a snippet exists in the diff or the tree; check it with `git grep` before posting.
- A spec component whose code changed while its spec did not is worth a second look: update the spec,
  or say in `{{WHAT}}` why it still holds.
- Package edges go under [architecture](architecture.md), not here.
