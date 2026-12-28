//
// Copyright 2026 DXOS.org
//

// What another story needs to mount OpenAlex into its space and search it; free of the components, so node can load it.
export { parseSearch } from './components/PredicateSearch/parser.ts';
export { type MountedProjection, mountProjection } from './orm/mount.ts';
export { InvalidMountError, type Projection, type QueryPage, makeProjection } from './orm/projection.ts';
export {
  MAX_AUTHORS,
  MAX_ORGANIZATIONS,
  type PublicationSearch,
  checkName,
  compilePublications,
  publicationPredicates,
} from './search/publications.ts';
export { type OpenAlexConnection, openAlex } from './testing/openalex.ts';
