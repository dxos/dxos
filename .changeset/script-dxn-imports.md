---
'@dxos/edge-compute': minor
---

Scripts can import a space's types and operations by DXN with an import attribute, such as `import Contact from 'dxn:com.example.type.contact' with { type: 'dx-type' }` or `with { type: 'dx-operation' }`, which binds the Type entity or the `Operation.Definition` the space holds. A script run in Composer resolves them when it runs; a deployed function resolves them when it is bundled. The bundled `esbuild-wasm` is updated to 0.28.2.
