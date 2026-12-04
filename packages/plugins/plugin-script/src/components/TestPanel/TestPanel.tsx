//
// Copyright 2024 DXOS.org
//

import React, { forwardRef, useRef, useState } from 'react';

import { log } from '@dxos/log';
import { JsonHighlighter } from '@dxos/react-ui-syntax-highlighter';
import * as Avatar from '@dxos/react-ui/Avatar';
import * as Button from '@dxos/react-ui/Button';
import * as Field from '@dxos/react-ui/Field';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Icon from '@dxos/react-ui/Icon';
import * as Input from '@dxos/react-ui/Input';
import * as Layout from '@dxos/react-ui/Layout';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import * as Util from '@dxos/react-ui/Util';
import { mx } from '@dxos/ui-theme';

import { ScriptNamespace } from '../../namespace.ts';

type State = 'pending';

/**
 * Request or response.
 */
type Message = {
  type: 'request' | 'response';
  text?: string;
  data?: any;
  error?: Error;
};

export type TestPanelProps = Util.ThemedClassName<{
  onInvoke?: (input: unknown) => Promise<unknown>;
}>;

// TODO(burdon): Need persistent history (currently lost when switching tabs).
export const TestPanel = Util.composable<HTMLDivElement, TestPanelProps>(
  ({ classNames, onInvoke, ...props }, forwardedRef) => {
    const { t } = Hooks.useTranslation(ScriptNamespace.key);

    const inputRef = useRef<HTMLInputElement>(null);
    const [input, setInput] = useState('');
    const [state, setState] = useState<State | null>(null);

    // TODO(burdon): Persistent history (thread).
    const [history, setHistory] = useState<Message[]>([]);

    const scrollerRef = useRef<HTMLDivElement>(null);
    const handleScroll = () => {
      if (scrollerRef.current) {
        scrollerRef.current.scrollTop = scrollerRef.current.scrollHeight;
      }
    };

    const handleClear = () => {
      setInput('');
      setHistory([]);
      inputRef.current?.focus();
    };

    const handleResponse = ({
      text,
      data,
      error,
    }: {
      text?: string;
      data?: any;
      error?: Error;
    } = {}) => {
      setHistory((history) => [...history, { type: 'response', text, data, error } satisfies Message]);
      setState(null);
      handleScroll();
    };

    const handleRequest = async (input: string) => {
      if (!onInvoke) {
        handleResponse({ error: new Error('Function not deployed') });
        return;
      }

      let data: unknown = input;
      let displayText = input;
      if (input.charAt(0) === '{') {
        try {
          const validJsonString = input.replace(/'/g, '"').replace(/([{,]\s*)([a-zA-Z0-9_]+)(\s*:)/g, '$1"$2"$3');
          data = JSON.parse(validJsonString);
          displayText = JSON.stringify(data, null, 2);
        } catch (err) {
          handleResponse({ error: new Error('Invalid JSON input') });
          return;
        }
      }

      try {
        setState('pending');
        setInput('');
        setHistory((history) => [...history, { type: 'request', text: displayText }]);
        setTimeout(handleScroll);

        const result = await onInvoke(data);

        if (typeof result === 'string') {
          handleResponse({ text: result });
        } else {
          handleResponse({ data: result });
        }
      } catch (err: any) {
        const error = err instanceof Error ? err : new Error(String(err));
        handleResponse({ error });
        log.catch(err);
      }
    };

    return (
      <Layout.Flex
        column
        {...Util.composableProps(props, { classNames: ['h-full overflow-hidden', classNames] })}
        ref={forwardedRef}
      >
        {/* TODO(burdon): Replace with Thread. */}
        <MessageThread ref={scrollerRef} state={state} history={history} />
        {/* TODO(burdon): Replace with Form based on the function's input schema. */}
        <Toolbar.Root>
          <Field.Root>
            <Input.Root
              ref={inputRef}
              autoFocus
              placeholder={t('function-request.placeholder')}
              value={input}
              onChange={(ev) => setInput(ev.target.value)}
              onKeyDown={(ev) => ev.key === 'Enter' && handleRequest(input)}
            />
          </Field.Root>
          <Button.Root icon='ph--play--regular' label='Execute' iconOnly onClick={() => handleRequest(input)} />
          <Button.Root icon='ph--trash--regular' label='Clear' iconOnly onClick={handleClear} />
        </Toolbar.Root>
      </Layout.Flex>
    );
  },
);

// TODO(burdon): Replace with thread?
// TODO(burdon): Button to edit/re-run question.
type MessageThreadProps = {
  state: State | null;
  history: Message[];
};

const MESSAGE_COLS = ['var(--dx-rail-item)', 'fill', 'var(--dx-rail-item)'] as const;

const MessageThread = forwardRef<HTMLDivElement, MessageThreadProps>(
  ({ state, history }: MessageThreadProps, forwardedRef) => {
    return (
      <ScrollArea.Root orientation='vertical' classNames='h-full' ref={forwardedRef}>
        <ScrollArea.Viewport classNames='gap-6 p-2'>
          {history.map((message, i) => (
            <Layout.Grid key={i} cols={MESSAGE_COLS}>
              <div className='p-1'>{message.type === 'response' && <RobotAvatar />}</div>
              <div className='overflow-auto'>
                <MessageItem message={message} />
              </div>
            </Layout.Grid>
          ))}

          {state === 'pending' && (
            <Layout.Grid cols={MESSAGE_COLS}>
              <div className='p-1'>
                <Icon.Icon icon='ph--spinner--regular' size='xl' spin />
              </div>
            </Layout.Grid>
          )}
        </ScrollArea.Viewport>
      </ScrollArea.Root>
    );
  },
);

const MessageItem = ({ classNames, message }: Util.ThemedClassName<{ message: Message }>) => {
  const { type, text, data, error } = message;
  const wrapper = 'p-1 px-2 rounded-md bg-hover-surface';
  return (
    <Layout.Flex classNames={[type === 'request' ? 'ml-[1rem] justify-end' : 'mr-[1rem]', classNames]}>
      {error && <div className={mx(wrapper, 'whitespace-pre text-error-text')}>{String(error)}</div>}

      {text !== undefined && (
        <div className={mx(wrapper, type === 'request' && 'bg-primary-bg')}>{text || '\u00D8'}</div>
      )}

      {/* A scroll area takes its width from its parent, so in this content-sized bubble it would collapse to nothing. */}
      {data && (
        <JsonHighlighter data={data} scroll={false} classNames={mx(wrapper, 'text-xs')} testId='test-panel.response' />
      )}
    </Layout.Flex>
  );
};

const RobotAvatar = () => <Avatar.Root size='sm' variant='circle' icon='ph--drone--regular' />;
