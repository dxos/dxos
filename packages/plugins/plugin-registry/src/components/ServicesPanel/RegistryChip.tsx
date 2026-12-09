//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Hooks from '@dxos/react-ui/Hooks';
import * as Icon from '@dxos/react-ui/Icon';
import { ACCENT_HUES, mx } from '@dxos/ui-theme';

import { RegistryNamespace } from '../../namespace.ts';
import { type RegistryRow, formatCount } from '../../services.ts';

export type RegistryChipProps = {
  registry: RegistryRow;
  /** Whether the results are narrowed to this registry. */
  active?: boolean;
  onClick?: (id: string) => void;
};

/** One source of services in a line: its icon, name and size, or a warning when its size could not be read. */
export const RegistryChip = ({ registry, active, onClick }: RegistryChipProps) => {
  const { t } = Hooks.useTranslation(RegistryNamespace.key);
  // A plugin's hue is a free string; only a palette hue reaches the icon.
  const hue = ACCENT_HUES.find((candidate) => candidate === registry.hue);
  const title = [
    registry.site,
    registry.plugin && t('services.registry.chip.plugin', { plugin: registry.plugin }),
    registry.error,
  ]
    .filter(Boolean)
    .join('\n');
  return (
    <button
      type='button'
      title={title}
      aria-pressed={active}
      data-testid={`services.registry.${registry.id}`}
      onClick={() => onClick?.(registry.id)}
      className={mx(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-sm',
        'border-separator hover:bg-hover-surface',
        active && 'bg-current-surface border-accent-text',
      )}
    >
      <Icon.Icon icon={registry.icon} size='sm' hue={hue} />
      <span>{registry.name}</span>
      {registry.error ? (
        <Icon.Icon icon='ph--warning-circle--regular' size='sm' valence='error' />
      ) : (
        registry.count !== undefined && (
          <span className='font-mono text-fg-subtle' data-testid='services.registry.count'>
            {formatCount(registry.count, registry.exact)}
          </span>
        )
      )}
    </button>
  );
};

RegistryChip.displayName = 'RegistryChip';
