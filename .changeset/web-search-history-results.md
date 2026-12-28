---
'@dxos/ai': patch
---

An assistant chat keeps working after Claude uses web search, and chats that were already stuck on "`web_search` tool use ... without a corresponding `web_search_tool_result`" can continue. A prompt is no longer lost when its chat moves from EDGE to this device before EDGE has answered.
