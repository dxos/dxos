# @dxos/pipeline-conversation

## 0.18.0

### Minor Changes

- d6574ec: The Facts companion now works on chats and email threads. Turn it on per chat or mailbox and new messages are read for facts as they arrive; editing a message replaces its facts, deleting it forgets them, and picking a fact scrolls to the message it came from. `analyze` in `@dxos/pipeline-conversation` replaces `runFactPipeline`, so the first Analyze of a mailbox reads its messages again. Chat inputs grow to five lines and then scroll (`maxLines`), and the JSON viewer's filter has a plain border until it is focused.

### Patch Changes

- Updated dependencies [05d19a3]
- Updated dependencies [567b33e]
- Updated dependencies [0064379]
- Updated dependencies [9eabc10]
- Updated dependencies [3250c0d]
- Updated dependencies [3caa642]
- Updated dependencies [38ced3f]
- Updated dependencies [1aaee09]
- Updated dependencies [12ba949]
- Updated dependencies [ab30077]
- Updated dependencies [abddd5b]
- Updated dependencies [9419325]
- Updated dependencies [52a5292]
- Updated dependencies [96ee92a]
- Updated dependencies [b8f0a40]
- Updated dependencies [ee87f38]
- Updated dependencies [127bbe7]
- Updated dependencies [48eee56]
- Updated dependencies [a393f81]
- Updated dependencies [6f5a3c5]
- Updated dependencies [6fe828e]
- Updated dependencies [7bdebd9]
- Updated dependencies [69f2b65]
- Updated dependencies [c0626bd]
- Updated dependencies [2464771]
- Updated dependencies [7e2aa6f]
- Updated dependencies [48c6e00]
- Updated dependencies [94efc6d]
- Updated dependencies [37c0c6c]
- Updated dependencies [6ad5eb9]
- Updated dependencies [473b6fa]
- Updated dependencies [6dc833e]
- Updated dependencies [0e21165]
- Updated dependencies [5d9faab]
- Updated dependencies [2a3c74c]
- Updated dependencies [545ec28]
- Updated dependencies [acb123f]
- Updated dependencies [65b8f0d]
  - @dxos/echo@0.18.0
  - @dxos/ai@0.18.0
  - @dxos/types@0.18.0
  - @dxos/pipeline-email@0.18.0
  - @dxos/pipeline-rdf@0.18.0
  - @dxos/keys@0.18.0
  - @dxos/log@0.18.0
  - @dxos/markdown@0.18.0
  - @dxos/echo-memory@0.18.0
