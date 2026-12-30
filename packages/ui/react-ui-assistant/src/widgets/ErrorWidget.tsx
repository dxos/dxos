//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import React, { useMemo } from 'react';

import * as Banner from '@dxos/react-ui/Banner';
import * as Button from '@dxos/react-ui/Button';
import * as Layout from '@dxos/react-ui/Layout';
import { type WidgetProps, getXmlTextChild } from '@dxos/ui-editor';
import { safeParseJson } from '@dxos/util';

import { ErrorRow } from '../types.ts';

const decodeError = Schema.decodeUnknownOption(ErrorRow);

/** Props of {@link ErrorWidget}. */
export type ErrorWidgetProps = WidgetProps & {
  /** Shows the actions without letting the reader take one. */
  readOnly?: boolean;
};

/** The error row ({@link errorTag}): what failed, and buttons the thread's delegated `data-action` listener turns into events. */
export const ErrorWidget = ({ children, readOnly }: ErrorWidgetProps) => {
  const error = useMemo(() => decodeError(safeParseJson(getXmlTextChild(children ?? []) ?? '')), [children]);
  if (error._tag === 'None') {
    return null;
  }

  const { title, message, actions } = error.value;
  return (
    <Banner.Root valence='error' inset={false} data-testid='assistant.error'>
      <Banner.Title>{title}</Banner.Title>
      <Banner.Body asChild>
        <div>
          <p className='break-words'>{message}</p>
          {actions.length > 0 && (
            <Layout.Flex wrap gap='sm' classNames='pt-2'>
              {actions.map(({ action, label }) => (
                <Button.Root
                  key={action}
                  disabled={readOnly}
                  variant='valence'
                  data-action={action}
                  data-value={action}
                  data-testid={`assistant.error.${action}`}
                >
                  {label}
                </Button.Root>
              ))}
            </Layout.Flex>
          )}
        </div>
      </Banner.Body>
    </Banner.Root>
  );
};
