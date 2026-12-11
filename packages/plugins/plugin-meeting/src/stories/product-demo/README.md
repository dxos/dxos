# Demo stories

`ProductDemo.stories.tsx` is the whole demo in Composer. Each `Demo<Name>.stories.tsx` distils one piece of it into
two panels: the meeting's article on the left, Kai's chat or the story's artifact on the right, with the real plugins
underneath and no deck or navtree. All of them run through `useDemo` (`use-demo.ts`).

## What may be faked

A fake is only another implementation of the same contract at one of these boundaries, switched by one option.
Everything else is real: the participant process, the hand-off to the agent session, tools, operations, skills,
routines, surfaces and ECHO writes. Never fake those.

| Boundary  | Option                         | Fake                                                                    | Real                               | File                                             |
| --------- | ------------------------------ | ----------------------------------------------------------------------- | ---------------------------------- | ------------------------------------------------ |
| Call      | `call: 'simulated' \| 'real'`  | plugin-calls simulated participants; `CallsService.Contract` provider   | RealtimeKit call, speakers as peers | `call.ts`, `simulated-call.ts`, `real-call.ts`   |
| Model     | `model: 'scripted' \| 'real'`  | `ScriptedLanguageModel.scriptedAiServiceMiddleware(makeKai(world, jobs))` | the assistant plugin's own model   | `kai.ts` (machinery), `jobs.ts`, `<name>/jobs.ts` |
| Services  | the story's own arg            | another provider of that service's contract, via `capabilities`         | the plugin's provider              | `<name>/…`, listed in `services` for the legend   |
| Seed data | —                              | not a fake: a `SpaceTemplate`                                           |                                    | `seed.ts`                                         |

`DemoLegend` shows the split on screen from the same options. `real` for either option puts the client on EDGE preview.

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
- With no `artifact` the right panel is Kai's chat. With one, it appears above the chat once the query finds it;
  `chat={false}` then replaces the chat.
- No tracks by default: without `/product-demo/<name>/timeline.json` the timeline is derived from the script and the
  simulated call is silent, with no participant tiles. `node autocue/product-demo-tracks.mjs <name>` renders tracks.

## Names

- Story: `src/stories/Demo<Name>.stories.tsx`, title `plugins/plugin-meeting/stories/demos/<Name>`.
- Its own files: `src/stories/product-demo/<name>/` (`script.ts`, `jobs.ts`, a fake service).
- Flow: `autocue/demo-<name>.mjs`.

## Test ids

`product-demo.control` (`data-status`: `seeding` `ready` `playing` `done` `failed`), `product-demo.play`,
`product-demo.legend` (items carry `data-boundary`, `data-kind`, `data-fake`), `product-demo.panels`,
`product-demo.meeting`, `product-demo.chat`, `product-demo.artifact` (each right pane has a `.label` child).
