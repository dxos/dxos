//
// Copyright 2026 DXOS.org
//
// @vitest-environment happy-dom

import { EditorView } from '@codemirror/view';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, onTestFinished, test } from 'vitest';

import * as PluginManagerProvider from '@dxos/app-framework/PluginManagerProvider';
import { setupPluginManager } from '@dxos/app-framework/testing';
import { fromHost } from '@dxos/client/local';
import * as Skill from '@dxos/compute/Skill';
import * as Template from '@dxos/compute/Template';
import { invariant } from '@dxos/invariant';
import { Client } from '@dxos/react-client';
import { type Space } from '@dxos/react-client/echo';
import { RootAttentionProvider, useAttentionAttributes } from '@dxos/react-ui-attention';
import * as Theme from '@dxos/react-ui/Theme';
import { Text } from '@dxos/schema';

import { translations } from '#translations';

import { SkillArticle } from './SkillArticle.tsx';

const AttendedSkillArticle = ({ subject }: { subject: Skill.Skill }) => {
  const attentionAttrs = useAttentionAttributes(subject.id);
  return (
    <div {...attentionAttrs}>
      <SkillArticle role='article' attendableId={subject.id} subject={subject} />
    </div>
  );
};

describe('SkillArticle', () => {
  let client: Client;
  let space: Space;

  beforeAll(() => {
    Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  });

  beforeEach(async () => {
    client = new Client({ services: fromHost() });
    await client.initialize();
    await client.halo.createIdentity();
    await client.addTypes([Skill.Skill, Text.Text]);
    space = await client.spaces.create();
  });

  afterEach(async () => {
    await client.destroy();
  });

  test('retains editor focus and cursor across key presses', async ({ expect }) => {
    const skill = space.db.add(
      Skill.make({
        key: 'com.example.skill.test',
        name: 'Test Skill',
        instructions: Template.make({ source: 'Hello' }),
      }),
    );
    await space.db.flush({ indexes: true });
    const sourceText = await skill.instructions.source.load();

    const pluginManager = setupPluginManager();
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    onTestFinished(() => {
      act(() => root.unmount());
      container.remove();
    });

    await act(async () => {
      root.render(
        <PluginManagerProvider.Root value={pluginManager}>
          <Theme.Provider tx={Theme.defaultTx} resourceExtensions={translations}>
            <RootAttentionProvider>
              <AttendedSkillArticle subject={skill} />
            </RootAttentionProvider>
          </Theme.Provider>
        </PluginManagerProvider.Root>,
      );
    });

    const editorElement = container.querySelector('.cm-editor');
    invariant(editorElement instanceof HTMLElement, 'expected CodeMirror editor to mount');
    const view = EditorView.findFromDOM(editorElement);
    invariant(view, 'expected EditorView instance');

    await act(async () => {
      view.focus();
      view.dispatch({ selection: { anchor: view.state.doc.length } });
    });
    expect(document.activeElement).toBe(view.contentDOM);

    for (const key of [' ', 'w', 'o', 'r', 'l', 'd']) {
      await act(async () => {
        const head = view.state.selection.main.head;
        view.dispatch({
          changes: { from: head, insert: key },
          selection: { anchor: head + 1 },
          userEvent: 'input.type',
        });
      });

      expect(document.activeElement).toBe(view.contentDOM);
      expect(view.hasFocus).toBe(true);
    }

    expect(view.state.doc.toString()).toBe('Hello world');
    expect(sourceText.content).toBe('Hello world');
  });
});
