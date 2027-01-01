//
// Copyright 2027 DXOS.org
//

/**
 * The graph of DXOS from five real services: who one person is across them, what they did, who sent a piece of
 * feedback, what a reader who is not a hub admin is not given and why, and how many persons the services agree on.
 * It shows the data of real people, so a recording of it stays on the computer that made it.
 *
 * @title DXOS workspace
 * @mdl packages/plugins/plugin-explorer/PLUGIN.mdl test QA-4
 * @app storybook-react via `DX_STORIES=plugins/plugin-explorer moon run storybook-react:serve -- --port=9010`, story
 *   `plugins-plugin-explorer-containers-dxosworkspace--explorer` in isolation mode (`/iframe.html?id=…&viewMode=story`)
 *
 * It needs the snapshot that the fetch script of plugin-explorer writes. Never pack a take of it with `--upload`, and
 * trim with `--upload off`, since the trimmer uploads by default.
 */

/** A beat for the viewer after a visible change. */
const BEAT = 1_800;

/** How long the story may take to make the space of a reader. */
const LOAD = 90_000;

const PERSON = 'org.dxos.type.person';
const PULL_REQUEST = 'org.dxos.type.pullRequest';
const MESSAGE = 'org.dxos.type.message';
const TASK = 'org.dxos.type.task';
const FEEDBACK = 'network.dxos.type.feedback';

const ITEM = '[data-testid="company.item"]';
const COLUMN = '[data-testid="column-browser.column"] >> nth=0';
const CARDS = `${COLUMN} >> [data-testid="object-card"]`;

/** A card is clicked on its title, since a click on the row of an empty ref chooses nothing. */
const TITLE = '[data-testid="object-card.title"]';

const facet = (id, state) => `${ITEM} [data-testid="company.item.facet"][data-state="${state}"]:has([title="${id}"])`;

const neighbour = (typename, direction) =>
  `[data-testid="company.neighbours.card"][data-typename="${typename}"][data-direction="${direction}"]`;

/** Who the take is about and who looks, by id: found before the take, since the code names nobody. */
const cast = { subject: undefined, viewer: undefined };

const waitFor = (page, selector, timeout = 20_000) => page.locator(selector).first().waitFor({ timeout });

const graphReady = (page) => waitFor(page, `[data-testid="company.readers"][data-typename="${PERSON}"]`, LOAD);

/** Opens the browser on a type from its box in the ontology. */
const browse = async (demo, page, typename, label) => {
  await demo.click({
    selector: `[data-testid="schema-diagram.entity"][data-typename="${typename}"] [data-testid="schema-diagram.browse"]`,
    label,
  });
  await waitFor(page, CARDS);
};

const openSubject = async (demo, page) => {
  await browse(demo, page, PERSON, 'Person');
  await demo.click({
    selector: `${COLUMN} >> [data-testid="object-card"][data-id="${cast.subject}"] ${TITLE}`,
    label: 'Core team member',
  });
  await waitFor(page, `${ITEM} [data-testid="company.neighbour"]`);
};

/** Scrolls the item view so that `selector` stands `offset` pixels below its top. */
const scrollItem = async (page, selector, offset = 80) => {
  await page
    .locator(selector)
    .first()
    .evaluate((element, offset) => {
      let viewport = element.parentElement;
      while (
        viewport &&
        !(viewport.scrollHeight > viewport.clientHeight + 1 && getComputedStyle(viewport).overflowY !== 'visible')
      ) {
        viewport = viewport.parentElement;
      }
      const top = element.getBoundingClientRect().top - viewport.getBoundingClientRect().top + viewport.scrollTop;
      viewport.scrollTo({ top: top - offset, behavior: 'smooth' });
    }, offset);
  await page.waitForTimeout(700);
};

export const steps = [
  {
    name: 'Find the core team',
    setup: true,
    run: async ({ demo, page }) => {
      const idsOf = async (group) => {
        await page.locator(`[data-testid="company.access.groups"] [data-group="${group}"]`).click();
        await waitFor(page, `[data-testid="company.access.group"]`);
        // The card of a group opens over the next one while the pointer is on it.
        await page.mouse.move(1_200, 4);
        await page.waitForTimeout(700);
        return page
          .locator('[data-testid="company.access.member"] [data-actor]')
          .evaluateAll((faces) => faces.map((face) => face.getAttribute('data-actor')));
      };
      await graphReady(page);
      await page.getByTestId('company.tab.access').click();
      await page.getByTestId('company.access.section.groups').click();
      const admins = await idsOf('hub-admins');
      const members = (await idsOf('core-team')).filter((id) => !admins.includes(id));
      await page.getByTestId('company.tab.ontology').click();
      await graphReady(page);
      await page
        .locator(`[data-testid="schema-diagram.entity"][data-typename="${PERSON}"]`)
        .getByTestId('schema-diagram.browse')
        .click();
      await waitFor(page, CARDS);
      await page.waitForTimeout(1_000);
      const listed = await page
        .locator(CARDS)
        .evaluateAll((cards) => cards.map((card) => card.getAttribute('data-id')));
      cast.subject = listed.find((id) => members.includes(id));
      cast.viewer = members.find((id) => id !== cast.subject);
      if (!cast.subject || !cast.viewer) {
        throw new Error('the list of persons starts with no member of the core team, or the team has no other member');
      }
      await page.getByTestId('explorer.schema').click();
      await graphReady(page);
      await page.mouse.move(1_000, 1_000);
      await page.waitForTimeout(1_000);
      await demo.cut();
    },
  },
  {
    name: 'One graph from five services',
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'One graph from five services',
        subtitle: 'DXOS itself: Hub, GitHub with Actions and npm, Linear, Discord and PostHog',
        position: 'bottom',
      });
      await page.waitForTimeout(BEAT);
      await demo.hover({ selector: '[data-testid="company.mount"] >> nth=1' });
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'A core team member is one person',
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'A core team member is one person',
        subtitle: 'A facet from each service, joined by foreign keys',
      });
      await openSubject(demo, page);
      for (const id of [
        'network.dxos.hub.account',
        'com.github.account',
        'app.linear.user',
        'com.discord.user',
        'com.posthog.person',
      ]) {
        await waitFor(page, facet(id, 'present'));
      }
      await page.waitForTimeout(400);
      await demo.thumbnail();
      await page.waitForTimeout(BEAT);
      await scrollItem(page, '[data-testid="company.item.keys"]', 320);
      await waitFor(page, '[data-testid="company.item.keys"]:has-text("discord.com")');
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'Their work is one step away',
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'Their work is one step away',
        subtitle: 'Discord messages, pull requests and issues, from the one person',
        position: 'top',
      });
      await scrollItem(page, '[data-testid="company.neighbours.graph"]', 400);
      for (const typename of [MESSAGE, PULL_REQUEST, TASK]) {
        await waitFor(page, neighbour(typename, 'in'));
      }
      await page.waitForTimeout(BEAT);
      await demo.click({ selector: neighbour(PULL_REQUEST, 'in'), label: 'Pull request' });
      await waitFor(page, neighbour(PERSON, 'out'));
      // The banner stands over the title of what was opened.
      await demo.clearCaption();
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'Feedback leads to its sender',
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'Feedback leads to its sender',
        subtitle: 'From an item in Linear to a person, and to their hub account',
        position: 'bottom',
      });
      await demo.click({ selector: '[data-testid="explorer.schema"]', label: 'Types' });
      await browse(demo, page, FEEDBACK, 'Feedback');
      await demo.click({ selector: `${CARDS} >> nth=0 >> ${TITLE}`, label: 'Feedback' });
      await waitFor(page, neighbour(PERSON, 'out'));
      await page.waitForTimeout(BEAT);
      await demo.click({ selector: neighbour(PERSON, 'out'), label: 'Sender' });
      await waitFor(page, facet('network.dxos.hub.account', 'present'));
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'View as a core team member: the hub account is withheld',
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'View as a core team member: the hub account is withheld',
        subtitle: 'The reader is no hub admin, and has a lock in place of the account and the waitlist',
      });
      await demo.click({ selector: '[data-testid="company.reader"]', label: 'View as' });
      await demo.click({ selector: `[role="option"]:has([data-actor="${cast.viewer}"])`, label: 'Core team member' });
      // The story fills a space for each viewer on first use, which leaves the page blank for a while.
      await demo.speed({ factor: 8 });
      await waitFor(page, '[data-testid="company.visible"]:has-text("withheld")', LOAD);
      await graphReady(page);
      await demo.speed({ factor: 1 });
      await openSubject(demo, page);
      await waitFor(page, facet('network.dxos.hub.account', 'withheld'));
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'Click the lock to see why',
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'Click the lock to see why',
        subtitle: 'Access names the permission that no grant of the reader gives',
      });
      await demo.click({ selector: '[data-testid="company.item.withheld"]', label: 'withheld' });
      await waitFor(page, '[data-testid="company.access.explained"] [data-answer="denied"]');
      // The pointer is left over an operation, whose card would open over the page.
      await demo.hover({ selector: '[data-testid="company.access.explained"]' });
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'Hub admins hold the grant',
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'Hub admins hold the grant',
        subtitle: 'The core team reaches all five services, and not the accounts of users',
      });
      await demo.click({ selector: '[data-testid="company.access.section.groups"]', label: 'Groups' });
      await demo.click({ selector: '[data-group="hub-admins"]', label: 'Hub admins' });
      const grant = '[data-testid="company.access.given"] [data-testid="company.access.scope"]:has-text("Accounts")';
      await waitFor(page, grant);
      await demo.hover({ selector: grant });
      await waitFor(page, '[data-testid="company.access.grant"]');
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'How many persons the services agree on',
    run: async ({ demo, page }) => {
      // The table is a story of its own, so the load of its page is left out of the cut.
      await demo.speed({ factor: 0 });
      await page.goto(page.url().replace('--explorer', '--people'));
      await waitFor(page, '[data-testid="dxos.people"] [data-service="posthog"]', LOAD);
      await page.waitForTimeout(1_000);
      await demo.speed({ factor: 1 });
      await demo.caption({
        value: 'How many persons the services agree on',
        subtitle: 'Persons that each service gives, and how many another service has as well',
        position: 'bottom',
      });
      await demo.hover({ selector: '[data-testid="dxos.people"] [data-service="github"]' });
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'Five services, one graph, access checked on each facet',
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'Five services, one graph, access checked on each facet',
        subtitle: 'The snapshot stays on this computer',
        // The trimmer keeps a still end only as long as its caption asks.
        hold: 8_000,
      });
    },
  },
];
