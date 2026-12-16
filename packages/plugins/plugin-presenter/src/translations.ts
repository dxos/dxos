//
// Copyright 2023 DXOS.org
//

import { Type } from '@dxos/echo';
import { translations as gridLayoutTranslations } from '@dxos/react-ui-grid-layout/translations';
import { translations as slidesTranslations } from '@dxos/react-ui-slides/translations';
import type * as Theme from '@dxos/react-ui/Theme';
import { Text } from '@dxos/schema';

import { Presentation } from '#types';

import { PresenterNamespace } from './namespace.ts';

export const translations = [
  {
    'en-US': {
      [Type.getTypename(Presentation.Presentation)]: {
        'typename.label': 'Presentation',
        'typename.label_zero': 'Presentations',
        'typename.label_one': 'Presentation',
        'typename.label_other': 'Presentations',
        'object-name.placeholder': 'New presentation',
        'add-object.label': 'Add presentation',
        'rename-object.label': 'Rename presentation',
        'delete-object.label': 'Delete presentation',
        'object-deleted.label': 'Presentation deleted',
      },
      // `Text` is an SDK type with no plugin of its own, so nothing names it and the UI falls back to its typename.
      // Named here because a slide's own content is one; move it if a plugin ever takes ownership of the type.
      [Type.getTypename(Text.Text)]: {
        'typename.label': 'Text',
        'typename.label_zero': 'Text',
        'typename.label_one': 'Text',
        'typename.label_other': 'Text',
      },
      [Type.getTypename(Presentation.Slide)]: {
        'typename.label': 'Slide',
        'typename.label_zero': 'Slides',
        'typename.label_one': 'Slide',
        'typename.label_other': 'Slides',
        'object-name.placeholder': 'New slide',
        'rename-object.label': 'Rename slide',
        'delete-object.label': 'Delete slide',
        'object-deleted.label': 'Slide deleted',
      },
      [Type.getTypename(Presentation.Template)]: {
        'typename.label': 'Slide template',
        'typename.label_zero': 'Slide templates',
        'typename.label_one': 'Slide template',
        'typename.label_other': 'Slide templates',
        'object-name.placeholder': 'New slide template',
        'rename-object.label': 'Rename slide template',
        'delete-object.label': 'Delete slide template',
        'object-deleted.label': 'Slide template deleted',
      },
      [PresenterNamespace.key]: {
        'plugin.name': 'Presenter',
        'templates.label': 'Templates',
        'add-template.label': 'New template',
        'template-copy.name': '{{name}} copy',
        'template-read-only.message':
          'Fix the slide’s frontmatter to edit its layout: it must hold `key: value` lines.',
        'toggle-presentation.label': 'Present',
        'slide-pending.label': 'Loading…',
        'theme-group.label': 'Theme',
        'footer-group.label': 'Footer',
        'theme-color.placeholder': 'From theme',
        'default-font.placeholder': '{{font}} (default)',
        'add-slide.label': 'Add slide',
        'add-slide-layout.label': 'Layout of new slides',
        'slide-gallery.label': 'Slides',
        'grid-size-small.label': 'Small thumbnails',
        'grid-size-large.label': 'Large thumbnails',
        'add-section.label': 'Add to presentation',
        'untitled-object.label': 'Untitled {{type}}',
        'slide-fallback.label': 'Slide {{count}}',
        'remove-section.label': 'Remove from presentation',
        'delete-slide.label': 'Delete slide',
        'hide-slide.label': 'Hide slide',
        'show-slide.label': 'Show slide',
        'missing-object.label': 'Missing object',
        'recursive-embed.label': 'Embedded in itself',
        'slide-layout.label': 'Layout',
        'layout.default.label': 'Default',
        'layout.cover.label': 'Cover',
        'layout.center.label': 'Center',
        'layout.section.label': 'Section',
        'layout.intro.label': 'Intro',
        'layout.end.label': 'End',
        'layout.fact.label': 'Fact',
        'layout.statement.label': 'Statement',
        'layout.quote.label': 'Quote',
        'layout.two-cols.label': 'Two columns',
        'layout.two-cols-header.label': 'Titled columns',
        'layout.three-cols.label': 'Three columns',
        'layout.two-by-two.label': 'Two by two',
        'layout.image.label': 'Image',
        'layout.image-left.label': 'Image left',
        'layout.image-right.label': 'Image right',
        'layout.full.label': 'Full bleed',
        'layout.none.label': 'None',
        'insert-click.label': 'Reveal on click',
        'insert-clicks.label': 'Reveal list items one by one',
        'insert-column.label': 'Start the next column',
        'insert-object.label': 'Insert object',
        'slide-background.label': 'Background',
        'background-image.label': 'Image URL',
        'background-video.label': 'Video URL',
        'slide-notes.label': 'Speaker notes',
        'editor-mode.label': 'Edit as',
        'edit-markdown.label': 'Edit the markdown',
        'edit-on-slide.label': 'Edit on the slide',
        'edit-template.label': 'Edit the slide template',
        'previous-slide.label': 'Previous slide',
        'next-slide.label': 'Next slide',
        'present-from-here.label': 'Present from this slide',
        'slide-preview.label': 'Slide',
        'slide-position.label': '{{index}} / {{count}}',
        'no-notes.label': 'No speaker notes for this slide.',
        'next-slide-notes.label': 'Next: {{title}}',
        'speaker-notes-window.title': 'Speaker notes: {{name}}',
        'open-speaker-notes.label': 'Open speaker notes',
      },
    },
  },
  // The region and page editors are drawn by the slides package and the grid editor under them by the grid layout
  // package; each names its own controls.
  ...slidesTranslations,
  ...gridLayoutTranslations,
] as const satisfies Theme.Resource[];
