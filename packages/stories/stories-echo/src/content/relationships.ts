//
// Copyright 2026 DXOS.org
//

/** Companies and people are given by name, as in `companies.ts`. */
export type ProjectRecord = {
  title: string;
  status: 'Planned' | 'Active' | 'Done';
  description: string;
  owner: string;
  partners: string[];
  tasks: TaskRecord[];
};

export type TaskRecord = {
  title: string;
  status: 'To do' | 'Started' | 'Done';
  assignee: string;
  /** Title of the task, in any project, that has to be done first. */
  dependsOn?: string;
};

export type DocumentRecord = {
  title: string;
  description: string;
  author: string;
  /** Titles of projects and names of companies and people. */
  mentions: string[];
};

/** Work the companies do together; each project crosses at least one company boundary. */
export const PROJECTS: ProjectRecord[] = [
  {
    title: 'Frost Watch',
    status: 'Active',
    description: 'Warn growers of a frost before it reaches the vines.',
    owner: 'Northwind Labs',
    partners: ['Nimbus Weather', 'Harbor Optics', 'Orchard Bank'],
    tasks: [
      { title: 'Install the valley sensors', status: 'Done', assignee: 'Theo Lindqvist' },
      {
        title: 'Calibrate the forecast',
        status: 'Started',
        assignee: 'Rafael Costa',
        dependsOn: 'Install the valley sensors',
      },
      {
        title: 'Fly the first survey',
        status: 'Started',
        assignee: 'Chen Wei',
        dependsOn: 'Install the valley sensors',
      },
      {
        title: 'Price the frost cover',
        status: 'To do',
        assignee: 'Clara Novak',
        dependsOn: 'Calibrate the forecast',
      },
    ],
  },
  {
    title: 'Overnight Bread',
    status: 'Active',
    description: 'Bake on stored heat and deliver before the shops open.',
    owner: 'Riverbend Foods',
    partners: ['Basalt Energy', 'Bluefin Logistics', 'Fernbank Seeds'],
    tasks: [
      { title: 'Fit the heat store', status: 'Started', assignee: 'Omar Haddad' },
      {
        title: 'Plan the dawn route',
        status: 'To do',
        assignee: 'Rosa Alvarez',
        dependsOn: 'Fit the heat store',
      },
      { title: 'Trial the heritage rye', status: 'Done', assignee: 'Asha Rao' },
    ],
  },
  {
    title: 'Gentle Picker',
    status: 'Active',
    description: 'A picking arm that does not bruise fruit.',
    owner: 'Halcyon Robotics',
    partners: ['Harbor Optics', 'Ironwood Tools', 'Northwind Labs'],
    tasks: [
      { title: 'Machine the soft grip', status: 'Done', assignee: 'Diego Marin' },
      {
        title: 'Teach it ripeness',
        status: 'Started',
        assignee: 'Priya Natarajan',
        dependsOn: 'Machine the soft grip',
      },
      {
        title: 'Run a harvest in the vineyard',
        status: 'To do',
        assignee: 'Ada Park',
        dependsOn: 'Teach it ripeness',
      },
    ],
  },
  {
    title: 'Village Clinic Line',
    status: 'Planned',
    description: 'One booking for the appointment and the bus that gets you there.',
    owner: 'Lumen Health',
    partners: ['Juniper Transit', 'Kestrel Air', 'Quill Legal'],
    tasks: [
      { title: 'Agree the patient data terms', status: 'Started', assignee: 'Zara Malik' },
      {
        title: 'Join the two calendars',
        status: 'To do',
        assignee: 'Kai Tanaka',
        dependsOn: 'Agree the patient data terms',
      },
      {
        title: 'Time the evening bus',
        status: 'To do',
        assignee: 'Hana Kobayashi',
        dependsOn: 'Join the two calendars',
      },
      { title: 'Move samples by air', status: 'To do', assignee: 'Emeka Nwosu', dependsOn: 'Time the evening bus' },
    ],
  },
  {
    title: 'Harbor Theatre',
    status: 'Active',
    description: 'Restore the old theatre beside the hotel.',
    owner: 'Driftwood Hotels',
    partners: ['Quarry & Co', 'Alder & Finch', 'Ember Studio', 'Granite Mutual'],
    tasks: [
      { title: 'Insure the works', status: 'Done', assignee: 'Tom Whitaker' },
      { title: 'Match the old stone', status: 'Started', assignee: 'Sam Delgado', dependsOn: 'Insure the works' },
      { title: 'Rebuild the balcony', status: 'To do', assignee: 'Nora Vance', dependsOn: 'Match the old stone' },
      { title: 'Light the stage', status: 'To do', assignee: 'Felix Braun', dependsOn: 'Rebuild the balcony' },
    ],
  },
  {
    title: 'Trail School',
    status: 'Planned',
    description: 'A term of lessons on foot, with a map and a game for each walk.',
    owner: 'Pinecone Schools',
    partners: ['Meridian Maps', 'Larkspur Games', 'Nimbus Weather'],
    tasks: [
      { title: 'Survey the forest paths', status: 'Started', assignee: 'Elin Berg' },
      {
        title: 'Design the map game',
        status: 'To do',
        assignee: 'Maya Stone',
        dependsOn: 'Survey the forest paths',
      },
      {
        title: 'Write the bad weather plan',
        status: 'To do',
        assignee: 'Ben Asante',
        dependsOn: 'Calibrate the forecast',
      },
    ],
  },
  {
    title: 'Sounds of the Coast',
    status: 'Done',
    description: 'A record and a book of one shoreline.',
    owner: 'Rookery Records',
    partners: ['Cinder Press', 'Driftwood Hotels', 'Meridian Maps'],
    tasks: [
      { title: 'Record the winter tide', status: 'Done', assignee: 'Owen Pryce' },
      { title: 'Print the book', status: 'Done', assignee: 'Yuki Mori', dependsOn: 'Record the winter tide' },
      { title: 'Host the first listening', status: 'Done', assignee: 'Greta Holm', dependsOn: 'Print the book' },
    ],
  },
];

/** Who sells to whom. */
export const SUPPLIES: [supplier: string, customers: string[]][] = [
  ['Basalt Energy', ['Riverbend Foods', 'Pinecone Schools', 'Driftwood Hotels']],
  ['Bluefin Logistics', ['Riverbend Foods', 'Fernbank Seeds', 'Lumen Health']],
  ['Cinder Press', ['Larkspur Games', 'Meridian Maps', 'Rookery Records']],
  ['Granite Mutual', ['Quarry & Co', 'Alder & Finch', 'Halcyon Robotics']],
  ['Halcyon Robotics', ['Bluefin Logistics', 'Ironwood Tools']],
  ['Harbor Optics', ['Halcyon Robotics', 'Meridian Maps', 'Ember Studio']],
  ['Ironwood Tools', ['Alder & Finch', 'Quarry & Co']],
  ['Nimbus Weather', ['Northwind Labs', 'Kestrel Air', 'Juniper Transit']],
  ['Northwind Labs', ['Orchard Bank', 'Fernbank Seeds']],
  ['Quill Legal', ['Granite Mutual', 'Pinecone Schools', 'Orchard Bank']],
  ['Riverbend Foods', ['Driftwood Hotels', 'Pinecone Schools']],
];

export const DOCUMENTS: DocumentRecord[] = [
  {
    title: 'Notes from the vineyard visit',
    description: 'Two cold nights, and what the sensors made of them.',
    author: 'Ada Park',
    mentions: ['Frost Watch', 'Gentle Picker', 'Rafael Costa', 'Orchard Bank'],
  },
  {
    title: 'Heat storage, explained',
    description: 'How a box of crushed rock runs an oven.',
    author: 'Lena Fischer',
    mentions: ['Overnight Bread', 'Riverbend Foods', 'Driftwood Hotels'],
  },
  {
    title: 'Patient data terms',
    description: 'One page, no Latin.',
    author: 'Zara Malik',
    mentions: ['Village Clinic Line', 'Lumen Health', 'Kai Tanaka'],
  },
  {
    title: 'Theatre survey',
    description: 'What is sound, what is rotten, and what is missing.',
    author: 'Sam Delgado',
    mentions: ['Harbor Theatre', 'Nora Vance', 'Granite Mutual', 'Ironwood Tools'],
  },
  {
    title: 'A walk for every week',
    description: 'Twelve routes a six-year-old can finish.',
    author: 'Ida Sorensen',
    mentions: ['Trail School', 'Meridian Maps', 'Luca Ferri', 'Nimbus Weather'],
  },
  {
    title: 'Sleeve notes',
    description: 'Where each side was recorded, and in what wind.',
    author: 'Owen Pryce',
    mentions: ['Sounds of the Coast', 'Paulo Reis', 'Nimbus Weather', 'Cinder Press'],
  },
];
