---
'@dxos/app-toolkit': minor
'@dxos/plugin-claude': minor
---

Local Claude Code runs on the space's connected Claude subscription token: the Claude Code connect form can fetch the token by running `claude setup-token`, the local agent host lends it to `claude` in place of the machine's own login, and the connection page shows the subscription's plan usage. Credential forms can declare a fill operation, and app-toolkit adds `Hooks.useAction`, which runs an app-graph-style action from a UI event with pending state, an optional error toast and cancellation. GitHub pull request and issue links in assistant chat render as pills, and a pull request card's menu has an "Open in Composer" action.
