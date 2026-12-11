//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import React, { type FC, type PropsWithChildren, createContext, useContext, useEffect, useMemo, useState } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { Filter, Obj } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import * as Call from '@dxos/plugin-calls/Call';
import type * as CallManager from '@dxos/plugin-calls/CallManager';
import * as CallsCapabilities from '@dxos/plugin-calls/CallsCapabilities';
import { Listbox } from '@dxos/react-ui-list';
import * as Button from '@dxos/react-ui/Button';
import * as Layout from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Tag from '@dxos/react-ui/Tag';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import * as ModuleContainer from '@dxos/storybook-testing/ModuleContainer';
import { mx } from '@dxos/ui-theme';

import { type Scene, type SpeakerState, type SpeakerStatus } from './call.ts';
import { type Boundary, type Demo, type DemoArgs, demoBoundaries } from './demo.ts';
import { MEETING_NAME } from './script.ts';
import { type DemoState, useDemo } from './use-demo.ts';

/** The control every demo story plays its call from; autocue flows find it and read its status by these ids. */
export const DemoControl = ({ state: { status, speaking, play }, classNames }: DemoControlProps) => (
  <div
    className={mx('flex min-w-0 items-center gap-3', classNames)}
    data-testid='product-demo.control'
    data-status={status}
  >
    <Button.Root
      variant='primary'
      icon='ph--play--fill'
      label='Play the call'
      disabled={status !== 'ready'}
      data-testid='product-demo.play'
      onClick={play}
    />
    <span className='truncate text-sm text-description'>
      {status === 'seeding' && 'Setting up Alien Labs…'}
      {status === 'ready' && MEETING_NAME}
      {status === 'playing' && speaking}
      {status === 'done' && 'The call has ended.'}
      {status === 'failed' && 'The demo failed; see the console.'}
    </span>
  </div>
);

export type DemoControlProps = { state: DemoState; classNames?: string };

/** What stands behind each boundary of the story, so the split between fake and real is on screen. */
export const DemoLegend = ({ boundaries, classNames }: DemoLegendProps) => (
  <Layout.Flex gap='xs' wrap align='center' classNames={classNames} data-testid='product-demo.legend'>
    {boundaries.map(({ name, kind, fake }) => (
      <Tag.Tag key={name} hue={fake ? 'warning' : 'success'} data-boundary={name} data-kind={kind} data-fake={fake}>
        {name}: {kind} ({fake ? 'fake' : 'real'})
      </Tag.Tag>
    ))}
  </Layout.Flex>
);

export type DemoLegendProps = { boundaries: readonly Boundary[]; classNames?: string };

/** How a speaker's process state reads in its row. */
const SPEAKER_STATUS: Record<SpeakerStatus, { icon: string; hue: Tag.TagHue }> = {
  idle: { icon: 'ph--circle-dashed--regular', hue: 'neutral' },
  joining: { icon: 'ph--spinner-gap--regular', hue: 'info' },
  live: { icon: 'ph--microphone--regular', hue: 'success' },
  speaking: { icon: 'ph--waveform--regular', hue: 'success' },
  left: { icon: 'ph--sign-out--regular', hue: 'neutral' },
  failed: { icon: 'ph--warning--regular', hue: 'error' },
};

/** What a row says under the speaker's name: the process that plays it, and why it failed or what it waits for. */
const speakerDescription = ({ processId, detail }: SpeakerState): string | undefined => {
  const parts = [processId && `process ${processId}`, detail].filter((part) => !!part);
  return parts.length > 0 ? parts.join(' · ') : undefined;
};

/** One row per fake speaker of the call: who it is, and where the process that plays it is. */
export const DemoSpeakers = ({ speakers }: DemoSpeakersProps) => (
  <Listbox.Root
    items={speakers.map((speaker) => ({
      value: speaker.id,
      label: speaker.name,
      icon: SPEAKER_STATUS[speaker.status].icon,
      description: speakerDescription(speaker),
    }))}
  >
    <Listbox.Content aria-label='Fake speakers'>
      <Listbox.Empty>No fake speakers yet.</Listbox.Empty>
      {speakers.map((speaker) => (
        <Listbox.Item
          key={speaker.id}
          id={speaker.id}
          data-testid='product-demo.speaker'
          data-speaker={speaker.id}
          data-status={speaker.status}
          data-process={speaker.processId}
        >
          <Listbox.ItemIcon />
          <Listbox.ItemText />
          {speakerDescription(speaker) && <Listbox.ItemDescription />}
          <Tag.Tag hue={SPEAKER_STATUS[speaker.status].hue}>{speaker.status}</Tag.Tag>
        </Listbox.Item>
      ))}
    </Listbox.Content>
  </Listbox.Root>
);

export type DemoSpeakersProps = { speakers: readonly SpeakerState[] };

/** The room surface's data for a meeting's call, with an attention target of its own beside the meeting's. */
const useRoomData = (meeting: Obj.Unknown, target: string) => {
  const roomId = Obj.getURI(meeting);
  return useMemo(() => ({ subject: { roomId }, attendableId: `${roomId}#${target}` }), [roomId, target]);
};

type DemoTilesProps = { scene?: Scene };

/**
 * The call's participants as plugin-calls shows a room's, for a simulated call and a real one alike: its grid alone,
 * with no toolbar. Their sound is not played here; plugin-calls mounts `Call.Audio` once, at the app's root.
 */
const DemoTiles = ({ scene }: DemoTilesProps) => {
  // Contributed once the client is up, which can be after this first renders.
  const manager = Hooks.useOptionalCapability(CallsCapabilities.Manager);
  return (
    <Layout.Flex column grow data-testid='product-demo.tiles'>
      {manager && scene ? <JoinedTiles manager={manager} scene={scene} /> : <NoTiles />}
    </Layout.Flex>
  );
};

const JoinedTiles = ({ manager, scene: { meeting } }: { manager: CallManager.CallManager; scene: Scene }) => {
  const joined = useAtomValue(manager.joinedAtom);
  const roomId = useAtomValue(manager.roomIdAtom);
  // The manager holds one call at a time, and its grid is that call's, whichever room it is for.
  if (!joined || roomId !== Obj.getURI(meeting)) {
    return <NoTiles />;
  }

  return (
    <Call.Root>
      <Call.Grid />
    </Call.Root>
  );
};

const NoTiles = () => (
  <Layout.Flex center grow classNames='p-2 text-center text-sm text-description'>
    No one is in the call yet.
  </Layout.Flex>
);

/** The speakers' rows beside the tiles, which get the wider share so a tile has room for its participant's name. */
const TILES_COLUMNS = [1, 2] as const;

/**
 * The call's simulator: the control that plays the call, each fake speaker's process and tile, and what is faked at
 * which boundary.
 */
export const CallSimulator = ({ state, boundaries, tiles = true }: CallSimulatorProps) => (
  <Panel.Root data-testid='product-demo.simulator'>
    <Panel.Header>
      <Toolbar.Root>
        <span className='shrink-0 px-2 text-sm font-medium'>Call simulator</span>
        <DemoControl state={state} classNames='grow' />
      </Toolbar.Root>
    </Panel.Header>
    <Panel.Body asChild>
      <Layout.Grid cols={tiles ? TILES_COLUMNS : 1} grow>
        <ScrollArea.Root orientation='vertical'>
          <ScrollArea.Viewport>
            <DemoSpeakers speakers={state.speakers} />
          </ScrollArea.Viewport>
        </ScrollArea.Root>
        {tiles && <DemoTiles scene={state.scene} />}
      </Layout.Grid>
    </Panel.Body>
    <Panel.Footer>
      <DemoLegend boundaries={boundaries} classNames='p-1' />
    </Panel.Footer>
  </Panel.Root>
);

export type CallSimulatorProps = {
  state: DemoState;
  boundaries: readonly Boundary[];
  /** Whether the call's participant tiles show beside the speakers' rows; they do by default. */
  tiles?: boolean;
};

/** What the cells of a demo story's grid read: the call's state, and what the simulator shows of it. */
type DemoContextValue = { state: DemoState; scene: Scene; boundaries: readonly Boundary[]; tiles: boolean };

const DemoContext = createContext<DemoContextValue | undefined>(undefined);

const useDemoContext = (): DemoContextValue => {
  const context = useContext(DemoContext);
  if (!context) {
    throw new Error('A demo cell must be rendered within DemoPanels.');
  }
  return context;
};

/** The seeded scene, for a story's own cell. */
export const useDemoScene = (): Scene => useDemoContext().scene;

/** A cell of a demo story's grid: a `ModuleContainer` cell, and what fills it. */
export type DemoCellSpec = ModuleContainer.ObjectCellSpec;

export type DemoCellProps = PropsWithChildren<{ testId: string }>;

/** Fills a grid cell and names it for the autocue flows, which `ModuleContainer` has no way to. */
export const DemoCell = ({ testId, children }: DemoCellProps) => (
  <div className='dx-cover' data-testid={testId}>
    {children}
  </div>
);

/** An object's article as a plank shows it in the app, in a cell the flows find by `testId`. */
const makeArticle = (testId: string): FC<ModuleContainer.ResolvedCellProps> => {
  const Article = ({ object, attendableId }: ModuleContainer.ResolvedCellProps) => (
    <DemoCell testId={testId}>
      <Surface.Surface type={AppSurface.Article} data={{ subject: object, attendableId }} limit={1} />
    </DemoCell>
  );
  Article.displayName = `DemoArticle(${testId})`;
  return Article;
};

// Made once each, so a cell keeps its component, and what is mounted in it, across renders of the layout.
const ChatArticle = makeArticle('product-demo.chat');
const ArtifactArticle = makeArticle('product-demo.artifact');

/** The meeting's views in the order its toolbar offers them; the transcript is the second. */
const TRANSCRIPT_VIEW = 1;

/** Selects the meeting's transcript view, if its toolbar has rendered; says whether it did. */
const openTranscript = (root: HTMLElement): boolean => {
  const view = root.querySelectorAll('[role="radio"]').item(TRANSCRIPT_VIEW);
  if (!(view instanceof HTMLElement)) {
    return false;
  }
  view.click();
  return true;
};

/** The meeting's article, opened on its transcript: the call is what a demo story plays, and the notes start empty. */
const MeetingArticle = ({ object, attendableId }: ModuleContainer.ResolvedCellProps) => {
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  // The article keeps its view in its own state and takes no default, so its toolbar is clicked once it renders.
  useEffect(() => {
    if (!root || openTranscript(root)) {
      return;
    }
    const observer = new MutationObserver(() => {
      if (openTranscript(root)) {
        observer.disconnect();
      }
    });
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [root]);
  return (
    <div className='dx-cover' data-testid='product-demo.meeting' ref={setRoot}>
      <Surface.Surface type={AppSurface.Article} data={{ subject: object, attendableId }} limit={1} />
    </div>
  );
};

/** The cell of the object a story is about. */
export const artifactCell = (object: Obj.Unknown): DemoCellSpec => ({ object, component: ArtifactArticle });

/**
 * A cell of the story's own that shows no object's article (a store's contents, a trace). `ModuleContainer` binds
 * every such cell to an object, so it is bound to the meeting; `id` is its attention target.
 */
export const storyCell = (
  { meeting }: Scene,
  id: string,
  component: FC<ModuleContainer.ResolvedCellProps>,
): DemoCellSpec => ({ object: meeting, id, component });

const RoomCell = ({ object }: ModuleContainer.ResolvedCellProps) => {
  const data = useRoomData(object, 'call');
  return (
    <DemoCell testId='product-demo.artifact'>
      <Surface.Surface type={AppSurface.Article} data={data} limit={1} />
    </DemoCell>
  );
};

/** The cell of the meeting's call as plugin-calls shows a room: the lobby until Play joins it, then the tiles. */
export const roomCell = (scene: Scene): DemoCellSpec => storyCell(scene, `${Obj.getURI(scene.meeting)}#call`, RoomCell);

const SimulatorCell = () => {
  const { state, boundaries, tiles } = useDemoContext();
  return <CallSimulator state={state} boundaries={boundaries} tiles={tiles} />;
};

/** The object a story is about, found in the space once the story's work has made it. */
export type DemoArtifact = {
  /** Names the object, for a reader of the story's source. */
  readonly label: string;
  readonly filter: Filter.Any;
  /** Picks the object among the filter's matches; the first when absent. */
  readonly select?: (objects: readonly Obj.Unknown[]) => Obj.Unknown | undefined;
};

/** A query that is never run: the hook needs one while the story has no artifact to look for. */
const NOTHING: Filter.Any = Filter.nothing();

/** Kai's chat, and above it the story's artifact from the moment it exists. */
const useArtifactCells = ({ space, session }: Scene, artifact: DemoArtifact | undefined, chat: boolean) => {
  const matches: Obj.Unknown[] = useQuery(artifact ? space.db : undefined, artifact?.filter ?? NOTHING);
  const made = artifact && (artifact.select ? artifact.select(matches) : matches.at(0));
  return [
    ...(made ? [artifactCell(made)] : []),
    ...(chat || !made ? [{ object: session, component: ChatArticle }] : []),
  ];
};

/** The simulator belongs to no object's article, so its attention target is its own. */
const SIMULATOR_ID = 'product-demo.simulator';

/** The meeting's row and the simulator's, in the left column. */
const LEFT_ROWS = 'minmax(0,3fr)_minmax(0,2fr)';

type DemoGridProps = Pick<DemoPanelsProps, 'artifact' | 'useCells'> & { scene: Scene; chat: boolean };

/** The story's cells in the grid most multi-panel stories share, over the space the demo made. */
const DemoGrid = ({ scene, artifact, chat, useCells }: DemoGridProps) => {
  const artifactCells = useArtifactCells(scene, artifact, chat);
  // A hook the story names once, so it is called on every render of this grid or on none.
  const storyCells = useCells?.(scene);
  const layout: ModuleContainer.Layout = [
    [{ object: scene.meeting, component: MeetingArticle }, storyCell(scene, SIMULATOR_ID, SimulatorCell)],
    storyCells ?? artifactCells,
  ];
  return <ModuleContainer.Root layout={layout} rows={[LEFT_ROWS]} spaceId={scene.space.id} />;
};

export type DemoPanelsProps = DemoArgs & {
  demo: Demo;
  /** What the right column shows once it exists; Kai's chat alone until then, or when the story names none. */
  artifact?: DemoArtifact;
  /** Whether Kai's chat stays below the artifact once that shows; it does by default. */
  chat?: boolean;
  /**
   * The right column's cells, for a story about something else than an artifact and Kai's chat; replaces both. A hook,
   * called with the scene on every render, so it can read the space.
   */
  useCells?: (scene: Scene) => DemoCellSpec[];
  /** The legend's boundaries, for a story that has fewer than the harness names; all of the demo's by default. */
  boundaries?: readonly Boundary[];
  /** Whether the simulator shows the call's tiles; off for a story whose own cell is the call. */
  tiles?: boolean;
};

/**
 * A narrow demo story's whole screen: the grid of `ModuleContainer` (`@dxos/storybook-testing`). Left, the meeting as
 * Composer shows it, and under it the call simulator. Right, Kai's chat or the object the story is about, in equal
 * rows. Until the space is seeded there is nothing to lay out, and the simulator stands alone.
 */
export const DemoPanels = ({
  demo,
  call,
  model,
  artifact,
  chat = true,
  useCells,
  boundaries = demoBoundaries(demo, { call, model }),
  tiles = true,
}: DemoPanelsProps) => {
  const state = useDemo(demo, { call, model });
  const { scene } = state;
  return (
    <div className='relative h-dvh w-dvw' data-testid='product-demo.panels'>
      {scene ? (
        <DemoContext.Provider value={{ state, scene, boundaries, tiles }}>
          <DemoGrid scene={scene} artifact={artifact} chat={chat} useCells={useCells} />
        </DemoContext.Provider>
      ) : (
        <CallSimulator state={state} boundaries={boundaries} tiles={false} />
      )}
    </div>
  );
};
