//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Button from '@dxos/react-ui/Button';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Util from '@dxos/react-ui/Util';
import { messageValence, mx } from '@dxos/ui-theme';

import { ScriptNamespace } from '../../namespace.ts';

export type RunOutputProps = Util.ThemedClassName<{
  output: string;
  failed?: boolean;
  onClear?: () => void;
}>;

/** What the last "Run once" printed, under the editor. */
export const RunOutput = ({ classNames, output, failed, onClear }: RunOutputProps) => {
  const { t } = Hooks.useTranslation(ScriptNamespace.key);
  return (
    <div
      role='region'
      aria-label={t('run-output.label')}
      data-testid='script.run-output'
      className={mx('flex flex-col border-t border-separator', classNames)}
    >
      <div className='flex items-center gap-2 px-2 py-1 text-sm text-description'>
        <span className='grow'>{failed ? t('run-failed.label') : t('run-output.label')}</span>
        {onClear && (
          <Button.Root variant='ghost' icon='ph--x--regular' iconOnly label={t('run-clear.label')} onClick={onClear} />
        )}
      </div>
      <pre
        className={mx(
          'max-h-64 overflow-auto px-3 pb-2 text-sm font-mono whitespace-pre-wrap',
          failed && messageValence('error'),
        )}
      >
        {output || t('run-no-output.label')}
      </pre>
    </div>
  );
};
