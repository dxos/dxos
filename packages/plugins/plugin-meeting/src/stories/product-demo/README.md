# Demo stories

`ProductDemo.stories.tsx` is the whole demo in Composer. Each `Demo<Name>.stories.tsx` distils one piece of it into
a grid of cells (`DemoPanels`): left, the meeting's article and under it the call simulator; right, Kai's chat or the
story's artifact, with the real plugins underneath and no deck or navtree. All of them run through `useDemo`
(`use-demo.ts`).

The call simulator (`CallSimulator`) holds the Play control and its status, one row per fake speaker from
`useDemo().speakers` (name, status, the process that plays it, and why it failed), the call's participant tiles as
plugin-calls shows a room (`Call.Grid` alone, shown once the call is joined), and the legend. The meeting opens on
its transcript, since that is what the call fills.

The grid is `ModuleContainer` of `@dxos/storybook-testing`, the layout most multi-panel stories share, given the
space the demo made (`spaceId`). Until that space is seeded there is nothing to lay out, and the simulator stands alone.

## What may be faked

A fake is only another implementation of the same contract at one of these boundaries, switched by one option.
Everything else is real: the participant process, the hand-off to the agent session, tools, operations, skills,
routines, surfaces and ECHO writes. Never fake those.

| Boundary  | Option                         | Fake                                                                    | Real                               | File                                             |
| --------- | ------------------------------ | ----------------------------------------------------------------------- | ---------------------------------- | ------------------------------------------------ |
| Call      | `call: 'simulated' \| 'real'`  | plugin-calls simulated participants; `CallsService.Contract` provider   | RealtimeKit call, speakers as guests | `call.ts`, `simulated-call.ts`, `real-call.ts`, `cast.ts` |
| Model     | `model: 'scripted' \| 'real'`  | `ScriptedLanguageModel.scriptedAiServiceMiddleware(makeKai(world, jobs))` | the assistant plugin's own model   | `kai.ts` (machinery), `jobs.ts`, `<name>/jobs.ts` |
| Services  | the story's own arg            | another provider of that service's contract, via `capabilities`         | the plugin's provider              | `<name>/…`, listed in `services` for the legend   |
| Seed data | —                              | not a fake: a `SpaceTemplate`                                           |                                    | `seed.ts`                                         |

`DemoLegend`, at the foot of the call simulator, shows the split on screen from the same options. `real` for either option puts the client on EDGE preview.

Under either call the speakers are fake: one `FakeSpeakerProcess` per speaker of the script, on the page's one client
and in its process manager (`cast.ts`). The process enters the call through a `Stage`, which is all that differs: a
simulated call's stage adds a plugin-calls simulated participant; a real call's joins the room's RealtimeKit meeting
through calls-service as a guest of the user's identity, under a participant id and name of its own, publishing the
speaker's track as its camera and microphone. `useDemo().speakers` is where each process is, which the call simulator
shows.

## Writing a narrow story

```tsx
const demo = defineDemo({
  name: 'spreadsheet', // tracks, if rendered, are served from /product-demo/spreadsheet/
  script: SCRIPT, // product-demo/spreadsheet/script.ts: { cues, replies } — plain data, no aliased imports
  jobs: [reportJob], // KaiJob[]: the scripted model's turns; only tool calls and prose
  skills: [ProjectSkill.key, Sheet.SKILL_KEY, Mailbox.SKILL_KEY], // bound to the meeting's session, real
  templateId: TEMPLATE_ID,
  template: makeTemplate, // must hold the meeting named MEETING_NAME
  plugins: () => [InboxPlugin.make(), SheetPlugin.make()], // only what the artifact needs
});
const SHEET: DemoArtifact = { label: 'Sheet', filter: Filter.type(Sheet.Sheet) };

const meta = {
  title: 'plugins/plugin-meeting/stories/demos/Spreadsheet',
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
  component wraps its content in `DemoCell` to carry a test id. `boundaries` narrows the legend, and `tiles={false}`
  drops the simulator's tiles for a story whose own cell is the call.
- Tracks: each story commits `tracks.json` (its timeline and the dx.pub address of its tracks), so a call has sound
  and tiles on a fresh checkout. `node autocue/product-demo-tracks.mjs <name>|all` re-renders after a script change
  (HeyGen key; cached per line), uploads, and rewrites the manifest; `--local` renders only into storybook's static
  directory, which the story prefers when it matches the script.

## Names

- Story: `src/stories/Demo<Name>.stories.tsx`, title `plugins/plugin-meeting/stories/demos/<Name>`.
- Its own files: `src/stories/product-demo/<name>/` (`script.ts`, `jobs.ts`, a fake service).
- Flow: `autocue/demo-<name>.mjs`.

## Test ids

`product-demo.control` (`data-status`: `seeding` `ready` `playing` `done` `failed`), `product-demo.play`,
`product-demo.legend` (items carry `data-boundary`, `data-kind`, `data-fake`), `product-demo.panels`,
`product-demo.meeting`, `product-demo.chat`, `product-demo.artifact` (each fills its grid cell).
The call simulator: `product-demo.simulator`, `product-demo.speaker` (a row; `data-speaker`, `data-status`,
`data-process`), `product-demo.tiles`. Story-specific: `product-demo.trace` and `product-demo.artifact.label` (Entities;
the label is the trace cell's header), `product-demo.facts` (Facts; `data-count` is the memory's facts and
`data-linked` those that name an object of the space, since `FactViewer` draws only the rows in view).
