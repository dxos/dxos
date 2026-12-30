---
'@dxos/assistant': patch
---

Save the checkpoint of a long chat less often: once the chat has grown by an eighth since the last save, and by at least 64 events. Each save writes the whole chat, so in long chats the saves kept other database queries waiting. After a restart, up to an eighth of the chat is read again.
