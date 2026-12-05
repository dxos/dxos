//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Operation from '@dxos/compute/Operation';
import * as Skill from '@dxos/compute/Skill';
import * as Template from '@dxos/compute/Template';
import { trim } from '@dxos/util';

import { ViewportOperation } from '#types';

/** Registry key of the viewport skill. */
export const key = 'org.dxos.skill.viewport';

// Carried on the definition so a host that serves it over MCP can map its tool ids back to
// operations without the plugin being activated.
export const operations: readonly Operation.Definition.Any[] = [
  ViewportOperation.ListSurfaces,
  ViewportOperation.QueryGraph,
  ViewportOperation.CaptureSurface,
];

const visible = Operation.toolName(ViewportOperation.ListSurfaces);
const query = Operation.toolName(ViewportOperation.QueryGraph);
const screenshot = Operation.toolName(ViewportOperation.CaptureSurface);

export const make = () =>
  Skill.make({
    key,
    name: 'Viewport',
    description:
      'See what the user sees in the app: the open planks and surfaces, the app graph behind them, and screenshots of them.',
    tools: Skill.toolDefinitions({ operations: [...operations] }),
    instructions: Template.make({
      source: trim`
        {{! Viewport }}

        You can see what the user is looking at in this app window. These tools read the live UI on the
        user's own device: they work only while the conversation runs in the user's app, and fail
        anywhere else (in the background, on the server, in a sandbox). If they fail that way, say so
        rather than guessing what is on screen.

        Use them when the user refers to what is in front of them — "this", "here", "the chart on the
        right", "what am I looking at", "why does this look wrong" — or when you need to know which
        object they are working on before acting on it.

        How to look:
        1. Start with ${visible}. It lists the layout, the attended (focused) item, and each visible plank
           and surface with its id, role, label and the object it shows (DXN, typename, name). The
           attended plank is usually what "this" means. This is cheap; call it again whenever the
           user may have moved.
        2. Use ${query} to go further than the screen: pass a plank id to see its children, or no id to
           see the top of the app (spaces, sections). Set actions: true to learn what the UI offers on a
           node — each action names the operation it invokes. Keep depth and limit small and drill down.
        3. Use ${screenshot} only when structure is not enough: to check how something renders, read a
           chart, an image or a canvas, or see a visual problem the user describes. Pass an id (and role,
           when several surfaces share it) from ${visible}. An image is expensive — take one surface at
           a time, never the same one twice without a reason.

        Prefer object identity over pixels: once you know the object's DXN, read and change it with the
        tools that own that type rather than describing it from a screenshot. Do not narrate the tool
        calls; tell the user what you found.
      `,
    }),
    agentCanEnable: true,
  });
