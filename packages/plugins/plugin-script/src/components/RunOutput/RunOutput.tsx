//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Button from '@dxos/react-ui/Button';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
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
    <Layout.Flex column asChild classNames={mx('border-t border-separator', classNames)}>
      <section aria-label={t('run-output.label')} data-testid='script.run-output'>
        <Layout.Flex asChild gap='sm' align='center' classNames='px-2 py-1 text-sm text-description'>
          <header>
            <span className='grow'>{failed ? t('run-failed.label') : t('run-output.label')}</span>
            {onClear && (
              <Button.Root
                variant='ghost'
                icon='ph--x--regular'
                iconOnly
                label={t('run-clear.label')}
                onClick={onClear}
              />
            )}
          </header>
        </Layout.Flex>
        <pre
          className={mx(
            'max-h-64 overflow-auto px-3 pb-2 text-sm font-mono whitespace-pre-wrap',
            failed && messageValence('error'),
          )}
        >
          {output || t('run-no-output.label')}
        </pre>
      </section>
    </Layout.Flex>
  );
};
