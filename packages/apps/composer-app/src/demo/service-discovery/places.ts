//
// Copyright 2026 DXOS.org
//

/** A place as a Google Maps scraper returns it, trimmed to what the demo prints. */
export type Place = {
  readonly title: string;
  readonly totalScore: number;
  readonly address: string;
  readonly categoryName: string;
};

/** What the mock scraper answers for Victoria, BC: well-known public places, with made-up scores. */
export const PLACES: readonly Place[] = [
  {
    title: 'Butchart Gardens',
    totalScore: 4.8,
    address: '800 Benvenuto Ave, Brentwood Bay',
    categoryName: 'Botanical garden',
  },
  { title: 'Royal BC Museum', totalScore: 4.7, address: '675 Belleville St', categoryName: 'Museum' },
  { title: 'Fisherman’s Wharf', totalScore: 4.5, address: '1 Dallas Rd', categoryName: 'Tourist attraction' },
  { title: 'Craigdarroch Castle', totalScore: 4.6, address: '1050 Joan Crescent', categoryName: 'Historic site' },
  { title: 'Beacon Hill Park', totalScore: 4.8, address: '100 Cook St', categoryName: 'Park' },
  { title: 'Parliament Buildings', totalScore: 4.7, address: '501 Belleville St', categoryName: 'Landmark' },
  { title: 'Chinatown & Fan Tan Alley', totalScore: 4.4, address: 'Fisgard St', categoryName: 'Historic district' },
  { title: 'Inner Harbour', totalScore: 4.8, address: 'Wharf St', categoryName: 'Harbour' },
  { title: 'Abkhazi Garden', totalScore: 4.7, address: '1964 Fairfield Rd', categoryName: 'Garden' },
  { title: 'Dallas Road Waterfront', totalScore: 4.8, address: 'Dallas Rd', categoryName: 'Scenic spot' },
];

/** A day of the mock forecast. */
export type ForecastDay = {
  readonly date: string;
  readonly conditions: string;
  readonly temperature_min: number;
  readonly temperature_max: number;
};

const isoDate = (date: Date): string => date.toISOString().slice(0, 10);

/** The coming Saturday and Sunday after `today`, so the plan always names a weekend ahead. */
export const weekendOf = (today: Date): readonly [string, string] => {
  const saturday = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  saturday.setUTCDate(saturday.getUTCDate() + ((6 - saturday.getUTCDay() + 7) % 7 || 7));
  const sunday = new Date(saturday);
  sunday.setUTCDate(sunday.getUTCDate() + 1);
  return [isoDate(saturday), isoDate(sunday)];
};

/** What the mock forecast answers: the coming weekend, mild and mostly dry. */
export const forecastOf = (today: Date): readonly ForecastDay[] => {
  const [saturday, sunday] = weekendOf(today);
  return [
    { date: saturday, conditions: 'Partly cloudy', temperature_min: 7, temperature_max: 13 },
    { date: sunday, conditions: 'Sunny', temperature_min: 6, temperature_max: 14 },
  ];
};
