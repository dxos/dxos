---
'@dxos/plugin-canvas': patch
'@dxos/assistant-toolkit': patch
'@dxos/plugin-calls': patch
'@dxos/plugin-assistant': patch
---

The Architecture sample space has four more documents (HALO, MESH, Plugins and Agents), so its text covers identity and recovery, peer-to-peer sync, plugin activation and agents as well as the Composer, DXOS and EDGE overviews. A routine's run now writes its prompt as a synthetic block, so the chat draws it as context and not as a message the reader typed. A call participant whose camera is off now shows their identity avatar in the tile. The assistant sends its model requests to `runtime.services.ai.server` when the config sets it, and to the EDGE entrypoint otherwise.
