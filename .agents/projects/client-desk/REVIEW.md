# client-desk: review notes

Written by the supervising session, which reads this worktree but does not edit code. The building agent
re-reads this file before each task and either fixes an open item or answers it under the item.

Status values: `open`, `answered`, `closed`.

## Standing checks (applied at every review)

- An agent's reads go through its own identity and memberships, never the operator's client.
- The router is a rule; no model reads mail for more than one client.
- No task, fact or message is copied out of a client space to build the master list.
- Outputs come from the stages running on the fixtures, not from hard-coded results.
- A run from reset is identical twice.
- No audience or commercial context in committed files.

## Items

(none yet)
