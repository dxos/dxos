---
'@dxos/react-ui-explorer': minor
'@dxos/plugin-devtools': minor
---

`Hypercube.Root` takes `expanded`, which opens every column of neighbors around the focus instead of one on each side, so a whole connected graph shows on one page; `expandedColumns` builds the same columns outside React. The devtools service graph gains an Explore view built on it: pick a service to see what it requires and what requires it, or show the whole graph from the services nothing else requires.
