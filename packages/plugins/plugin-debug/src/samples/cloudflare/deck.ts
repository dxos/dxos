//
// Copyright 2026 DXOS.org
//

import { DSL } from '@dxos/diagram';
import { EID } from '@dxos/echo';
import type * as Canvas from '@dxos/plugin-canvas/Canvas';
import type * as Drawing from '@dxos/plugin-illustrator/Drawing';
import * as Presentation from '@dxos/plugin-presenter/Presentation';

import agentsDiagram from './diagrams/agents.dx?raw';
import appDiagram from './diagrams/app.dx?raw';
import architectureDiagram from './diagrams/architecture.dx?raw';
import echoDiagram from './diagrams/echo.dx?raw';
import pluginsDiagram from './diagrams/plugins.dx?raw';
import reactDiagram from './diagrams/react.dx?raw';
import runtimeDiagram from './diagrams/runtime.dx?raw';
import spacesDiagram from './diagrams/spaces.dx?raw';
import superagentDiagram from './diagrams/superagent.dx?raw';
import agents from './slides/agents.md?raw';
import app from './slides/app.md?raw';
import appendix from './slides/appendix.md?raw';
import architecture from './slides/architecture.md?raw';
import composer from './slides/composer.md?raw';
import cover from './slides/cover.md?raw';
import echo from './slides/echo.md?raw';
import fit from './slides/fit.md?raw';
import model from './slides/model.md?raw';
import proofs from './slides/proofs.md?raw';
import react from './slides/react.md?raw';
import runtime from './slides/runtime.md?raw';
import spaces from './slides/spaces.md?raw';
import stack from './slides/stack.md?raw';
import status from './slides/status.md?raw';
import superagent from './slides/superagent.md?raw';
import thesis from './slides/thesis.md?raw';
import { TEMPLATES, type TemplateName } from './templates.ts';

/** A diagram the deck draws: its text, written as intent (`diagram kind=grid`), and the id a slide embeds it by. */
export type Diagram = { id: string; source: string };

/**
 * A slide of the deck: a markdown file in the presenter's dialect, titled by its frontmatter or its first heading,
 * and the page of {@link TEMPLATES} it is laid out on where its frontmatter's layout does not lay it out.
 */
export type Slide = { id: string; markdown: string; template?: TemplateName };

/** The diagrams, each drawn once and listed in the order the slides show them; a slide embeds one by naming it (`<Surface ref="{{echo}}" />`). */
export const DIAGRAMS: readonly Diagram[] = [
  { id: 'runtime', source: runtimeDiagram },
  { id: 'spaces', source: spacesDiagram },
  { id: 'plugins', source: pluginsDiagram },
  { id: 'react', source: reactDiagram },
  { id: 'agents', source: agentsDiagram },
  { id: 'superagent', source: superagentDiagram },
  { id: 'echo', source: echoDiagram },
  { id: 'app', source: appDiagram },
  { id: 'architecture', source: architectureDiagram },
];

/** The slides in the order they are presented; `slides/<id>.md` is where a title or a note is changed. */
export const SLIDES: readonly Slide[] = [
  { id: 'cover', markdown: cover },
  { id: 'stack', markdown: stack, template: 'cards-4x2' },
  { id: 'thesis', markdown: thesis, template: 'points-2x5' },
  { id: 'fit', markdown: fit, template: 'rows-4' },
  { id: 'echo', markdown: echo },
  { id: 'model', markdown: model },
  { id: 'spaces', markdown: spaces },
  { id: 'composer', markdown: composer },
  { id: 'app', markdown: app },
  { id: 'runtime', markdown: runtime },
  { id: 'proofs', markdown: proofs },
  // Kept behind the demo for questions.
  { id: 'appendix', markdown: appendix },
  { id: 'status', markdown: status, template: 'cards-3' },
  { id: 'architecture', markdown: architecture },
  { id: 'react', markdown: react },
  { id: 'agents', markdown: agents },
  { id: 'superagent', markdown: superagent },
];

/** Where a slide embeds a diagram: the diagram's id in braces, replaced with a reference to its drawing. */
const PLACEHOLDER = /\{\{([a-z-]+)\}\}/g;

/** A slide's title, as the presenter labels it: its frontmatter's `title`, else its first heading, else its id. */
export const slideTitle = ({ id, markdown }: Slide): string => Presentation.contentTitle(markdown) ?? id;

/** The name a diagram's drawing takes: the title of the slide that embeds it, or its id where none does. */
export const diagramTitle = (diagram: string): string => {
  const slide = SLIDES.find(({ markdown }) => markdown.includes(`{{${diagram}}}`));
  return slide ? slideTitle(slide) : diagram;
};

/** The page a diagram states unless it needs another: a slide fits the page whole, so one page is one card size across slides. */
export const STUDIO_PAGE = { x: 0, y: 0, width: 1600, height: 880 } as const;

/** The frame a diagram's slide fits, as its own text states it: a wider page uses the slide's width, a smaller one draws larger. */
export const diagramPage = ({ source }: Diagram) => {
  const [, width, height] = source.match(/\bsize=(\d+)x(\d+)\b/) ?? [];
  return width && height ? { x: 0, y: 0, width: Number(width), height: Number(height) } : STUDIO_PAGE;
};

/** How far a slide may magnify the page. A fit stops at 1:1 by default, and a slide is wider than the page. */
const FIT_ZOOM = 4;

/**
 * The canvas a slide is drawn on: the deck's look, its 8px pitch, and the diagram's page as what a fit frames. The
 * Neu ground draws no grid of its own, so `backgroundGrid` gives the drawing something to place against.
 */
export const studioCanvas = (diagram: Diagram): Partial<Canvas.CanvasSettings> => ({
  styleSet: 'neu',
  background: 'neu',
  grid: 8,
  backgroundGrid: 'dots',
  fitFrame: diagramPage(diagram),
  fitZoom: FIT_ZOOM,
});

/** The commands a diagram's text draws; one that does not parse is a broken bundled file, so it throws. */
export const diagramCommands = ({ id, source }: Diagram) => {
  const { commands, problems } = DSL.parse(source);
  const errors = problems.filter(({ severity }) => severity === 'error');
  if (errors.length > 0) {
    throw new Error(`The ${id} diagram does not parse: ${errors.map(({ message }) => message).join(' · ')}`);
  }
  return commands;
};

const DESCRIPTION =
  'DXOS as canvas drawings: ECHO as a hyperspace of spaces, its layers, the plugin model, Composer, ' +
  'the architecture, agents and their feeds, a chat and an agent at work.';

/**
 * The presentation: a slide per file of {@link SLIDES}, each `{{id}}` replaced with that diagram's drawing as
 * a space-relative reference, so the embed resolves in whatever space the template seeds. It owns the pages its
 * slides are laid out on.
 */
export const makeStudioDeck = (drawings: ReadonlyMap<string, Drawing.Drawing>): Presentation.Presentation => {
  // One object per page the deck uses, so slides on the same page share it.
  const templates = new Map(
    [...new Set(SLIDES.flatMap(({ template }) => (template ? [template] : [])))].map((name) => [
      name,
      Presentation.makeTemplate(TEMPLATES[name]),
    ]),
  );
  return Presentation.make({
    name: 'DXOS',
    description: DESCRIPTION,
    theme: {
      accent: '#2d6fff',
      heading: '#06c5fd',
      subheading: '#ff7a45',
      foreground: '#b3b8c0',
      font: 'space-grotesk',
      monoFont: 'fira',
    },
    footer: { left: 'DXOS', right: '<SlideCurrentNo />/<SlidesTotal />' },
    slides: SLIDES.map(({ id, markdown, template }) => ({
      content: markdown.replaceAll(PLACEHOLDER, (placeholder, diagram: string) => {
        const drawing = drawings.get(diagram);
        if (!drawing) {
          throw new Error(`The ${id} slide embeds an unknown diagram: ${placeholder}.`);
        }
        return EID.make({ entityId: drawing.id });
      }),
      template: template && templates.get(template),
    })),
  });
};
