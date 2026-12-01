---
'@dxos/plugin-script': minor
---

Scripts run just in time in Composer. A "Run once" action in the script toolbar invokes the Script object as a script operation, which this plugin's local `ScriptRunner` serves for the `typescript` and `javascript` dialects: a module that `export default`s an operation with its handler, transpiled with esbuild and bound to the app's own `effect` and `@dxos` modules. Its output shows under the editor.

The Script skill now offers `WriteScript` and `RunScript` in place of the deploy, invoke and function-management tools. `CreateScript` no longer takes a `db` input (it resolves nothing from it); the space menu never passed one, so creating a Script from it works again.
