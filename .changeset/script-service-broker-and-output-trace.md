---
'@dxos/compute': minor
---

Scripts and code-mode programs can resolve any service with `ServiceBroker.get(tag)`, through a broker bound to their own process, and each script run now records what it printed as a `script.output` trace event, shown on the run in a routine's Runs panel.
