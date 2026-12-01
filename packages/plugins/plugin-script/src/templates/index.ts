//
// Copyright 2024 DXOS.org
//

import anthropic from './anthropic.ts?raw';
import chessBot from './chess-bot.ts?raw';
import commentary from './commentary.ts?raw';
import dataGenerator from './data-generator.ts?raw';
import discord from './discord.ts?raw';
import email from './email.ts?raw';
import forexEffect from './forex-effect.ts?raw';
import forex from './forex.ts?raw';
import gmail from './gmail.ts?raw';
import ping from './ping.ts?raw';

const removeHeader = (str: string) => str.split('\n').slice(4).join('\n');

export { dataGenerator };

/** The id of one of {@link templates}, which `CreateScript` accepts as its initial template. */
export type TemplateId = (typeof templates)[number]['id'];

export type Template = {
  id: TemplateId;
  name: string;
  source: string;
  presetId?: string;
};

export const templates = [
  {
    id: 'com.example.operation.script.ping',
    name: 'Ping',
    source: removeHeader(ping),
  },
  {
    id: 'com.example.operation.script.forex',
    name: 'Forex',
    source: removeHeader(forex),
  },
  {
    id: 'com.example.operation.script.forex-effect',
    name: 'Forex (Effect)',
    source: removeHeader(forexEffect),
  },
  {
    id: 'org.dxos.script.chess-bot',
    name: 'Chess Bot',
    source: removeHeader(chessBot),
    presetId: 'org.dxos.function.chess-bot',
  },
  {
    id: 'org.dxos.script.email',
    name: 'Email',
    source: removeHeader(email),
    presetId: 'org.dxos.function.email',
  },
  {
    id: 'org.dxos.script.discord',
    name: 'Discord',
    source: removeHeader(discord),
    presetId: 'org.dxos.function.discord',
  },
  {
    id: 'org.dxos.script.gmail',
    name: 'Gmail',
    source: removeHeader(gmail),
    presetId: 'org.dxos.function.gmail',
  },
  {
    id: 'org.dxos.script.data-generator',
    name: 'Data Generator',
    source: removeHeader(dataGenerator),
    presetId: 'org.dxos.function.data-generator',
  },
  {
    id: 'com.example.operation.script.anthropic',
    name: 'Anthropic',
    source: removeHeader(anthropic),
  },
  {
    id: 'org.dxos.script.commentary',
    name: 'Commentary',
    source: removeHeader(commentary),
    presetId: 'com.example.operation.script.commentary',
  },
] as const;

/**
 * Templates written for the removed `dxos:functions` API (or its bare-handler signature); they cannot run on the
 * current script runtime until ported to `@dxos/compute/Operation`.
 */
export const LEGACY_TEMPLATE_IDS: ReadonlySet<string> = new Set([
  'org.dxos.script.email',
  'org.dxos.script.discord',
  'org.dxos.script.gmail',
  'org.dxos.script.data-generator',
]);
