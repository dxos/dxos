---
'@dxos/ai': minor
---

The model catalog lists three open-weight models that EDGE serves on Cloudflare Workers AI — gpt-oss 120B, Llama 4 Scout and Mistral Small 3.1 — in `Model.all`, with their prices, so pickers offer them and `AiUsage` costs them. `Model.protocolOnly` is removed; `Model.servedOverProtocol()` returns the catalog's EDGE models.
