//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

import * as AppAnnotation from '@dxos/app-toolkit/AppAnnotation';
import * as Skill from '@dxos/compute/Skill';
import { Annotation, Collection, DXN, Format, Obj, Ref, Type } from '@dxos/echo';
import * as MediaArtifact from '@dxos/plugin-studio/MediaArtifact';
import * as Variant from '@dxos/plugin-studio/Variant';
import { toSlug } from '@dxos/react-ui-grid-layout/model';
import {
  Template as PageTemplate,
  SlideFooter,
  SlideTheme,
  applyEdit,
  frontmatterLayout,
  normalizeTemplate,
  setFrontmatter,
  takesFrontmatter,
} from '@dxos/react-ui-slides/dialect';
import { Text } from '@dxos/schema';

import { PresenterNamespace } from '../namespace.ts';

export { contentTitle } from '../deck/heading.ts';

/** Key of the presenter skill, attached to the Presentation type. */
export const SKILL_KEY = 'org.dxos.skill.presenter';

/**
 * A page a slide is laid out on, kept by the presentation so its slides share it: the page's size, its tracks and the
 * named cells a slide fills. A slide fills cells and may join adjacent ones; it never moves a line of the page.
 */
export class Template extends Type.makeObject<Template>(DXN.make('org.dxos.type.slideTemplate', '0.1.0'))(
  Schema.Struct({
    ...PageTemplate.fields,
    name: Schema.optional(Schema.String),
    cols: PageTemplate.fields.cols.pipe(Annotation.FormInputAnnotation.set(false)),
    rows: PageTemplate.fields.rows.pipe(Annotation.FormInputAnnotation.set(false)),
    cells: PageTemplate.fields.cells.pipe(Annotation.FormInputAnnotation.set(false)),
  }).pipe(
    Annotation.LabelAnnotation.set(['name']),
    Annotation.IconAnnotation.set({ icon: 'ph--layout--regular', hue: 'indigo' }),
  ),
) {}

/**
 * One slide of a presentation, owned by it: its content (an owned markdown `Text`, parented to the slide, or a link to
 * any ECHO object) and the slide's own metadata, which applies whatever the content is.
 */
export class Slide extends Type.makeObject<Slide>(DXN.make('org.dxos.type.slide', '0.1.0'))(
  Schema.Struct({
    /** An owned `Text` (parented to this slide) or a linked object, which keeps its own parent. */
    content: Ref.Ref(Obj.Unknown).pipe(Annotation.FormInputAnnotation.set(false)),
    /** Overrides the label read from the content: its frontmatter's `title`, else its first heading. */
    title: Schema.optional(Schema.String),
    /** Left out when the deck is presented; the grid still shows it. */
    hidden: Schema.optional(Schema.Boolean),
    /** Recorded voice-overs of the slide (takes), owned by it, oldest first. */
    takes: Schema.Array(Ref.Ref(Variant.Variant)).pipe(
      Annotation.SetParent.set(),
      Annotation.FormInputAnnotation.set(false),
      Schema.optional,
    ),
    /** The take that voices the slide when the presentation's voice-over is played or exported. */
    mainTake: Schema.optional(Ref.Ref(Variant.Variant)).pipe(Annotation.FormInputAnnotation.set(false)),
    /** Desired length in seconds, shown against the time spent on the slide while presenting. */
    duration: Schema.optional(
      Schema.Number.pipe(Schema.check(Schema.isGreaterThan(0))).annotate({
        title: 'Duration',
        description: 'Desired length of the slide, in seconds.',
      }),
    ),
    /** Speaker notes, for any content. */
    notes: Schema.optional(Ref.Ref(Text.Text)).pipe(Annotation.FormInputAnnotation.set(false)),
    /** The image a layout places (cover and image layouts): a generated media artifact. */
    image: Schema.optional(Ref.Ref(MediaArtifact.MediaArtifact)).pipe(Annotation.FormInputAnnotation.set(false)),
  }).pipe(
    Annotation.LabelAnnotation.set(['title']),
    Annotation.IconAnnotation.set({ icon: 'ph--rectangle--regular', hue: 'indigo' }),
    Skill.SkillsAnnotation.set([SKILL_KEY]),
  ),
) {}

/**
 * An ordered deck of slides, each a `Slide` it owns.
 */
export class Presentation extends Type.makeObject<Presentation>(DXN.make('org.dxos.type.presentation', '0.2.0'))(
  Schema.Struct({
    name: Schema.optional(Schema.String),
    description: Schema.optional(Schema.String.pipe(Format.FormatAnnotation.set(Format.TypeFormat.Text))),
    /** Slides in order, each parented to the presentation. */
    slides: Schema.Array(Ref.Ref(Slide)).pipe(Annotation.FormInputAnnotation.set(false)),
    /** The pages its slides are laid out on, owned by it; a slide names one by name in its frontmatter's `layout:`. */
    templates: Schema.Array(Ref.Ref(Template)).pipe(
      Annotation.SetParent.set(),
      Annotation.FormInputAnnotation.set(false),
      Schema.optional,
    ),
    /** Overrides the first slide's `theme:` headmatter for every slide, linked objects included; edited by `PresentationProperties`. */
    theme: Schema.optional(SlideTheme.Settings).pipe(Annotation.FormInputAnnotation.set(false)),
    /** Drawn on every slide, linked objects included, unless the slide's frontmatter says otherwise; edited by `PresentationProperties`. */
    footer: Schema.optional(SlideFooter.Settings).pipe(Annotation.FormInputAnnotation.set(false)),
  }).pipe(
    Annotation.LabelAnnotation.set(['name']),
    Annotation.IconAnnotation.set({ icon: 'ph--presentation--regular', hue: 'indigo' }),
    Annotation.UserType.set({ tags: [Collection.ItemTag] }),
    Skill.SkillsAnnotation.set([SKILL_KEY]),
    // Its navtree node lists `slides`; a slide is deleted only through the undoable space Delete.
    AppAnnotation.ContainerAnnotation.set({
      property: 'slides',
      deleteOwned: true,
      removeLabel: ['remove-section.label', { ns: PresenterNamespace.key }],
    }),
  ),
) {}

const clampIndex = (index: number | undefined, length: number): number =>
  index === undefined ? length : Math.max(0, Math.min(index, length));

/**
 * A slide showing `content`; owned markdown `Text` content is parented to the slide.
 */
export const makeSlide = (content: Obj.Unknown, props: Omit<Partial<Slide>, 'content'> = {}): Slide => {
  const slide = Obj.make(Slide, { ...props, content: Ref.make(content) });
  if (Obj.instanceOf(Text.Text, content)) {
    Obj.setParent(content, slide);
  }
  return slide;
};

/** A page as an object a presentation can keep and its slides can name. */
export const makeTemplate = (template: PageTemplate): Template => Obj.make(Template, template);

/** Adds a page to a presentation, which owns it from then on; returns the stored template. */
export const addTemplate = (presentation: Presentation, page: PageTemplate): Template => {
  const template = makeTemplate(page);
  Obj.update(presentation, (presentation) => {
    presentation.templates = [...(presentation.templates ?? []), Ref.make(template)];
    Obj.setParent(template, presentation);
  });
  return template;
};

/**
 * The page a stored template states, as the renderer and the page editor take it; none where what is stored is not a
 * page that can be drawn.
 */
export const getPage = (template: Obj.Snapshot<Template> | Template): PageTemplate | undefined => {
  const { name, width, height, unit, cols, rows, cells } = template;
  return normalizeTemplate({
    ...(name !== undefined && { name }),
    ...(unit !== undefined && { unit }),
    width,
    height,
    cols,
    rows,
    cells,
  });
};

type MutableCell = Obj.Mutable<Template>['cells'][number];
type MutableGrid = NonNullable<MutableCell['grid']>;

/** A grid as plain data of its own, since what the page editor hands on is frozen and shared with its history. */
const mutableGrid = (grid: Pick<PageTemplate, 'cols' | 'rows' | 'cells'>): MutableGrid => ({
  cols: grid.cols.map((track) => ({ ...track })),
  rows: grid.rows.map((track) => ({ ...track })),
  cells: grid.cells.map(({ grid: inner, ...cell }) => ({ ...cell, ...(inner && { grid: mutableGrid(inner) }) })),
});

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Writes an edited page to its stored template; only what differs is written, so a dragged guide rewrites no cell. */
export const setPage = (template: Template, page: PageTemplate): void => {
  const { cols, rows, cells } = mutableGrid(page);
  Obj.update(template, (template) => {
    if (template.name !== page.name) {
      template.name = page.name;
    }
    if (template.width !== page.width) {
      template.width = page.width;
    }
    if (template.height !== page.height) {
      template.height = page.height;
    }
    if (template.unit !== page.unit) {
      template.unit = page.unit;
    }
    if (!same(template.cols, cols)) {
      template.cols = cols;
    }
    if (!same(template.rows, rows)) {
      template.rows = rows;
    }
    if (!same(template.cells, cells)) {
      template.cells = cells;
    }
  });
};

type MakeProps = {
  name?: string;
  description?: string;
  theme?: SlideTheme.Settings;
  footer?: SlideFooter.Settings;
};

/** A page as a slide's `layout:` names it: by its name, else by its id. */
type Named = { id: string; name?: string };

const nameKey = (template: Named): string => toSlug(template.name ?? '');

/**
 * How a slide's `layout:` names `template` among the pages `templates` its presentation keeps: its name as a slug
 * (`Two columns copy` is `two-columns-copy`), else its id as one, where the name makes none or an earlier page
 * already goes by it. A page not among `templates` counts as after them.
 */
export const layoutName = (template: Named, templates: readonly Named[] = []): string => {
  const key = nameKey(template);
  const index = templates.findIndex((other) => other.id === template.id);
  const before = index < 0 ? templates : templates.slice(0, index);
  // Another page's id is its key once its name is taken, so a name matching that id would name two pages.
  const otherId = (other: Named) => other.id !== template.id && toSlug(other.id) === key;
  return key.length > 0 && !before.some((other) => nameKey(other) === key) && !templates.some(otherId)
    ? key
    : toSlug(template.id);
};

/**
 * The page of `templates` that a slide's `layout:` names, as `layoutName` names it; the layout is read as a slug, so
 * one written as the page's name still finds it, and a page named after a built-in layout takes that layout's place.
 */
export const findTemplate = <T extends Named>(templates: readonly T[], layout: string | undefined): T | undefined => {
  const wanted = toSlug(layout ?? '');
  if (wanted.length === 0) {
    return undefined;
  }
  // By id as well, so a slide written while another page shared the name still finds its page once that one goes.
  return (
    templates.find((template) => layoutName(template, templates) === wanted) ??
    templates.find((template) => toSlug(template.id) === wanted)
  );
};

/**
 * Rewrites the `layout:` of each slide of `presentation` that named a page in `before` but would name another page, or
 * none, in `after`, so renaming a page keeps every slide on the page it was laid out on. Only a rename is followed:
 * where the pages themselves differ (one added, deleted, moved or still loading) nothing is rewritten, since a slide
 * then may well mean the page its key now finds.
 */
export const keepLayouts = async (
  presentation: Presentation,
  before: readonly Named[],
  after: readonly Named[],
): Promise<void> => {
  const renamed =
    before.length === after.length &&
    before.every((page, index) => page.id === after[index].id) &&
    before.some((page, index) => page.name !== after[index].name);
  if (!renamed) {
    return;
  }
  // Loaded first, since the names `before` gives are gone once the rename is taken and a slide still loading is missed.
  const loaded = await Promise.all(
    presentation.slides.map(async (ref) => {
      const slide = await ref.tryLoad();
      const content = slide && (await slide.content.tryLoad());
      return slide && content && isOwnedContent(slide, content) ? content : undefined;
    }),
  );
  for (const content of loaded) {
    if (!content) {
      continue;
    }
    const markdown = content.content;
    const layout = frontmatterLayout(markdown);
    const page = findTemplate(before, layout);
    const now = page && after.find((other) => other.id === page.id);
    if (now && findTemplate(after, layout)?.id !== now.id) {
      Obj.update(content, (content) => {
        content.content = applyEdit(markdown, setFrontmatter(markdown, { layout: layoutName(now, after) }));
      });
    }
  }
};

/** A slide to make: its markdown, and a page to lay it out on, which its frontmatter's `layout:` is set to name. */
export type SlideProps = string | { content: string; template?: Template };

/**
 * Creates a presentation with one owned markdown slide per entry; it owns each page a slide is laid out on.
 */
export const make = ({
  name,
  description,
  theme,
  footer,
  slides = [],
}: MakeProps & { slides?: readonly SlideProps[] } = {}): Presentation => {
  const entries = slides.map((slide) => (typeof slide === 'string' ? { content: slide } : slide));
  const templates = [...new Set(entries.flatMap(({ template }) => (template ? [template] : [])))];
  const owned = entries.map(({ content, template }) => {
    if (template && !takesFrontmatter(content)) {
      throw new Error('A slide laid out on a page needs frontmatter that can take its `layout:` key.');
    }
    return makeSlide(
      Text.make({
        content: template
          ? applyEdit(content, setFrontmatter(content, { layout: layoutName(template, templates) }))
          : content,
      }),
    );
  });
  const presentation = Obj.make(Presentation, {
    name,
    description,
    theme,
    footer,
    slides: owned.map((slide) => Ref.make(slide)),
    ...(templates.length > 0 && { templates: templates.map((template) => Ref.make(template)) }),
  });
  // Parent is set after the refs exist because setParent warns when the parent holds no ref.
  for (const owner of [...owned, ...templates]) {
    Obj.setParent(owner, presentation);
  }
  return presentation;
};

/**
 * Whether a slide's content is its own markdown `Text`, rather than a linked object.
 */
export const isOwnedContent = (slide: Slide, content: Obj.Unknown): content is Text.Text =>
  Obj.instanceOf(Text.Text, content) && Obj.getParent(content)?.id === slide.id;

/**
 * The slide an object belongs to: the slide itself, or the slide owning a markdown `Text`.
 */
export const getSlide = (object: Obj.Unknown): Slide | undefined => {
  if (Obj.instanceOf(Slide, object)) {
    return object;
  }
  const parent = Obj.getParent(object);
  return Obj.instanceOf(Slide, parent) ? parent : undefined;
};

/**
 * The presentation a slide, or a slide's owned `Text`, belongs to.
 */
export const getPresentation = (object: Obj.Unknown): Presentation | undefined => {
  const slide = getSlide(object);
  const parent = slide && Obj.getParent(slide);
  return Obj.instanceOf(Presentation, parent) ? parent : undefined;
};

/**
 * The slide showing `object`, if the presentation has one (the object is its content, or the slide itself).
 */
export const findSlide = (presentation: Presentation, object: Obj.Unknown): Slide | undefined =>
  presentation.slides
    .map((ref) => ref.target)
    .find((slide): slide is Slide => !!slide && (slide.id === object.id || Ref.hasEntityId(object.id)(slide.content)));

/**
 * Inserts a new owned markdown slide at the index (default: append).
 */
export const addSlide = (presentation: Presentation, content: string, index?: number): Slide => {
  const slide = makeSlide(Text.make({ content }));
  Obj.update(presentation, (presentation) => {
    presentation.slides.splice(clampIndex(index, presentation.slides.length), 0, Ref.make(slide));
    // Inside the update so subscribers never see the slide before its owner.
    Obj.setParent(slide, presentation);
  });
  return slide;
};

/**
 * Links an existing object as a new slide without taking ownership of it; no-op if a slide already shows it.
 */
export const link = (presentation: Presentation, object: Obj.Unknown, index?: number): Slide | undefined => {
  if (findSlide(presentation, object)) {
    return undefined;
  }
  const slide = makeSlide(object);
  Obj.update(presentation, (presentation) => {
    presentation.slides.splice(clampIndex(index, presentation.slides.length), 0, Ref.make(slide));
    Obj.setParent(slide, presentation);
  });
  return slide;
};

/**
 * Removes a slide (given the slide or the object it shows): the slide and its owned content are deleted, a linked
 * object is only unlinked.
 */
export const remove = (presentation: Presentation, target: Obj.Unknown): void => {
  const slide = Obj.instanceOf(Slide, target) ? target : findSlide(presentation, target);
  const index = slide ? presentation.slides.findIndex(Ref.hasEntityId(slide.id)) : -1;
  if (!slide || index < 0) {
    return;
  }
  Obj.update(presentation, (presentation) => {
    presentation.slides.splice(index, 1);
  });
  const db = Obj.getDatabase(slide);
  const content = slide.content.target;
  if (content && isOwnedContent(slide, content)) {
    db?.remove(content);
  }
  db?.remove(slide);
};

/**
 * Moves the slide at `from` to `to`.
 */
export const move = (presentation: Presentation, from: number, to: number): void => {
  Obj.update(presentation, (presentation) => {
    if (from < 0 || from >= presentation.slides.length) {
      return;
    }
    // A fresh ref is required because a ref already held by the array fails validation on re-insert.
    const slide = Ref.fromURI(presentation.slides[from].uri);
    presentation.slides.splice(from, 1);
    presentation.slides.splice(clampIndex(to, presentation.slides.length), 0, slide);
  });
};
