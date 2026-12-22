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
- [x] Render voice tracks for the call (`autocue/product-demo-tracks.mjs support`) and register its `tracks.json`
      in `timeline.ts`: both speakers are lip-synced HeyGen clips, hosted on dx.pub.
- [ ] With the real model, a channel chat ends with a "Your reply was not sent" note after Kai already replied
      through the Discord tool; find out whether the hook or the instructions should change.
- [x] Hide the raw `<input>{…}</input>` prompt in the routine's chat: `RunInstructions` writes it as a synthetic
      block, and the routine's instructions are the `SupportInboxSkill`.
- [x] Call chapter: the participant grid in the middle, the simulator as a strip.
- [x] A real model for the email and call turns beside the local EDGE (`&args=discord:edge;model:real`): the page's
      model requests go to the preview EDGE through `runtime.services.ai.server`, since the local ai-service has no
      hub key pair and no model gateway.
- [ ] The same demo on a real call (`call: real`). It cannot run in a cloud session: the preview EDGE creates the
      RealtimeKit meeting, then ICE fails. Measured with a wrapped `RTCPeerConnection`: UDP sockets are closed (STUN
      and TURN over UDP report 701), the only local candidate is a host one that Cloudflare's SFU cannot reach, and
      `turns:turn.cloudflare.com:5349` dies in the egress proxy, which ends TLS itself and passes only HTTP. It needs
      a machine with open UDP. The speakers' voice tracks it would transcribe are rendered.