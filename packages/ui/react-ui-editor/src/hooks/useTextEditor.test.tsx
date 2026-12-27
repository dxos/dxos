//
// Copyright 2026 DXOS.org
//

import React, { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeAll, describe, onTestFinished, test } from 'vitest';

import { type EditorLocation, type EditorView, editorLocation } from '@dxos/ui-editor';

import { type UseTextEditorProps, useTextEditor } from './useTextEditor.ts';

const AutoFocusEditor = () => {
  const { parentRef } = useTextEditor({ autoFocus: true });
  return <div ref={parentRef} />;
};

const RestoringEditor = ({ onView, ...props }: UseTextEditorProps & { onView: (view: EditorView) => void }) => {
  const { parentRef, view } = useTextEditor(props);
  useEffect(() => {
    if (view) {
      onView(view);
    }
  }, [view]);
  return <div ref={parentRef} />;
};

const mount = async (element: React.ReactElement): Promise<HTMLElement> => {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(element));
  onTestFinished(() => {
    act(() => root.unmount());
    container.remove();
  });
  return container;
};

const mountAutoFocusEditor = () => mount(<AutoFocusEditor />);

/** An `editorLocation` extension whose `next` resolves with the next location it reports. */
const locationReporter = () => {
  const waiters: ((location: EditorLocation) => void)[] = [];
  const extension = editorLocation((_id, location) => waiters.splice(0).forEach((resolve) => resolve(location)));
  const next = () => new Promise<EditorLocation>((resolve) => waiters.push(resolve));
  return { extension, next };
};

describe('useTextEditor', () => {
  beforeAll(() => {
    Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  });

  test('autoFocus focuses the editor', async ({ expect }) => {
    const container = await mountAutoFocusEditor();
    expect(container.contains(document.activeElement)).toBe(true);
  });

  test('autoFocus leaves focus in an open menu', async ({ expect }) => {
    const menu = document.createElement('div');
    menu.setAttribute('role', 'menu');
    menu.tabIndex = -1;
    document.body.append(menu);
    onTestFinished(() => menu.remove());
    menu.focus();

    await mountAutoFocusEditor();
    expect(document.activeElement).toBe(menu);
  });

  // A selectable board or list is a listbox too, and an editor opened inside the focused item must still get the keys.
  test('autoFocus takes focus from an item of the list that holds the editor', async ({ expect }) => {
    const Item = ({ editing }: { editing: boolean }) => (
      <div role='listbox'>
        <div role='option' tabIndex={-1}>
          {editing && <AutoFocusEditor />}
        </div>
      </div>
    );
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    onTestFinished(() => {
      act(() => root.unmount());
      container.remove();
    });
    await act(async () => root.render(<Item editing={false} />));
    const option = container.querySelector<HTMLElement>('[role="option"]');
    option?.focus();
    expect(document.activeElement).toBe(option);

    await act(async () => root.render(<Item editing />));
    expect(document.activeElement).not.toBe(option);
    expect(option?.contains(document.activeElement)).toBe(true);
  });

  // A bound editor mounts empty and the binding fills it afterwards; the recorded caret must land
  // once the content arrives rather than being dropped against the empty document.
  test('restores the selection once the content arrives', async ({ expect }) => {
    let view: EditorView | undefined;
    await mount(<RestoringEditor id='doc' selection={{ anchor: 5 }} onView={(next) => (view = next)} />);
    expect(view?.state.doc.length).toBe(0);

    await act(async () => {
      view?.dispatch({ changes: { from: 0, insert: 'hello world' } });
      await Promise.resolve();
    });
    expect(view?.state.selection.main.anchor).toBe(5);
  });

  test('restores the selection immediately when the content is present', async ({ expect }) => {
    let view: EditorView | undefined;
    await mount(
      <RestoringEditor
        id='doc'
        initialValue='hello world'
        selection={{ anchor: 7 }}
        onView={(next) => (view = next)}
      />,
    );
    expect(view?.state.selection.main.anchor).toBe(7);
  });

  // A document that shrank while closed: the scroll no longer fits, the selection still does.
  test('restores the part of the state that still fits', async ({ expect }) => {
    let view: EditorView | undefined;
    await mount(
      <RestoringEditor
        id='doc'
        initialValue='hello world'
        scrollTo={500}
        selection={{ anchor: 3 }}
        onView={(next) => (view = next)}
      />,
    );
    expect(view?.state.selection.main.anchor).toBe(3);
  });

  test('restores the part of the state that fits the content once it arrives', async ({ expect }) => {
    let view: EditorView | undefined;
    await mount(<RestoringEditor id='doc' scrollTo={500} selection={{ anchor: 5 }} onView={(next) => (view = next)} />);

    await act(async () => {
      view?.dispatch({ changes: { from: 0, insert: 'hello world' } });
      await Promise.resolve();
    });
    expect(view?.state.selection.main.anchor).toBe(5);
  });

  test('restores a selection once content arriving over several updates reaches it', async ({ expect }) => {
    let view: EditorView | undefined;
    await mount(<RestoringEditor id='doc' selection={{ anchor: 8 }} onView={(next) => (view = next)} />);

    for (const insert of ['hello', ' world']) {
      await act(async () => {
        view?.dispatch({ changes: { from: view.state.doc.length, insert } });
        await Promise.resolve();
      });
    }
    expect(view?.state.selection.main.anchor).toBe(8);
  });

  // Peers' Jump reads the reported selection; the caret the editor places at mount is not the reader's.
  test("the selection placed at mount is not reported as the reader's", async ({ expect }) => {
    const { extension, next } = locationReporter();
    let mounted: EditorView | undefined;
    await mount(
      <RestoringEditor
        id='doc'
        initialValue={'line one\nline two\n'}
        selectionEnd
        extensions={[extension]}
        onView={(view) => (mounted = view)}
      />,
    );
    expect(mounted?.state.selection.main.head).toBe('line one'.length);
    if (mounted) {
      // happy-dom has no layout, so pin the top of the viewport to the second line.
      mounted.posAtCoords = () => 10;
      mounted.scrollDOM.dispatchEvent(new Event('scroll'));
    }
    expect(await next()).toEqual({ selection: undefined, viewport: expect.any(String) });
  });

  // A reopened document restores the reader's last caret; that is not where they are now.
  test("a selection restored at mount is not reported as the reader's", async ({ expect }) => {
    const { extension, next } = locationReporter();
    let mounted: EditorView | undefined;
    await mount(
      <RestoringEditor
        id='doc'
        initialValue={'line one\nline two\n'}
        selection={{ anchor: 3 }}
        selectionEnd
        extensions={[extension]}
        onView={(view) => (mounted = view)}
      />,
    );
    expect(mounted?.state.selection.main.head).toBe(3);
    if (mounted) {
      mounted.posAtCoords = () => 10;
      mounted.scrollDOM.dispatchEvent(new Event('scroll'));
    }
    expect(await next()).toEqual({ selection: undefined, viewport: expect.any(String) });
  });
});
