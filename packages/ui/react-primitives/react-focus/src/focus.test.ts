//
// Copyright 2026 DXOS.org
//
// @vitest-environment happy-dom

import { afterEach, describe, test } from 'vitest';

import { findFocusableAt, findFocusableIn } from './focus.ts';

const render = (html: string): HTMLElement => {
  document.body.innerHTML = html;
  return document.body;
};

const byId = (id: string): HTMLElement => {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`No element: ${id}`);
  }
  return element;
};

describe('focus targets', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  test('a disabled control is no target, even with a tabindex', ({ expect }) => {
    const root = render(
      '<div id="outer" tabindex="0"><button id="off" tabindex="0" disabled><i id="icon"></i></button></div>',
    );
    expect(findFocusableAt(byId('icon'), root)).toBe(byId('outer'));
    render('<div id="outer"><button tabindex="0" disabled></button><div id="next" tabindex="0"></div></div>');
    expect(findFocusableIn(byId('outer'))).toBe(byId('next'));
  });

  test('findFocusableIn takes the element itself when it is the control, else the first one inside', ({ expect }) => {
    render(
      '<input id="self" /><div id="wrapper" tabindex="0"><p></p><input id="inner" /></div><div id="stop" tabindex="0"></div><div id="plain" tabindex="-1"></div>',
    );
    expect(findFocusableIn(byId('self'))).toBe(byId('self'));
    expect(findFocusableIn(byId('wrapper'))).toBe(byId('inner'));
    expect(findFocusableIn(byId('stop'))).toBe(byId('stop'));
    expect(findFocusableIn(byId('plain'))).toBeNull();
  });
});
