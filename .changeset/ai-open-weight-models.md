---
'@dxos/ai': patch
---

The model catalog adds three open-weight models that EDGE serves on Cloudflare Workers AI — gpt-oss 120B, Llama 4 Scout and Mistral Small 3.1 — as `Model.protocolOnly`. They are not in `Model.all`, so model pickers do not offer them yet; `Model.servedOverProtocol()` lists them with the catalog's EDGE models, and `EdgeResolver` serves any of them.
