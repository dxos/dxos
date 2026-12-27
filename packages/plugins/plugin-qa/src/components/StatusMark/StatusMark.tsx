//
// Copyright 2026 DXOS.org
//

import React from 'react';

import { type TestStatus } from '@dxos/qa';
import * as Icon from '@dxos/react-ui/Icon';
import { useTranslation } from '@dxos/react-ui/Theme';

import { QaNamespace } from '../../namespace.ts';

/** A shape per status as well as a color, so a grid of them reads without color. */
const PRESENTATION: Record<TestStatus, { icon: string; classNames: string }> = {
  passed: { icon: 'ph--check--regular', classNames: 'text-green-text' },
  failed: { icon: 'ph--x--bold', classNames: 'text-red-text' },
  flaky: { icon: 'ph--wave-sine--bold', classNames: 'text-orange-text' },
  skipped: { icon: 'ph--minus--regular', classNames: 'text-fg-subtle' },
};

export type StatusMarkProps = { status: TestStatus; size?: Icon.IconProps['size'] };

export const StatusMark = ({ status, size = 'sm' }: StatusMarkProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const { icon, classNames } = PRESENTATION[status];
  return (
    <span role='img' aria-label={t(`status.${status}.label`)} data-status={status} className={classNames}>
      <Icon.Icon icon={icon} size={size} />
    </span>
  );
};

StatusMark.displayName = 'StatusMark';
