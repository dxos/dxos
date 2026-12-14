//
// Copyright 2025 DXOS.org
//

// Surface components that cannot be expressed as a `props` mapper, because they resolve graph nodes
// via hooks to find the mailbox or calendar that scopes the subject.

import React from 'react';

import * as Hooks from '@dxos/app-toolkit/Hooks';
import * as GraphNode from '@dxos/graph/GraphNode';
import * as GraphHooks from '@dxos/plugin-graph/Hooks';
import { type Event, type Message } from '@dxos/types';

import { EventArticle, MessageArticle } from '#containers';
import { Calendar, Mailbox } from '#types';

export type MessageArticleSurfaceProps = {
  role: string;
  subject: Message.Message;
  attendableId: string;
  nodeId?: string;
};

/** Resolves the mailbox that scopes a message's conversation from the graph. */
export const MessageArticleSurface = ({
  role,
  subject,
  attendableId,
  nodeId = attendableId,
}: MessageArticleSurfaceProps) => {
  const { graph } = Hooks.useAppGraph();
  const parent = GraphHooks.useNode(graph, GraphNode.parentId(nodeId));
  // A message lives under its mailbox view; every mailbox view carries the mailbox as its node
  // `data`, so use that (not `properties.mailbox`, which only some views set) to scope the
  // conversation lookup in MessageArticle.
  const mailbox = Mailbox.instanceOf(parent?.data) ? parent.data : undefined;

  return <MessageArticle role={role} subject={subject} attendableId={attendableId} nodeId={nodeId} mailbox={mailbox} />;
};

export type EventArticleSurfaceProps = {
  role: string;
  subject: Event.Event;
  attendableId: string;
  nodeId?: string;
  /** The calendar the surface data names; otherwise resolved from the event's parent graph node. */
  companionTo?: unknown;
};

/** Resolves the calendar an event belongs to; renders nothing when none is found. */
export const EventArticleSurface = ({
  role,
  subject,
  attendableId,
  nodeId = attendableId,
  companionTo,
}: EventArticleSurfaceProps) => {
  const { graph } = Hooks.useAppGraph();
  const parentNode = GraphHooks.useNode(graph, GraphNode.parentId(nodeId));
  const calendar = Calendar.instanceOf(companionTo)
    ? companionTo
    : Calendar.instanceOf(parentNode?.data)
      ? parentNode.data
      : undefined;
  if (!calendar) {
    return null;
  }

  return (
    <EventArticle role={role} subject={subject} attendableId={attendableId} nodeId={nodeId} companionTo={calendar} />
  );
};
