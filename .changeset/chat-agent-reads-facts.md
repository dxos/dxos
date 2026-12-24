---
'@dxos/compute-runtime': patch
'@dxos/plugin-assistant': minor
'@dxos/plugin-brain': minor
'@dxos/react-ui-query': patch
'@dxos/react-ui-rdf': minor
---

Mentioning the assistant in a chat that is read for facts gives it the tools to look those facts up, so it can answer about things said before the messages it is given. Facts about a person or organization in the space are stored under that object, and the facts list marks people, organizations, places and events with an icon. A trigger that fires at startup before its operation is registered now runs once it is, and no longer loses the data it was waiting on. Filter boxes show plain words in the default text color.
