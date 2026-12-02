---
'@dxos/edge-compute': minor
---

Deployed scripts can import a space's types and operations by DXN with an import attribute, such as `import AddNumbers from 'dxn:com.example.operation.addNumbers' with { type: 'operation' }`; the bundler resolves each one from the space at build time and inlines it as the Type entity or `Operation.Definition`. The bundled `esbuild-wasm` is updated to 0.28.2.
