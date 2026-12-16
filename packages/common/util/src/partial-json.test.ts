//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { parsePartialJson } from './partial-json.ts';

describe('parsePartialJson', () => {
  test('parses a complete document as JSON.parse does', () => {
    const documents = [
      '{"code": "const a = 1;\\nprint(a);", "n": -1.5e3, "ok": true, "none": null, "list": [1, "two", {"x": false}]}',
      '[]',
      '"text"',
      '0',
      '  {"a": {}}  ',
      '"\\u00e9\\"\\\\\\/\\b\\f\\n\\r\\t"',
    ];
    for (const document of documents) {
      expect(parsePartialJson(document)).toEqual(JSON.parse(document));
    }
  });

  test('empty input is nothing', () => {
    expect(parsePartialJson('')).toBeUndefined();
    expect(parsePartialJson('   ')).toBeUndefined();
  });

  test('an unterminated string is its text so far, escapes decoded', () => {
    expect(parsePartialJson('{"code": "const sav = yield* Database.resolve(\'echo://')).toEqual({
      code: "const sav = yield* Database.resolve('echo://",
    });
    expect(parsePartialJson('{"code": "a\\nb \\"quoted\\" c')).toEqual({ code: 'a\nb "quoted" c' });
    expect(parsePartialJson('"caf\\u00e9')).toEqual('café');
  });

  test('a half-written escape is dropped', () => {
    expect(parsePartialJson('{"code": "line\\')).toEqual({ code: 'line' });
    expect(parsePartialJson('{"code": "x\\u12')).toEqual({ code: 'x' });
    expect(parsePartialJson('{"code": "x\\u')).toEqual({ code: 'x' });
  });

  test('a key cut off, or with no value yet, is left out', () => {
    expect(parsePartialJson('{')).toEqual({});
    expect(parsePartialJson('{"co')).toEqual({});
    expect(parsePartialJson('{"code"')).toEqual({});
    expect(parsePartialJson('{"code":')).toEqual({});
    expect(parsePartialJson('{"code": ')).toEqual({});
    expect(parsePartialJson('{"a": 1, "b')).toEqual({ a: 1 });
    expect(parsePartialJson('{"a": 1,')).toEqual({ a: 1 });
  });

  test('a scalar cut off where it cannot be read is left out', () => {
    expect(parsePartialJson('{"a": tr')).toEqual({});
    expect(parsePartialJson('{"a": -')).toEqual({});
    expect(parsePartialJson('{"a": 1.')).toEqual({});
    expect(parsePartialJson('{"a": 2e')).toEqual({});
    expect(parsePartialJson('[1, nul')).toEqual([1]);
    expect(parsePartialJson('{"a": 12')).toEqual({ a: 12 });
  });

  test('unclosed containers hold what was read', () => {
    expect(parsePartialJson('[1, [2, {"x": "y')).toEqual([1, [2, { x: 'y' }]]);
    expect(parsePartialJson('{"a": {"b": [')).toEqual({ a: { b: [] } });
  });

  test('input that is not the start of JSON is nothing', () => {
    expect(parsePartialJson('code: 1')).toBeUndefined();
    expect(parsePartialJson('{"a" 1}')).toBeUndefined();
    expect(parsePartialJson('{"a": 1} trailing')).toBeUndefined();
    expect(parsePartialJson('{"a": "\\q"}')).toBeUndefined();
    expect(parsePartialJson('{"a": trux}')).toBeUndefined();
    expect(parsePartialJson('[1 2]')).toBeUndefined();
  });
});
