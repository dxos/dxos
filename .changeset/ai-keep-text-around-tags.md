---
'@dxos/ai': patch
'@dxos/react-ui-assistant': patch
'@dxos/react-ui-feed': patch
---

An assistant's reply that mentions a tag, such as `<Row>`, or a comparison such as `a < b`, keeps all of its text, which shows as it arrives; tags inside Markdown code are always text. A reply that spells out one of the chat's own tags, such as `<toolkit>`, shows it as text instead of as a tool run.
