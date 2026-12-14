//
// Copyright 2024 DXOS.org
//

import * as Project from '@dxos/compute/Project';
import { Feed, Tag } from '@dxos/echo';
import { AccessToken, Cursor } from '@dxos/link';
import { TagIndex } from '@dxos/schema';
import { Event, Message } from '@dxos/types';

import { Calendar, ExtractedFrom, Mailbox } from '#types';

/**
 * Schemas this plugin registers, loaded on demand: the capability activates at idle,
 * so naming them here keeps them out of the plugin body's module graph.
 *
 * `Tag` and `Feed` are core ECHO types no plugin contributes, but this one creates Tags (drafts and labels via
 * `SystemTags.toggleTag` / `Mailbox.applyTag`) and a mailbox's annotations Feed (`Mailbox.findOrCreateAnnotations`),
 * so they have to be registered wherever the operations run: an EDGE bundle registers only what its plugin contributes.
 */
export default [
  Event.Event,
  Mailbox.Mailbox,
  Calendar.Calendar,
  Message.Message,
  ExtractedFrom.ExtractedFrom,
  TagIndex.TagIndex,
  Project.Project,
  AccessToken.AccessToken,
  Cursor.Cursor,
  Tag.Tag,
  Feed.Feed,
];
