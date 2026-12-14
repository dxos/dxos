//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import React, { type PropsWithChildren, type ReactNode, useEffect, useState } from 'react';

import { type DiagramRender, renderDiagram } from '@dxos/diagram/extension';
import * as Button from '@dxos/react-ui/Button';
import * as Card from '@dxos/react-ui/Card';
import * as Icon from '@dxos/react-ui/Icon';
import * as Layout from '@dxos/react-ui/Layout';
import * as Tag from '@dxos/react-ui/Tag';
import { useThemeContext } from '@dxos/react-ui/Theme';
import * as Typography from '@dxos/react-ui/Typography';

/** A story to open, by its meta title and the export names of the variants worth opening; the first is the default. */
export type StoryRef = {
  title: string;
  variants: readonly string[];
};

/** A recorded autocue bundle on dx.pub. */
export type Video = {
  /** The bundle's slug: `https://dx.pub/demo/<slug>/`. */
  slug: string;
  seconds: number;
  /** Path of the video's poster frame inside the bundle. */
  poster?: string;
  /** The headline's Watch button label, e.g. `Watch in Composer`; `Watch` by default. */
  label?: string;
};

/** What a story runs against, on two fixed axes so every step reads the same way. */
export type Runs = {
  /** Where the data comes from, e.g. `Sample inbox`, `Faked call`, `Real Discord`. */
  data: string;
  ai: 'No AI' | 'Live AI' | 'Recorded AI';
};

export type Step = {
  title: string;
  description: string;
  story?: StoryRef;
  videos?: readonly Video[];
  runs: Runs;
  /** What the story needs beyond the published Storybook, e.g. `a local EDGE`. */
  needs?: string;
  /** The placeholder poster's icon for a step without a video. */
  icon?: string;
};

/** A plugin-illustrator diagram: its DSL source, laid out in the page, and the claim it makes. */
export type Figure = {
  source: string;
  caption: string;
};

export type Guide = {
  title: string;
  intro: string;
  diagram?: Figure;
  /** The demo to watch first. */
  headline: Step;
  /** The stories in viewing order. */
  steps: readonly Step[];
};

/** The guide every step that needs local setup links to. */
export const RUNNING_LOCALLY = { title: 'guides/Running locally', variant: 'RunningLocally' };

export const GITHUB = 'https://github.com/dxos/dxos/blob/main/';

const DEMOS = 'https://dx.pub/demo/';

/** Diagrams scale down to fit this height, so a tall one still fits the screen beside its caption. */
const DIAGRAM_MAX_HEIGHT_REM = 40;

/** Storybook's id for a story: the sanitized title, then the sanitized story name derived from the export name. */
export const storyId = (title: string, exportName: string): string => {
  const sanitize = (value: string) =>
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  return `${sanitize(title)}--${sanitize(exportName.replace(/([a-z0-9])([A-Z])/g, '$1 $2'))}`;
};

/** `m:ss`. */
export const duration = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** The variant's name as Storybook shows it: `AudioFile` reads "Audio file". */
const variantLabel = (variant: string) =>
  variant
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/ ([A-Z])/g, (_, letter: string) => ` ${letter.toLowerCase()}`);

/** The URL of a video's poster frame on dx.pub, or `undefined` when the video has none. */
export const posterUrl = (video?: Video): string | undefined =>
  video?.poster ? `${DEMOS}${video.slug}/${video.poster}` : undefined;

const openVideo = (video: Video) => window.open(`${DEMOS}${video.slug}/`, '_blank', 'noreferrer');

/**
 * A story's address in the manager. The preview frame is `iframe.html` beside the manager's page, so `./?path=` reaches
 * the manager wherever the Storybook is served, locally or published; open it in `_top`.
 */
export const storyHref = (title: string, variant: string) => `./?path=/story/${storyId(title, variant)}`;

/** Opens a story in the manager. */
export const StoryLink = ({
  title,
  variant,
  classNames,
  children,
}: PropsWithChildren<{ title: string; variant: string; classNames?: string }>) => (
  <Typography.Link href={storyHref(title, variant)} target='_top' classNames={classNames}>
    {children}
  </Typography.Link>
);

/** The small uppercase label over a heading, as on the DXOS Studio site. */
export const Eyebrow = ({ children }: PropsWithChildren) => (
  <Typography.Text mono classNames='text-sm uppercase tracking-[0.14em] text-accent-text'>
    {children}
  </Typography.Text>
);

/**
 * The page: its own surface and text colour, so it reads the same in either theme whatever the story layout and the
 * preview's boot CSS (which forces the body light-on-dark when the OS is dark) paint behind it.
 */
export const Page = ({ children }: PropsWithChildren) => (
  <div className='self-start w-full min-h-full bg-deck-surface text-fg'>
    <article className='px-6 lg:px-10 pb-16 max-w-[80rem] mx-auto'>{children}</article>
  </div>
);

/** The page's opening: an eyebrow, a display title, and a muted lead. */
export const Hero = ({ eyebrow, title, lead }: { eyebrow: string; title: string; lead: ReactNode }) => (
  <Layout.Flex asChild column gap='md'>
    <header className='relative pt-16 pb-12'>
      <Icon.Icon
        icon='dx--dxos--regular'
        classNames='absolute end-0 top-10 size-40 opacity-10 pointer-events-none'
        aria-hidden
      />
      <Eyebrow>{eyebrow}</Eyebrow>
      <Typography.Text asChild classNames='text-5xl font-medium tracking-tight max-w-[14em]'>
        <h1>{title}</h1>
      </Typography.Text>
      <Typography.Text tone='muted' classNames='text-xl max-w-[40em]'>
        {lead}
      </Typography.Text>
    </header>
  </Layout.Flex>
);

/** A titled band under a hairline rule: eyebrow and title on the left, a short muted blurb on the right. */
export const Section = ({
  eyebrow,
  title,
  blurb,
  children,
}: PropsWithChildren<{ eyebrow: string; title: string; blurb?: ReactNode }>) => (
  <Layout.Flex asChild column gap='lg'>
    <section className='py-12 border-t border-separator'>
      <Layout.Flex justify='between' align='baseline' gap='lg' wrap>
        <Layout.Flex column gap='xs'>
          <Eyebrow>{eyebrow}</Eyebrow>
          <Typography.Text asChild classNames='text-3xl font-medium tracking-tight'>
            <h2>{title}</h2>
          </Typography.Text>
        </Layout.Flex>
        {blurb && (
          <Typography.Text tone='muted' classNames='max-w-[32em] lg:text-end'>
            {blurb}
          </Typography.Text>
        )}
      </Layout.Flex>
      {children}
    </section>
  </Layout.Flex>
);

/** The headline's primary button carries the video's label; a card's stays short enough for its footer. */
const WatchButton = ({ video, primary }: { video: Video; primary?: boolean }) => (
  <Button.Root
    variant={primary ? 'primary' : 'default'}
    icon='ph--play--fill'
    label={`${(primary && video.label) || 'Watch'} ${duration(video.seconds)}`}
    onClick={() => openVideo(video)}
  />
);

/** The step's two tags, then what it needs from your machine, as visible text that links to Running locally. */
const Badges = ({ step }: { step: Step }) => (
  <Layout.Flex column gap='sm'>
    <Layout.Flex gap='xs' wrap>
      <Tag.Tag variant='outline' classNames='font-mono'>
        {step.runs.data}
      </Tag.Tag>
      <Tag.Tag variant='outline' classNames='font-mono'>
        {step.runs.ai}
      </Tag.Tag>
    </Layout.Flex>
    {step.needs && (
      <Layout.Flex gap='xs' align='center'>
        <Icon.Icon icon='ph--laptop--regular' size='sm' classNames='text-fg-muted' aria-hidden />
        <StoryLink title={RUNNING_LOCALLY.title} variant={RUNNING_LOCALLY.variant} classNames='text-sm'>
          Needs {step.needs}
        </StoryLink>
      </Layout.Flex>
    )}
  </Layout.Flex>
);

/** The guide's diagram, laid out in the current theme, as large as fits; its card hugs it, so no bands frame it. */
const Diagram = ({ figure }: { figure: Figure }) => {
  const { themeMode } = useThemeContext();
  const [render, setRender] = useState<DiagramRender>();
  useEffect(() => {
    let active = true;
    void renderDiagram(figure.source, themeMode === 'dark' ? 'dark' : 'light').then((result) => {
      if (active) {
        setRender(result);
      }
    });
    return () => {
      active = false;
    };
  }, [figure.source, themeMode]);

  if (!render) {
    return null;
  }
  if ('error' in render) {
    return <Typography.Text tone='muted'>Diagram failed: {render.error}</Typography.Text>;
  }

  const openFull = () =>
    window.open(URL.createObjectURL(new Blob([render.svg], { type: 'image/svg+xml' })), '_blank', 'noreferrer');
  const aspect = render.width / render.height;
  return (
    <Card.Root
      classNames='self-center'
      style={{ width: `min(100%, ${render.width}px, ${DIAGRAM_MAX_HEIGHT_REM * aspect}rem)` }}
    >
      <Card.Poster
        src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(render.svg)}`}
        alt={figure.caption}
        aspectRatio={`${render.width} / ${render.height}`}
        fit='contain'
        classNames='max-h-none'
        onClick={openFull}
      />
      <Card.Footer justify='between'>
        <Typography.Text tone='muted' classNames='text-sm'>
          {figure.caption}
        </Typography.Text>
        <Button.Root variant='ghost' icon='ph--arrows-out--regular' label='Open full size' onClick={openFull} />
      </Card.Footer>
    </Card.Root>
  );
};

/** The step's video frame, or an icon on the group surface when it has no video, so every card starts the same. */
const StepPoster = ({ step }: { step: Step }) => {
  const video = step.videos?.find((video) => video.poster);
  const poster = posterUrl(video);
  return video && poster ? (
    <Card.Poster src={poster} alt={`Watch ${step.title}`} aspectRatio='16 / 10' onClick={() => openVideo(video)} />
  ) : (
    <Card.Poster classNames='bg-group-surface'>
      <Layout.Flex center classNames='aspect-[16/10]'>
        <Icon.Icon icon={step.icon ?? 'ph--app-window--regular'} classNames='size-10 text-fg-subtle' aria-hidden />
      </Layout.Flex>
    </Card.Poster>
  );
};

/** The story's path, with its other variants as links after it. */
const StoryPath = ({ story }: { story: StoryRef }) => (
  <Layout.Flex gap='xs' classNames='min-w-0'>
    <Typography.Text mono tone='muted' truncate classNames='text-xs min-w-0'>
      {story.title}
    </Typography.Text>
    {story.variants.slice(1).map((variant) => (
      <StoryLink key={variant} title={story.title} variant={variant} classNames='shrink-0 text-xs font-mono'>
        · {variantLabel(variant)}
      </StoryLink>
    ))}
  </Layout.Flex>
);

/** A step as a Studio card: poster, numbered title, description and tags, the story path, then open and watch. */
const StepCard = ({ step, index }: { step: Step; index: number }) => (
  <Card.Root classNames='h-full'>
    <StepPoster step={step} />
    <Card.Header>
      <Layout.Flex column gap='xs' classNames='min-w-0'>
        <Eyebrow>{String(index + 1).padStart(2, '0')}</Eyebrow>
        <Card.Title>{step.title}</Card.Title>
      </Layout.Flex>
    </Card.Header>
    <Card.Body>
      <Layout.Flex column gap='sm'>
        <Card.Description>{step.description}</Card.Description>
        <Badges step={step} />
      </Layout.Flex>
    </Card.Body>
    {step.story && (
      <Card.Row>
        <StoryPath story={step.story} />
      </Card.Row>
    )}
    <Card.Footer justify='between' classNames='mt-auto'>
      {step.story ? (
        <StoryLink title={step.story.title} variant={step.story.variants[0]}>
          Open story
        </StoryLink>
      ) : (
        <span />
      )}
      <Layout.Flex gap='xs'>
        {step.videos?.map((video) => (
          <WatchButton key={video.slug} video={video} />
        ))}
      </Layout.Flex>
    </Card.Footer>
  </Card.Root>
);

/** A vignette's tour, laid out like the DXOS Studio site: hero, the demo, how it fits together, then its stories. */
export const Root = ({ guide }: { guide: Guide }) => {
  const { headline } = guide;
  const video = headline.videos?.[0];
  const poster = posterUrl(video);
  const needsSetup = guide.steps.some((step) => step.needs);
  return (
    <Page>
      <Hero eyebrow={`Guide · ${guide.steps.length} stories`} title={guide.title} lead={guide.intro} />

      <Section eyebrow='Watch first' title={headline.title}>
        <Layout.Grid gap='lg' classNames='lg:grid-cols-[3fr_2fr] items-start'>
          {video && poster && (
            <Card.Root>
              <Card.Poster
                src={poster}
                alt={`Watch ${headline.title}`}
                aspectRatio='16 / 10'
                classNames='max-h-none'
                onClick={() => openVideo(video)}
              />
            </Card.Root>
          )}
          <Layout.Flex column gap='md'>
            <Typography.Text tone='muted' classNames='text-lg'>
              {headline.description}
            </Typography.Text>
            <Badges step={headline} />
            <Layout.Flex gap='md' align='center' wrap>
              {video && <WatchButton video={video} primary />}
              {headline.story && (
                <StoryLink title={headline.story.title} variant={headline.story.variants[0]}>
                  Open story
                </StoryLink>
              )}
            </Layout.Flex>
          </Layout.Flex>
        </Layout.Grid>
      </Section>

      {guide.diagram && (
        <Section eyebrow='Architecture' title='How it fits together'>
          <Diagram figure={guide.diagram} />
        </Section>
      )}

      <Section
        eyebrow='Stories'
        title='Step by step'
        blurb={
          needsSetup ? (
            <>
              Each opens in this Storybook; a few need your own machine, as{' '}
              <StoryLink title={RUNNING_LOCALLY.title} variant={RUNNING_LOCALLY.variant}>
                Running locally
              </StoryLink>{' '}
              explains.
            </>
          ) : (
            'Each opens in this Storybook.'
          )
        }
      >
        <Layout.Grid gap='md' classNames='grid-cols-[repeat(auto-fill,minmax(17rem,1fr))]'>
          {guide.steps.map((step, index) => (
            <StepCard key={step.title} step={step} index={index} />
          ))}
        </Layout.Grid>
      </Section>
    </Page>
  );
};
