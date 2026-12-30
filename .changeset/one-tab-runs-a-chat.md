---
'@dxos/assistant': patch
---

Answer each chat prompt once when the chat is open in several tabs of a browser that has Web Locks, and stop threads from waiting for each other for good. What a closed tab left open ends when the chat is next used, while a turn that another tab or device runs is left alone. A waiting thread's title stays readable, and a database client interrupted as its transaction begins no longer blocks the others.
