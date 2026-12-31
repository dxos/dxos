//
// Copyright 2026 DXOS.org
//

/** The braces of an inline shape with all that is between them, nested shapes included. */
const SHAPE = /\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\}/g;

/** A type with each inline shape as the one word `object`, which is what a row has the room for. */
export const shortenType = (type: string): string => type.replace(SHAPE, 'object');

/** A type with each property of its inline shapes on a line of its own, as source is written. */
export const formatType = (type: string): string => {
  let depth = 0;
  const indent = () => '  '.repeat(depth);
  return (
    [...type.matchAll(/[{};]|[^{};]+/g)]
      .reduce((text, [part]) => {
        switch (part) {
          case '{':
            depth++;
            // A shape that is the type of a property follows its colon after a space.
            return `${text}${/\S$/.test(text) && !/[<([|&]$/.test(text) ? ' ' : ''}{\n${indent()}`;
          case '}':
            depth = Math.max(0, depth - 1);
            return `${text}\n${indent()}}`;
          case ';':
            return `${text};\n${indent()}`;
          default:
            return `${text}${part.trim()}`;
        }
      }, '')
      // The last property of a shape may end with a semicolon, which leaves a line with nothing on it.
      .replace(/;\n\s*\n/g, ';\n')
  );
};
