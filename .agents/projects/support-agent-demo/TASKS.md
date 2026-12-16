# Support agent demo: tasks

One agent, Kai, answers on email, Discord and a call from the documents of one space. Design: [DESIGN.md](DESIGN.md).

## Phase 1: story and flow

- [x] Add HALO, MESH, Plugins and Agents documents to the Architecture sample space.
- [x] `Support` partial: Kai, the support inbox, the "Draft replies" routine, a Discord channel, a meeting.
- [x] Story `stories/stories-meeting/demos/Support` with a chapter per channel.
- [x] Scripted model for all three chapters; `model: real` checked against the preview EDGE.
- [x] `test QA-16` in `packages/plugins/plugin-meeting/PLUGIN.mdl` and the flow `autocue/demo-support.mjs`.
- [x] Guide entry (guides/Meetings) and a row in the autocue `DEMOS.md`.

## Phase 2: closer to real

- [x] Run the Discord chapter against a local EDGE stack with edge's `FakeDiscord` (`discord: edge`; stack in
      [local-edge/](local-edge/README.md)), with a live model on EDGE.
- [ ] Render voice tracks for the call (`autocue/product-demo-tracks.mjs support`) and register its `tracks.json`
      in `product-demo/timeline.ts`, so the simulator rows play sound.
- [ ] With the real model, a channel chat ends with a "Your reply was not sent" note after Kai already replied
      through the Discord tool; find out whether the hook or the instructions should change.
- [x] Hide the raw `<input>{…}</input>` prompt in the routine's chat: `RunInstructions` writes it as a synthetic
      block, and the routine's instructions are the `SupportInboxSkill`.
- [x] Call chapter: the participant grid in the middle, the simulator as a strip.
- [ ] Run the email and call turns on the local EDGE's model: its ai-service answers the page with 500 because the
      stack hosts no hub key pair.
- [ ] The same demo on a real call (`call: real`). Tried from a cloud session with `&args=call:real;model:real`: the
      preview EDGE creates the RealtimeKit meeting, then the page fails with "Failed to establish media connection"
      (`ice connection failed`), because the session has no route for WebRTC media. It needs a machine with open
      UDP, and voice tracks for the two speakers (the task above), since a real call transcribes what they say.
