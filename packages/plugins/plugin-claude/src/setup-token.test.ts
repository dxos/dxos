//
// Copyright 2026 DXOS.org
//

import { describe, expect, it } from 'vitest';

import { parseSetupToken } from './setup-token.ts';

const TOKEN = 'sk-ant-oat01-AbC_123-xyz';

describe('parseSetupToken', () => {
  it('finds the token among the terminal output', () => {
    const output = `Welcome\r\n\u001b[32m✓ Long-lived authentication token created successfully!\u001b[39m\r\n\r\n${TOKEN}\r\n\r\nStore this token securely.`;
    expect(parseSetupToken(output)).toBe(TOKEN);
  });

  it('strips colour codes and hyperlinks around the token', () => {
    const output = `\u001b]8;id=1;https://claude.com\u0007link\u001b]8;;\u0007 \u001b[1m${TOKEN}\u001b[22m\n`;
    expect(parseSetupToken(output)).toBe(TOKEN);
  });

  it('waits for the rest of a token cut off at the end of the output', () => {
    expect(parseSetupToken(`token: ${TOKEN.slice(0, 16)}`)).toBeUndefined();
    expect(parseSetupToken(`token: ${TOKEN}`)).toBeUndefined();
    expect(parseSetupToken(`token: ${TOKEN}\r\n`)).toBe(TOKEN);
  });

  it('ends the token where the terminal moves the cursor to the next word', () => {
    expect(parseSetupToken(`${TOKEN}\u001b[60GStore`)).toBe(TOKEN);
  });

  it('ignores the sign-in prompt before the token is printed', () => {
    expect(parseSetupToken('Opening browser to sign in…\r\nPaste code here if prompted >')).toBeUndefined();
  });
});
