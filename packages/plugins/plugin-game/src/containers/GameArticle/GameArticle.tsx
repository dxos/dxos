//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import type * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as MissingPlugin from '@dxos/app-toolkit/MissingPlugin';
import { Obj } from '@dxos/echo';
import { useResolveRef } from '@dxos/echo-react';
import * as UiHooks from '@dxos/react-ui/Hooks';

import { Game, GameCapabilities } from '#types';

import { GameNamespace } from '../../namespace.ts';

export type GameArticleProps = AppSurface.ObjectArticleProps<Game.Game>;

export const GameArticle = ({ role, attendableId, subject: game }: GameArticleProps) => {
  const { t } = UiHooks.useTranslation(GameNamespace.key);
  const variants = Hooks.useCapabilities(GameCapabilities.VariantProvider);
  // Resolved live rather than as a snapshot: variants mutate their state, and a snapshot is frozen.
  const variant = useResolveRef(game.variant);

  if (!variant) {
    return null;
  }

  const variantTypename = Obj.getTypename(variant);
  const match = variants.find((v) => v.id === variantTypename);
  if (!match?.article) {
    return (
      <MissingPlugin.Article
        role={role}
        plugin={variantTypename && MissingPlugin.getPluginKey(variantTypename)}
        title={t('unsupported-variant.title')}
      />
    );
  }

  const Component = match.article;
  return <Component game={game} variant={variant} role={role} attendableId={attendableId} />;
};

GameArticle.displayName = 'GameArticle';
