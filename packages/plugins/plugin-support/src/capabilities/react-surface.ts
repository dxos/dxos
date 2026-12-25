//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import * as DeckSurface from '@dxos/plugin-deck/DeckSurface';
import * as SpaceSchema from '@dxos/plugin-space/SpaceSchema';
import * as Position from '@dxos/util/Position';

import {
  DiscordPanel,
  FeedbackPanel,
  HelpMenu,
  ReportIssueDialog,
  ShortcutsDialogContent,
  ShortcutsHints,
  ShortcutsList,
  SupportArticle,
  SupportCompanion,
  SupportHomeCompanion,
  SupportSettings,
} from '#containers';
import { Support } from '#types';

import { REPORT_ISSUE_DIALOG, SHORTCUTS_DIALOG } from '../constants.ts';
import { SupportNamespace } from '../namespace.ts';

export default Capability.makeModule(() =>
  Effect.succeed(
    Capability.contribute(Capabilities.ReactSurface, [
      Surface.create({
        id: 'supportTicket',
        filter: AppSurface.oneOf(
          AppSurface.object(AppSurface.Article, Support.Ticket),
          AppSurface.object(AppSurface.Section, Support.Ticket),
        ),
        component: ToolkitHooks.unlessReadOnly(SupportArticle),
        props: ({ role, data: { subject, attendableId } }) => ({ role, subject, attendableId }),
      }),
      Surface.create({
        id: 'feedback',
        filter: Surface.makeFilter(AppSurface.deckCompanion('help')),
        component: ToolkitHooks.unlessReadOnly(FeedbackPanel),
      }),
      Surface.create({
        id: 'discord',
        filter: Surface.makeFilter(AppSurface.deckCompanion('discord')),
        component: ToolkitHooks.unlessReadOnly(DiscordPanel),
      }),
      Surface.create({
        id: 'helpMenu',
        filter: Surface.makeFilter(AppSurface.StatusIndicator),
        position: Position.last,
        component: ToolkitHooks.unlessReadOnly(HelpMenu),
      }),
      // Generic plank companion: shows the description from the plugin that
      // owns the open article's typename. Matches any article via
      // `companion(Article)` with no schema filter; the resolver inside the
      // panel maps `companionTo` → owning plugin → `meta.description`.
      Surface.create({
        id: 'helpCompanion',
        filter: AppSurface.allOf(
          AppSurface.literal(AppSurface.Article, 'help'),
          AppSurface.companion(AppSurface.Article),
        ),
        component: SupportCompanion,
        props: ({ data: { companionTo, attendableId } }) => ({ companionTo, attendableId }),
      }),
      Surface.create({
        id: 'homeHelpCompanion',
        filter: AppSurface.allOf(
          AppSurface.literal(AppSurface.Article, 'help'),
          AppSurface.companion(AppSurface.Article, SpaceSchema.SPACE_HOME_NODE_TYPE),
        ),
        component: SupportHomeCompanion,
      }),
      Surface.create({
        id: 'hints',
        filter: Surface.makeFilter(DeckSurface.Hints),
        component: ToolkitHooks.unlessReadOnly(ShortcutsHints),
      }),
      Surface.create({
        id: 'keyshortcuts',
        filter: Surface.makeFilter(DeckSurface.Keyshortcuts),
        component: ToolkitHooks.unlessReadOnly(ShortcutsList),
      }),
      Surface.create({
        id: SHORTCUTS_DIALOG,
        filter: AppSurface.component(AppSurface.Dialog, SHORTCUTS_DIALOG),
        component: ToolkitHooks.unlessReadOnly(ShortcutsDialogContent),
      }),
      Surface.create({
        id: REPORT_ISSUE_DIALOG,
        filter: AppSurface.component(AppSurface.Dialog, REPORT_ISSUE_DIALOG),
        component: ToolkitHooks.unlessReadOnly(ReportIssueDialog),
      }),
      Surface.create({
        id: 'settings',
        filter: AppSurface.settings(AppSurface.Article, SupportNamespace.key),
        component: ToolkitHooks.unlessReadOnly(SupportSettings),
        props: ({ data: { subject } }) => ({ subject }),
      }),
    ]),
  ),
);
