//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as MissingPlugin from '@dxos/app-toolkit/MissingPlugin';
import * as Hooks from '@dxos/react-ui/Hooks';

import { PreviewNamespace } from '../namespace.ts';

export type UnsupportedTypeArticleProps = {
  /** The surface's own role. */
  role?: string;
  /** Typename of the object no enabled plugin can render. */
  typename: string;
};

/** Stand-in for an object no enabled plugin can render; which objects reach it is `react-surface.ts`'s call. */
export const UnsupportedTypeArticle = ({ role, typename }: UnsupportedTypeArticleProps) => {
  const { t } = Hooks.useTranslation(PreviewNamespace.key);
  return (
    <MissingPlugin.Article
      role={role}
      plugin={MissingPlugin.getPluginKey(typename)}
      title={t('unsupported-type.title')}
    >
      {t('unsupported-type.message', { typename })}
    </MissingPlugin.Article>
  );
};
