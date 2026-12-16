---
'@dxos/compute-runtime': minor
'@dxos/edge-compute': patch
---

Functions and agents on EDGE reach every model EDGE serves through its AI protocol instead of the Anthropic SDK, so they can use Gemini, DeepSeek and the open-weight models too, and neither `@dxos/compute-runtime` nor the script runtime EDGE serves carries a provider SDK. It needs an EDGE whose ai-service binding serves the protocol (`generate`).
