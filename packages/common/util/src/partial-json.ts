//
// Copyright 2026 DXOS.org
//

/** Marks a value cut off before any of it could be read: a bare `-`, a literal half typed. */
const MISSING = Symbol('missing');

class InvalidJson extends Error {}

/**
 * Parses a prefix of a JSON document, as a model streams one: an unterminated string is its text so far (escapes
 * decoded, a half-written escape dropped), an unclosed object or array holds the entries read so far, and a key or
 * scalar not yet complete is left out. A complete document parses as `JSON.parse` would.
 *
 * Returns `undefined` for empty input, and for input that is not the start of any JSON document.
 */
export const parsePartialJson = (text: string): unknown => {
  const parser = new Parser(text);
  try {
    const value = parser.value();
    parser.whitespace();
    return value === MISSING || !parser.done() ? undefined : value;
  } catch (error) {
    if (error instanceof InvalidJson) {
      return undefined;
    }
    throw error;
  }
};

class Parser {
  readonly #text: string;
  #index = 0;

  constructor(text: string) {
    this.#text = text;
  }

  done(): boolean {
    return this.#index >= this.#text.length;
  }

  whitespace(): void {
    while (!this.done() && ' \t\n\r'.includes(this.#text[this.#index])) {
      this.#index++;
    }
  }

  value(): unknown {
    this.whitespace();
    if (this.done()) {
      return MISSING;
    }
    const char = this.#text[this.#index];
    switch (char) {
      case '{':
        return this.object();
      case '[':
        return this.array();
      case '"':
        return this.string().value;
      case 't':
        return this.literal('true', true);
      case 'f':
        return this.literal('false', false);
      case 'n':
        return this.literal('null', null);
      default:
        if (char === '-' || (char >= '0' && char <= '9')) {
          return this.number();
        }
        throw new InvalidJson();
    }
  }

  object(): Record<string, unknown> {
    this.#index++;
    const result: Record<string, unknown> = {};
    while (true) {
      this.whitespace();
      if (this.done()) {
        return result;
      }
      if (this.#text[this.#index] === '}') {
        this.#index++;
        return result;
      }
      if (this.#text[this.#index] !== '"') {
        throw new InvalidJson();
      }
      const key = this.string();
      this.whitespace();
      if (!key.complete || this.done()) {
        return result;
      }
      this.expect(':');
      const value = this.value();
      if (value === MISSING) {
        return result;
      }
      result[key.value] = value;
      if (this.separator('}')) {
        return result;
      }
    }
  }

  array(): unknown[] {
    this.#index++;
    const result: unknown[] = [];
    while (true) {
      this.whitespace();
      if (this.done()) {
        return result;
      }
      if (this.#text[this.#index] === ']') {
        this.#index++;
        return result;
      }
      const value = this.value();
      if (value === MISSING) {
        return result;
      }
      result.push(value);
      if (this.separator(']')) {
        return result;
      }
    }
  }

  /** After an entry: true once the container is closed or the input ends, false after a comma. */
  separator(close: string): boolean {
    this.whitespace();
    if (this.done()) {
      return true;
    }
    const char = this.#text[this.#index++];
    if (char === close) {
      return true;
    }
    if (char !== ',') {
      throw new InvalidJson();
    }
    return false;
  }

  expect(char: string): void {
    if (this.#text[this.#index] !== char) {
      throw new InvalidJson();
    }
    this.#index++;
  }

  string(): { value: string; complete: boolean } {
    this.#index++;
    let value = '';
    while (!this.done()) {
      const char = this.#text[this.#index++];
      if (char === '"') {
        return { value, complete: true };
      }
      if (char !== '\\') {
        value += char;
        continue;
      }
      if (this.done()) {
        break;
      }
      const escape = this.#text[this.#index++];
      if (escape === 'u') {
        const hex = this.#text.slice(this.#index, this.#index + 4);
        if (!/^[0-9a-fA-F]*$/.test(hex)) {
          throw new InvalidJson();
        }
        if (hex.length < 4) {
          this.#index = this.#text.length;
          break;
        }
        value += String.fromCharCode(parseInt(hex, 16));
        this.#index += 4;
        continue;
      }
      const decoded = ESCAPES[escape];
      if (decoded === undefined) {
        throw new InvalidJson();
      }
      value += decoded;
    }
    return { value, complete: false };
  }

  number(): number | typeof MISSING {
    const match = /^-?(?:0|[1-9]\d*)?(?:\.\d*)?(?:[eE][+-]?\d*)?/.exec(this.#text.slice(this.#index));
    const literal = match?.[0] ?? '';
    this.#index += literal.length;
    const value = Number(literal);
    if (!Number.isNaN(value) && /\d$/.test(literal)) {
      return value;
    }
    // A number cut off where it cannot be read yet (`-`, `1.`, `1e`).
    if (this.done()) {
      return MISSING;
    }
    throw new InvalidJson();
  }

  literal<T>(word: string, value: T): T | typeof MISSING {
    const rest = this.#text.slice(this.#index, this.#index + word.length);
    if (rest === word) {
      this.#index += word.length;
      return value;
    }
    if (word.startsWith(rest) && this.#index + rest.length === this.#text.length) {
      this.#index = this.#text.length;
      return MISSING;
    }
    throw new InvalidJson();
  }
}

const ESCAPES: Record<string, string> = {
  '"': '"',
  '\\': '\\',
  '/': '/',
  'b': '\b',
  'f': '\f',
  'n': '\n',
  'r': '\r',
  't': '\t',
};
