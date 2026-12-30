---
'@dxos/assistant': patch
'@dxos/compute': patch
---

Withdraw a chat prompt that is still being written when the person presses Stop, so it does not run later, and close the turn that a Stop cuts off as it starts. A leftover prompt stays held while the browser refuses its locks, a thread's wait that another writer ended at once is recorded again, and a database client interrupted while its transaction begins no longer waits for the answer.
