//
// Copyright 2026 DXOS.org
//

import React, { useCallback, useMemo, useState } from 'react';

import * as Trajectory from '@dxos/compute/Trajectory';
import { Obj } from '@dxos/echo';
import { JsonHighlighter } from '@dxos/react-ui-syntax-highlighter';
import * as Button from '@dxos/react-ui/Button';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Panel from '@dxos/react-ui/Panel';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import { AssistantNamespace } from '../../namespace.ts';

/** Events shown at first and added each time: a long session's whole log is too much text to highlight at once. */
const PAGE = 100;

/** Props of {@link SessionEvents}. */
export type SessionEventsProps = {
  /** The events of the session or thread, in local order. */
  events: readonly Trajectory.Event[];
};

/** The latest events as JSON in the order they were written, each with the thread it is in; earlier ones on demand. */
export const SessionEvents = ({ events }: SessionEventsProps) => {
  const { t } = UiHooks.useTranslation(AssistantNamespace.key);
  const [limit, setLimit] = useState(PAGE);
  const shown = useMemo(
    () => events.slice(-limit).map((event) => ({ thread: Trajectory.threadOf(event) ?? null, ...Obj.toJSON(event) })),
    [events, limit],
  );
  const handleMore = useCallback(() => setLimit((current) => current + PAGE), []);
  return (
    <Panel.Root>
      <Panel.Header>
        <Toolbar.Root>
          <Toolbar.Text>
            {t('inspector.events.shown.label', { shown: shown.length, total: events.length })}
          </Toolbar.Text>
          {shown.length < events.length && (
            <Button.Root variant='ghost' onClick={handleMore}>
              {t('inspector.events.more.button')}
            </Button.Root>
          )}
        </Toolbar.Root>
      </Panel.Header>
      <Panel.Body asChild>
        <JsonHighlighter data={shown} testId='assistant.inspector.events' classNames='text-xs' />
      </Panel.Body>
    </Panel.Root>
  );
};

SessionEvents.displayName = 'SessionEvents';
