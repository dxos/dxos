//
// Copyright 2026 DXOS.org
//

import { create } from '@bufbuild/protobuf';
import * as Effect from 'effect/Effect';
import * as Semaphore from 'effect/Semaphore';

import { Client } from '@dxos/client';
import { MemoryEdgeFeeds } from '@dxos/client-services/testing';
import { type Space } from '@dxos/client/echo';
import { TestBuilder, performInvitation, waitForSpace } from '@dxos/client/testing';
import { Blob, Database, Feed, Filter, Obj, Tag } from '@dxos/echo';
import { SupportStage } from '@dxos/pipeline-support';
import * as Markdown from '@dxos/plugin-document/Markdown';
import * as Mailbox from '@dxos/plugin-inbox/Mailbox';
import { ProfileDocumentSchema, SpaceMember_Role } from '@dxos/protocols/buf/dxos/halo/credentials_pb';
import { TagIndex, Text } from '@dxos/schema';
import { type Actor, Message, Organization, Person, Task, TaskSet } from '@dxos/types';

import {
  ANALYST,
  type ClientKey,
  CLIENTS,
  type DocumentFixture,
  type EmailFixture,
  EMAILS,
  GENERAL_FACTS,
  KNOWLEDGE_DATE,
  OPERATOR,
  PUBLICATION,
  RULEBOOK_FACTS,
  clientOf,
} from '../fixtures/index.ts';
import { ClientAgent } from './client-agent.ts';
import { DeskError } from './errors.ts';
import { generalFactId, toFact } from './facts.ts';
import { ASSESSMENT_KEY, DESK_MESSAGE_KEY, REASON_KEY, REASON_LABELS, Route, keyOf, messageOf } from './model.ts';
import { route } from './router.ts';
import { RulesAnalyst } from './rules-analyst.ts';
import { MINUTES, latest, plusMinutes } from './timeline.ts';

const TYPES = [
  Blob.Blob,
  Feed.Feed,
  Mailbox.Mailbox,
  Markdown.Document,
  Message.Message,
  Organization.Organization,
  Person.Person,
  Route,
  Tag.Tag,
  TagIndex.TagIndex,
  Task.Task,
  TaskSet.TaskSet,
  Text.Text,
];

/** The operator's answer to an unknown sender who is nobody's client. */
export const NOT_A_CLIENT = 'Not a client';

export type ClientDeskOptions = {
  /** Milliseconds each agent waits before a step, so that a viewer can follow; none by default. */
  readonly pace?: number;
};

type ClientEntry = {
  /** The client's space, as the operator's client opened it. */
  readonly space: Space;
  readonly mailbox: Mailbox.Mailbox;
  readonly feed: Feed.Feed;
  readonly taskSet: TaskSet.TaskSet;
  readonly agent: ClientAgent;
  /** What the client's agent asked the Rules analyst, as the operator's client opened it. */
  readonly requests: Space;
};

type DeskState = {
  readonly operator: Client;
  readonly desk: Space;
  readonly knowledge: Space;
  readonly rulebook: Space;
  readonly analyst: RulesAnalyst;
  readonly mailbox: Mailbox.Mailbox;
  readonly feed: Feed.Feed;
  readonly taskSet: TaskSet.TaskSet;
  readonly clients: ReadonlyMap<ClientKey, ClientEntry>;
};

/**
 * The firm's desk on one page: the operator, one agent for each client and a Rules analyst, each with its own identity
 * and store, and the spaces that they share by invitation. A desk is opened once and closed once; a reset is a new desk.
 */
export class ClientDesk {
  readonly #pace: number;
  readonly #testBuilder = new TestBuilder();
  readonly #feedRelay = new MemoryEdgeFeeds();
  readonly #opened: Client[] = [];
  #state?: DeskState;
  #sent = 0;
  /** An email that reached the Desk mailbox and has yet to be routed, so a retry routes it and does not add it again. */
  #unrouted?: Message.Message;
  /** One email at a time: a call made during another sends the next one, or the same one again if that call failed. */
  readonly #sending = Semaphore.makeUnsafe(1);
  /** When the desk's newest event happened, in the demo's own time. */
  #clock = KNOWLEDGE_DATE;
  #published = false;
  /** One publication at a time: a call made during another waits, and publishes only if that one failed. */
  readonly #publishing = Semaphore.makeUnsafe(1);
  /** Tasks whose answer is being carried out, by id, so a second answer meanwhile does nothing. */
  readonly #answering = new Set<string>();

  constructor({ pace = 0 }: ClientDeskOptions = {}) {
    this.#pace = pace;
  }

  /** The operator's client, a member of every space. The views read through it. */
  get operator(): Client {
    return this.#ready.operator;
  }

  get deskSpace(): Space {
    return this.#ready.desk;
  }

  get knowledgeSpace(): Space {
    return this.#ready.knowledge;
  }

  get rulebookSpace(): Space {
    return this.#ready.rulebook;
  }

  get analyst(): RulesAnalyst {
    return this.#ready.analyst;
  }

  get mailbox(): Mailbox.Mailbox {
    return this.#ready.mailbox;
  }

  get feed(): Feed.Feed {
    return this.#ready.feed;
  }

  /** How many scripted emails are still to come. */
  get remaining(): number {
    return EMAILS.length - this.#sent;
  }

  get published(): boolean {
    return this.#published;
  }

  client(key: ClientKey): ClientEntry {
    const entry = this.#ready.clients.get(key);
    if (!entry) {
      throw new DeskError({ message: `No client ${key}` });
    }
    return entry;
  }

  /** The client whose space holds an object; none for the desk's own. */
  clientOf(object: Obj.Unknown): ClientKey | undefined {
    const spaceId = Obj.getDatabase(object)?.spaceId;
    return [...this.#ready.clients].find(([, { space }]) => space.id === spaceId)?.[0];
  }

  open(): Effect.Effect<void, DeskError> {
    return Effect.gen({ self: this }, function* () {
      const [operator, analystClient, ...agents] = yield* Effect.all(
        [
          this.#openClient(OPERATOR, 'amber'),
          this.#openClient(ANALYST.name, ANALYST.hue),
          ...CLIENTS.map(({ agent, hue }) => this.#openClient(agent, hue)),
        ],
        { concurrency: 'unbounded' },
      );
      const desk = yield* createSpace(operator, 'Desk');
      const knowledge = yield* createSpace(operator, 'Knowledge');
      const rulebook = yield* createSpace(operator, 'Rulebook');
      yield* Effect.all([
        operator.memory(knowledge.id).put(GENERAL_FACTS.map((entry) => toFact(entry, KNOWLEDGE_DATE))),
        operator.memory(rulebook.id).put(RULEBOOK_FACTS.map((entry) => toFact(entry, KNOWLEDGE_DATE))),
      ]).pipe(Effect.mapError((cause) => new DeskError({ message: 'The rules could not be written', cause })));
      const requests: Space[] = [];
      const analystRequests: Space[] = [];
      for (const { name } of CLIENTS) {
        const space = yield* createSpace(operator, `${name} requests`);
        requests.push(space);
        analystRequests.push(yield* join(space, analystClient, SpaceMember_Role.EDITOR));
      }
      const analyst = new RulesAnalyst({
        client: analystClient,
        rulebook: yield* join(rulebook, analystClient, SpaceMember_Role.READER),
        requests: analystRequests,
        pace: this.#pace,
      });

      const clients = new Map<ClientKey, ClientEntry>();
      for (const [index, fixture] of CLIENTS.entries()) {
        const client = agents[index];
        const space = yield* createSpace(operator, fixture.name);
        const seeded = yield* seedSpace(space, fixture.name);
        for (const document of fixture.documents) {
          space.db.add(Markdown.make({ name: document.title, content: contentOf(document) }));
        }
        yield* Effect.promise(() => space.db.flush());
        const agent = new ClientAgent({
          client,
          fixture,
          space: yield* join(space, client, SpaceMember_Role.EDITOR),
          knowledge: yield* join(knowledge, client, SpaceMember_Role.READER),
          requests: yield* join(requests[index], client, SpaceMember_Role.EDITOR),
          analyst: analyst.actor,
          pace: this.#pace,
        });
        clients.set(fixture.key, { space, agent, requests: requests[index], ...seeded });
      }
      this.#state = { operator, desk, knowledge, rulebook, analyst, clients, ...(yield* seedSpace(desk, 'Desk')) };
      yield* Effect.all([analyst.start(), ...[...clients.values()].map(({ agent }) => agent.start())], {
        concurrency: 'unbounded',
      });
    });
  }

  close(): Effect.Effect<void> {
    return Effect.gen({ self: this }, function* () {
      yield* Effect.forEach(this.#state?.clients.values() ?? [], ({ agent }) => agent.stop());
      yield* this.#state?.analyst.stop() ?? Effect.void;
      yield* Effect.promise(async () => {
        await Promise.all(this.#opened.splice(0).map((client) => client.destroy()));
        await this.#testBuilder.destroy();
        await this.#feedRelay.close();
      });
    });
  }

  /** Delivers the next scripted email to the Desk mailbox and routes it; nothing when there are no more. */
  sendNext(): Effect.Effect<EmailFixture | undefined> {
    return Effect.gen({ self: this }, function* () {
      const email = EMAILS.at(this.#sent);
      if (!email) {
        return undefined;
      }
      this.#clock = latest(this.#clock, email.created);
      if (!this.#unrouted) {
        const { desk, feed } = this.#ready;
        const message = Message.make({
          created: email.created,
          sender: { role: 'user', ...email.from },
          threadId: Obj.ID.random(),
          blocks: [{ _tag: 'text', text: email.text }],
          properties: { subject: email.subject },
        });
        yield* append(desk, feed, message);
        this.#unrouted = message;
      }
      yield* this.#route(this.#unrouted);
      this.#unrouted = undefined;
      this.#sent++;
      return email;
    }).pipe(this.#sending.withPermit);
  }

  /** Answers a waiting task. In a client's space its agent goes on from there; in Desk the desk itself does. */
  answer(task: Task.Task, text: string): Effect.Effect<void, DeskError> {
    return Effect.gen({ self: this }, function* () {
      const question = Task.getPendingQuestions(task.history).at(0);
      if (!question || text.trim().length === 0) {
        return;
      }
      const date = latest(plusMinutes(question.date, MINUTES.answer), this.#clock);
      this.#clock = date;
      if (this.clientOf(task) !== undefined) {
        Task.answer(task, question.id, text, { actor: this.#actor, date });
        return;
      }
      const client = CLIENTS.find(({ name }) => name === text);
      if (!client && text !== NOT_A_CLIENT) {
        return yield* Effect.fail(new DeskError({ message: 'Choose a client, or say the sender is not one' }));
      }
      if (this.#answering.has(task.id)) {
        return;
      }
      this.#answering.add(task.id);
      yield* Effect.gen({ self: this }, function* () {
        // Delivered first: a question answered before its message arrived could not be answered again.
        if (client) {
          const message = yield* this.#deskMessage(messageOf(task));
          yield* this.#deliver(message, client.key, 'operator');
        }
        Task.answer(task, question.id, text, { actor: this.#actor, date });
        Task.setStatus(task, 'done', { actor: this.#actor, date });
      }).pipe(Effect.ensuring(Effect.sync(() => this.#answering.delete(task.id))));
    });
  }

  /**
   * Publishes the Authority's notice: general facts in Knowledge, and a task in each client's space naming them. Each
   * agent then assesses its own client.
   */
  publish(): Effect.Effect<void, DeskError> {
    return Effect.gen({ self: this }, function* () {
      if (this.#published) {
        return;
      }
      const { operator, knowledge, clients } = this.#ready;
      const date = latest(this.#clock, PUBLICATION.date);
      this.#clock = date;
      yield* operator
        .memory(knowledge.id)
        .put(PUBLICATION.requirements.map((entry) => toFact(entry, date)))
        .pipe(Effect.mapError((cause) => new DeskError({ message: 'The notice could not be published', cause })));
      for (const [key, { space, taskSet, agent }] of clients) {
        const task = space.db.add(
          Task.make({
            [Obj.Meta]: {
              keys: PUBLICATION.requirements.map((entry) => ({ source: ASSESSMENT_KEY, id: generalFactId(entry.key) })),
            },
            title: PUBLICATION.title,
            status: 'todo',
            delegate: {
              role: 'assistant',
              name: clientOf(key).agent,
              identityDid: agent.client.halo.identity.get()?.did,
            },
            history: [{ event: 'created', date, actor: { ...this.#actor } }],
          }),
        );
        TaskSet.addTaskToSet(taskSet, task);
      }
      this.#published = true;
    }).pipe(this.#publishing.withPermit);
  }

  //
  // Routing.
  //

  #route(message: Message.Message): Effect.Effect<void> {
    const client = route(message.sender.email, CLIENTS);
    return client ? this.#deliver(message, client, 'rule') : Effect.sync(() => this.#fileUnknown(message));
  }

  /** Copies a Desk message into a client's mailbox, keeping its id as a foreign key, and records where it went. */
  #deliver(message: Message.Message, key: ClientKey, by: 'rule' | 'operator'): Effect.Effect<void> {
    return Effect.gen({ self: this }, function* () {
      const { space, feed } = this.client(key);
      // A retry may follow an attempt that failed only after the message was in the mailbox.
      const delivered = yield* Feed.query(feed, Filter.type(Message.Message)).run.pipe(
        Effect.provide(Database.layer(space.db)),
      );
      if (!delivered.some((copy) => keyOf(copy, DESK_MESSAGE_KEY) === message.id)) {
        yield* append(
          space,
          feed,
          Message.make({
            [Obj.Meta]: { keys: [{ source: DESK_MESSAGE_KEY, id: message.id }] },
            created: message.created,
            sender: { role: 'user', name: message.sender.name, email: message.sender.email },
            threadId: message.threadId,
            blocks: [{ _tag: 'text', text: Message.extractText(message) }],
            properties: { subject: message.properties?.subject },
          }),
        );
      }
      this.#ready.desk.db.add(Obj.make(Route, { message: message.id, client: key, by }));
    });
  }

  /** An address no client owns: the operator says whose it is, from the sender and the text alone. */
  #fileUnknown(message: Message.Message): void {
    const { desk, taskSet } = this.#ready;
    const date = plusMinutes(message.created, MINUTES.planned);
    const task = desk.db.add(
      Task.make({
        [Obj.Meta]: {
          keys: [
            { source: REASON_KEY, id: 'unknown-sender' },
            { source: SupportStage.MESSAGE_KEY_SOURCE, id: message.id },
          ],
        },
        title: `Who is ${message.sender.name ?? message.sender.email}?`,
        status: 'todo',
        history: [{ event: 'created', date }],
      }),
    );
    TaskSet.addTaskToSet(taskSet, task);
    Task.ask(task, {
      text: 'Which client is this message from?',
      context: `${REASON_LABELS['unknown-sender']}. No client owns the address ${message.sender.email}.`,
      options: [...CLIENTS.map(({ name }) => ({ title: name })), { title: NOT_A_CLIENT }],
      date,
    });
    Task.setStatus(task, 'blocked', { date });
  }

  #deskMessage(id: string | undefined): Effect.Effect<Message.Message, DeskError> {
    const { desk, feed } = this.#ready;
    return Feed.query(feed, Filter.type(Message.Message)).run.pipe(
      Effect.provide(Database.layer(desk.db)),
      Effect.flatMap((messages) => {
        const message = messages.find((message) => message.id === id);
        return message ? Effect.succeed(message) : Effect.fail(new DeskError({ message: 'The message is gone' }));
      }),
    );
  }

  //
  // Setup.
  //

  get #ready(): DeskState {
    if (!this.#state) {
      throw new DeskError({ message: 'The desk is not open' });
    }
    return this.#state;
  }

  get #actor(): Actor.Actor {
    return { role: 'user', name: OPERATOR, identityDid: this.operator.halo.identity.get()?.did };
  }

  #openClient(displayName: string, hue: string): Effect.Effect<Client> {
    return Effect.promise(async () => {
      const client = new Client({
        services: this.#testBuilder.createLocalClientServices({ feedRelay: this.#feedRelay }),
      });
      this.#opened.push(client);
      await client.initialize();
      await client.addTypes(TYPES);
      await client.halo.createIdentity(create(ProfileDocumentSchema, { displayName, data: { hue } }));
      return client;
    });
  }
}

export const deskMessageOf = (message: Message.Message): string | undefined => keyOf(message, DESK_MESSAGE_KEY);

const contentOf = ({ title, sections }: DocumentFixture): string =>
  [`# ${title}`, ...sections.map(({ heading, text }) => `## ${heading}\n\n${text}`)].join('\n\n');

const append = (space: Space, feed: Feed.Feed, message: Message.Message): Effect.Effect<void> =>
  Feed.append(feed, [message]).pipe(Effect.provide(Database.layer(space.db)));

const createSpace = (client: Client, name: string): Effect.Effect<Space> =>
  Effect.promise(async () => {
    const space = await client.spaces.create({ name });
    await space.waitUntilReady();
    return space;
  });

/** What Desk and every client space start with: a mailbox and a set of tasks. */
const seedSpace = (space: Space, name: string) =>
  Effect.promise(async () => {
    const mailbox = space.db.add(Mailbox.make({ name }));
    const taskSet = space.db.add(TaskSet.make({ name }));
    const feed = await mailbox.feed.load();
    await space.db.flush();
    return { mailbox, taskSet, feed };
  });

/** Admits a client to a space with a role, through a real invitation, and returns the space as that client opened it. */
const join = (host: Space, client: Client, role: SpaceMember_Role): Effect.Effect<Space> =>
  Effect.promise(async () => {
    await Promise.all(performInvitation({ host, guest: client.spaces, options: { role } }));
    return waitForSpace(client, host.key, { ready: true });
  });
