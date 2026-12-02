//
// Copyright 2026 DXOS.org
//

import * as Context from 'effect/Context';
import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as KeyValueStore from 'effect/persistence/KeyValueStore';
import * as Registry from 'effect/reactivity/AtomRegistry';
import * as Schema from 'effect/Schema';

import { ProcessManager, Verifier } from '@dxos/compute-runtime';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Service from '@dxos/compute/Service';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as Trace from '@dxos/compute/Trace';
import { Database, DXN, Filter, Obj, Type } from '@dxos/echo';

//
// Contracts: reachable by reference in their own host and over rpc from any other.
//

export const LANGUAGES = ['Spanish', 'French', 'German'] as const;
export type Language = (typeof LANGUAGES)[number];

const TranslateRequest = Schema.Struct({ text: Schema.String, language: Schema.String });
const TranslateResult = Schema.Struct({ text: Schema.String, by: Schema.String });

/** Implemented twice: a local phrasebook, and an AI translator on the remote host. */
export const Translator = Service.make('org.dxos.stories.translator', {
  version: '0.1.0',
  methods: {
    translate: { payload: TranslateRequest, success: TranslateResult },
    languages: { payload: Schema.Void, success: Schema.Array(Schema.String) },
  },
  properties: {},
  events: {},
});

/** What the platform provides on the remote host; a mock model stands in for it here. */
export const Ai = Service.make('org.dxos.platform.ai', {
  version: '0.1.0',
  methods: {
    generate: {
      payload: Schema.Struct({ prompt: Schema.String }),
      success: Schema.Struct({ text: Schema.String, model: Schema.String }),
    },
  },
  properties: {},
  events: {},
});

/** A local service built on the remote `Ai`: the mesh in one binding. */
export const Detector = Service.make('org.dxos.stories.detector', {
  version: '0.1.0',
  methods: {
    detect: { payload: Schema.Struct({ text: Schema.String }), success: Schema.Struct({ language: Schema.String }) },
  },
  properties: {},
  events: {},
});

//
// Plain tags: reachable only by reference, in their own host.
//

export const Translation = Type.makeObject(DXN.make('org.dxos.type.storyTranslation', '0.1.0'))(
  Schema.Struct({
    source: Schema.String,
    text: Schema.String,
    language: Schema.String,
    by: Schema.String,
  }),
);

export type HistoryEntry = { source: string; text: string; language: string; by: string };

/** Keeps every translation in the space's database. */
export class History extends Context.Service<
  History,
  {
    readonly record: (entry: HistoryEntry) => Effect.Effect<void>;
    readonly list: Effect.Effect<readonly HistoryEntry[]>;
  }
>()('org.dxos.stories.history') {}

//
// Mock model
//

const DICTIONARY: Record<Language, Record<string, string>> = {
  Spanish: {
    hello: 'hola',
    good: 'buen',
    morning: 'día',
    thank: 'gracias',
    you: 'tú',
    where: 'dónde',
    is: 'está',
    the: 'la',
    station: 'estación',
    coffee: 'café',
    please: 'por favor',
    world: 'mundo',
    friend: 'amigo',
    library: 'biblioteca',
    open: 'abierta',
  },
  French: {
    hello: 'bonjour',
    good: 'bon',
    morning: 'matin',
    thank: 'merci',
    you: 'vous',
    where: 'où',
    is: 'est',
    the: 'la',
    station: 'gare',
    coffee: 'café',
    please: "s'il vous plaît",
    world: 'monde',
    friend: 'ami',
    library: 'bibliothèque',
    open: 'ouverte',
  },
  German: {
    hello: 'hallo',
    good: 'guten',
    morning: 'Morgen',
    thank: 'danke',
    you: 'dir',
    where: 'wo',
    is: 'ist',
    the: 'der',
    station: 'Bahnhof',
    coffee: 'Kaffee',
    please: 'bitte',
    world: 'Welt',
    friend: 'Freund',
    library: 'Bibliothek',
    open: 'offen',
  },
};

const MARKERS: Record<string, readonly string[]> = {
  Spanish: ['hola', 'gracias', 'dónde', 'está', 'estación', 'buenos', 'el', 'la'],
  French: ['bonjour', 'merci', 'où', 'est', 'gare', 'le', 'je', 'vous'],
  German: ['hallo', 'danke', 'wo', 'ist', 'bahnhof', 'der', 'die', 'und'],
};

const words = (text: string) => text.toLowerCase().match(/[\p{L}']+/gu) ?? [];

const isLanguage = (language: string): language is Language => LANGUAGES.some((known) => known === language);

/** An entry the table itself holds, so a word like `constructor` is not read off `Object.prototype`. */
const own = <T>(table: Record<string, T>, key: string): T | undefined =>
  Object.hasOwn(table, key) ? table[key] : undefined;

const translateWords = (text: string, language: Language) =>
  words(text)
    .map((word) => own(DICTIONARY[language], word) ?? word)
    .join(' ');

/** Answers the two prompts the story's services send: translate, or name the language. */
const generate = (prompt: string): string => {
  const translate = prompt.match(/^Translate into (\w+): ([\s\S]*)$/);
  if (translate && isLanguage(translate[1])) {
    return translateWords(translate[2], translate[1]);
  }
  const detect = prompt.match(/^Name the language of: ([\s\S]*)$/);
  if (detect) {
    const found = words(detect[1]);
    const [best] = Object.entries(MARKERS)
      .map(([language, markers]) => [language, found.filter((word) => markers.includes(word)).length] as const)
      .filter(([, score]) => score > 0)
      .sort((a, b) => b[1] - a[1]);
    return best?.[0] ?? 'English';
  }
  return '';
};

//
// Prebaked replies
//

const PHRASEBOOK: Record<string, Record<Language, string>> = {
  'hello': { Spanish: 'Hola', French: 'Bonjour', German: 'Hallo' },
  'good morning': { Spanish: 'Buenos días', French: 'Bonjour', German: 'Guten Morgen' },
  'thank you': { Spanish: 'Gracias', French: 'Merci', German: 'Danke' },
  'where is the station?': {
    Spanish: '¿Dónde está la estación?',
    French: 'Où est la gare ?',
    German: 'Wo ist der Bahnhof?',
  },
};

/** The phrases the local translator knows; anything else needs the remote one. */
export const PREBAKED_PHRASES = Object.keys(PHRASEBOOK);

//
// Providers
//

/** Supplied by the remote host's platform rather than by a plugin. */
export const aiProvider = Service.provide(Ai, {
  id: 'platform/ai',
  lifecycle: 'application',
  make: () =>
    Layer.succeed(Ai, {
      generate: ({ prompt }) =>
        Effect.succeed({ text: generate(prompt), model: 'mock-model' }).pipe(Effect.delay(Duration.millis(600))),
    }),
});

export const aiTranslatorProvider = Service.provide(Translator, {
  id: 'edge/ai-translator',
  lifecycle: 'application',
  requires: [Ai],
  make: () =>
    Layer.effect(
      Translator,
      Effect.gen(function* () {
        const ai = yield* Ai;
        return {
          translate: ({ text, language }) =>
            ai
              .generate({ prompt: `Translate into ${language}: ${text}` })
              .pipe(Effect.map(({ text, model }) => ({ text, by: `ai-translator (${model})` }))),
          languages: () => Effect.succeed([...LANGUAGES]),
        };
      }),
    ),
});

export const phrasebookProvider = Service.provide(Translator, {
  id: 'local/phrasebook',
  lifecycle: 'application',
  make: () =>
    Layer.succeed(Translator, {
      translate: ({ text, language }) => {
        const phrase = own(PHRASEBOOK, text.trim().toLowerCase());
        return phrase && isLanguage(language)
          ? Effect.succeed({ text: phrase[language], by: 'phrasebook' })
          : Effect.fail(
              new Service.CallError({
                message: `No prebaked reply for "${text}".`,
                context: { key: Translator.key, member: 'translate' },
              }),
            );
      },
      languages: () => Effect.succeed([...LANGUAGES]),
    }),
});

/** Local, and bound to the remote host's `Ai`: no local provider supplies it. */
export const detectorProvider = Service.provide(Detector, {
  id: 'local/detector',
  lifecycle: 'application',
  requires: [Ai],
  make: () =>
    Layer.effect(
      Detector,
      Effect.gen(function* () {
        const ai = yield* Ai;
        return {
          detect: ({ text }) =>
            ai
              .generate({ prompt: `Name the language of: ${text}` })
              .pipe(Effect.map(({ text }) => ({ language: text }))),
        };
      }),
    ),
});

export const historyProvider = Service.provide(History, {
  id: 'local/history',
  lifecycle: 'application',
  requires: [Database.Service],
  make: () =>
    Layer.effect(
      History,
      Effect.gen(function* () {
        const database = yield* Database.Service;
        const provide = Effect.provideService(Database.Service, database);
        return {
          record: (entry) => Database.add(Obj.make(Translation, entry)).pipe(Effect.asVoid, provide),
          list: Database.query(Filter.type(Translation)).run.pipe(
            Effect.map((objects) =>
              objects.map(({ source, text, language, by }) => ({ source, text, language, by })).reverse(),
            ),
            provide,
          ),
        };
      }),
    ),
});

/** The system's process manager, resolved through the same gateway as everything else. */
export const processManagerProvider = Service.provide(ProcessManager.ProcessManagerService, {
  id: 'system/process-manager',
  lifecycle: 'application',
  requires: [
    KeyValueStore.KeyValueStore,
    ServiceBroker.ServiceBroker,
    OperationHandlerSet.OperationHandlerProvider,
    Registry.AtomRegistry,
    Trace.TraceSink,
  ],
  make: () => ProcessManager.layer().pipe(Layer.provide(Verifier.layer())),
});

/** The space's database: a plain tag, handed out by reference to the host's own services. */
export const databaseProvider = (db: Database.Database) =>
  Service.provide(Database.Service, {
    id: 'system/database',
    lifecycle: 'application',
    make: () => Database.layer(db),
  });

/** What the local host itself supplies, for the system services to require. */
export const localHostLayer = (registry: Registry.AtomRegistry) =>
  Layer.mergeAll(
    KeyValueStore.layerMemory,
    Trace.layerNoop,
    OperationHandlerSet.provide(OperationHandlerSet.empty),
    Layer.succeed(Registry.AtomRegistry, registry),
  );

export const localProviders = (db: Database.Database) => [
  processManagerProvider,
  databaseProvider(db),
  phrasebookProvider,
  detectorProvider,
  historyProvider,
];

export const remoteProviders = [aiProvider, aiTranslatorProvider];
