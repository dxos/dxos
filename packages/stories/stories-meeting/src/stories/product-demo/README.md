# Demo stories

`ProductDemo.stories.tsx` is the whole demo in Composer. Each `Demo<Name>.stories.tsx` distils one piece of it into
a grid of cells (`DemoPanels`): left, the meeting's article and under it the call simulator; right, Kai's chat or the
story's artifact, with the real plugins underneath and no deck or navtree. All of them run through `useDemo`
(`use-demo.ts`).

The call simulator (`CallSimulator`) holds the Play control and its status, one row per fake speaker from
`useDemo().speakers` (name, status, the process that plays it, and why it failed), and the legend. It shows no
participant tiles: those are in the meeting's own call view, as in the app, and in the Speakers story's call cell. The
meeting opens on its transcript, since that is what the call fills.

The grid is `ModuleContainer` of `@dxos/storybook-testing`, the layout most multi-panel stories share, given the
space the demo made (`spaceId`). Until that space is seeded `DemoPanels` draws the same grid itself, with empty cells around the simulator, so nothing moves when the scene arrives.

## What may be faked

A fake is only another implementation of the same contract at one of these boundaries, switched by one option.
Everything else is real: the participant process, the hand-off to the agent session, tools, operations, skills,
routines, surfaces and ECHO writes. Never fake those.

| Boundary  | Option                         | Fake                                                                    | Real                               | File                                             |
| --------- | ------------------------------ | ----------------------------------------------------------------------- | ---------------------------------- | ------------------------------------------------ |
| Call      | `call: 'simulated' \| 'real'`  | plugin-calls simulated participants; `CallsService.Contract` provider   | RealtimeKit call; speakers join as guests on Play | `call.ts`, `simulated-call.ts`, `real-call.ts`, `cast.ts` |
| Model     | `model: 'scripted' \| 'real'`  | `ScriptedLanguageModel.scriptedAiServiceMiddleware(makeKai(world, jobs))` | the assistant plugin's own model   | `kai.ts` (machinery), `jobs.ts`, `<name>/jobs.ts` |
| Services  | the story's own arg            | another provider of that service's contract, via `capabilities`         | the plugin's provider              | `<name>/…`, listed in `services` for the legend   |
| Seed data | —                              | not a fake: a `SpaceTemplate`                                           |                                    | `seed.ts`                                         |

`DemoLegend`, at the foot of the call simulator, shows the split on screen from the same options. `real` for either option puts the client on EDGE preview. Changing either option in the story's controls rebuilds the whole app, plugins and scene included (`remountOnArgs` in `demo.ts`), so what runs is always what the legend says. Its Kai pill says where Kai's session runs: in the page for every demo, under either option.

Under either call the speakers are fake: one `FakeSpeakerProcess` per speaker of the script, on the page's one client
and in its process manager (`cast.ts`). The process enters the call through a `Stage`, which is all that differs: a
simulated call's stage adds a plugin-calls simulated participant; a real call's joins the room's RealtimeKit meeting
through calls-service as a guest of the user's identity, under a participant id and name of its own, publishing the
speaker's track as its camera and microphone. `useDemo().speakers` is where each process is, which the call simulator
shows.

## The Avatar story

`DemoAvatar.stories.tsx` has no script: the call is you, on your own microphone, and one talking head that answers.
The head is a HeyGen LiveAvatar session (voice, picture and model are HeyGen's), played by an `AvatarProcess`
(`avatar/`) in the page's process manager, which joins the room's RealtimeKit meeting as a guest and publishes the
avatar's stream as its camera and microphone (`CallGuest.publish`). The avatar hears you through the product: each new
line of the meeting's transcript is told to the process, which has the avatar's model answer the lines that are not the
avatar's own; a line is the avatar's when calls-service names it so, or when it repeats the words HeyGen reported giving
the avatar (`avatar/forwarding.ts`). A story names such a call with `makeCall` in its definition; the call's `live`
field renames the Play control and keeps the call open. The meeting opens on its call view (`meetingView='call'` of
`DemoPanels`), where the avatar is seen, and the right column is the meeting's transcript through the product's own section surface,
so the routine's links show in it; the avatar's row carries how long its last answer took to start. The page is given session tokens, never the API key:
`node autocue/avatar-session.mjs` (with `HEYGEN_API_KEY` set) writes them to storybook's gitignored
`static/product-demo/avatar/session.json`. They are sandbox sessions by default (free, Wayne only, a minute each, so the
process starts the next when one ends); `--paid` mints an unlimited one, which needs a funded wallet. Without tokens the
story loads and the avatar's row says what to run. Test id: `product-demo.avatar-transcript`.

## The Summary stories

`DemoSummary.stories.tsx` shows the transcript, the call and the outline side by side while the meeting-notes routine
keeps the outline. Nobody asks Kai for it, so the scripted model here plays the summarizer (`summary/summarizer.ts`).
`Rewrite` and `Edit` are the routine's two strategies on that model, `SummaryOnly` leaves the names alone; `RewriteRealModel` and `EditRealModel` are the same
on EDGE preview, where the words of the outline differ from run to run. `autocue/demo-summary-rewrite.mjs` and
`autocue/demo-summary-edit.mjs` record the real ones.

`RewriteRealCall` and `EditRealCall` run over a real call. To be in it alone, press Join in the call view, turn your
microphone on there and speak: the routine works on what you say, and you can leave and join again. **Play the call**
brings the scripted speakers in, whether or not you joined first. The network must let WebRTC through. Any other demo
story does the same with its `call` control set to `real`.

## Writing a narrow story

```tsx
const demo = defineDemo({
  name: 'spreadsheet', // tracks, if rendered, are served from /product-demo/spreadsheet/
  script: SCRIPT, // product-demo/spreadsheet/script.ts: { cues, replies } — plain data, no aliased imports
  jobs: [reportJob], // KaiJob[]: the scripted model's turns; only tool calls and prose
  skills: [ProjectSkill.key, Sheet.SKILL_KEY, Mailbox.SKILL_KEY], // bound to the meeting's session, real
  templateId: TEMPLATE_ID,
  template: makeTemplate, // must hold the meeting named MEETING_NAME
  plugins: () => [ConnectorPlugin.make(), InboxPlugin.make(), ProjectsPlugin.make(), SheetPlugin.make(), TasksPlugin.make()], // what the job's tools and the artifact need
});
const SHEET: DemoArtifact = { label: 'Sheet', filter: Filter.type(Sheet.Sheet) };

const meta = {
  title: 'stories/stories-meeting/demos/Spreadsheet',
  render: (args: DemoArgs) => <DemoPanels demo={demo} artifact={SHEET} {...args} />,
  decorators: demoDecorators(demo),
  args: DEFAULT_ARGS, // { call: 'simulated', model: 'scripted' }
  argTypes: demoArgTypes,
  parameters: { layout: 'fullscreen' },
  tags: ['!test'],
} satisfies Meta<…>;
```

- A `KaiJob` is `{ id, asks(said), turns({ db, world, header }), reply, made? }`. A `kai` cue names its `id`; the last
  tool call of its turns is `MeetingOperation.Reply` with `reply.text`, which is what ends the cue.
- With no `artifact` the right column is Kai's chat. With one, it appears above the chat once the query finds it;
  `chat={false}` then replaces the chat. `useCells` (a hook, called with the scene) replaces both with the story's
  own cells: `artifactCell(object)`, `roomCell(scene)`, or `storyCell(scene, id, Component)` for anything else, whose
  component wraps its content in `DemoCell` to carry a test id. `boundaries` narrows the legend.
- Tracks: each story commits `tracks.json` (its timeline and the dx.pub address of its tracks), so a call has sound
  and tiles on a fresh checkout. `node autocue/product-demo-tracks.mjs <name>|all` re-renders after a script change
  (HeyGen key; cached per line), uploads, and rewrites the manifest; `--local` renders only into storybook's static
  directory, which the story prefers when it matches the script.

## Names

- Story: `src/stories/Demo<Name>.stories.tsx`, title `stories/stories-meeting/demos/<Name>`.
- Its own files: `src/stories/product-demo/<name>/` (`script.ts`, `jobs.ts`, a fake service).
- Flow: `autocue/demo-<name>.mjs`.

## Test ids

`product-demo.control` (`data-status`: `seeding` `ready` `playing` `done` `failed`), `product-demo.play`,
`product-demo.legend` (items carry `data-boundary`, `data-kind`, `data-fake`), `product-demo.panels`,
`product-demo.meeting`, `product-demo.chat`, `product-demo.artifact` (each fills its grid cell).
The call simulator: `product-demo.simulator`, `product-demo.speaker` (a row; `data-speaker`, `data-status`,
`data-process`). Story-specific: `product-demo.trace` and `product-demo.artifact.label` (Entities;
the label is the trace cell's header), `product-demo.facts` (Facts; `data-count` is the memory's facts and
`data-linked` those that name an object of the space, since `FactViewer` draws only the rows in view).
