//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import type * as Skill from '@dxos/compute/Skill';
import * as MountSkill from '@dxos/plugin-orm/MountSkill';
import { Organization, Person } from '@dxos/types';

import { Publication } from '#types';

export const key = 'org.dxos.skill.openalex';

export const make = (): Skill.Skill =>
  MountSkill.make({
    key,
    name: 'OpenAlex',
    description: 'Find research publications, their authors and institutions in the OpenAlex catalog.',
    about: 'OpenAlex is a catalog of research.',
    kinds: [
      { type: Publication.Publication, noun: 'a publication' },
      { type: Person.Person, noun: 'an author' },
      { type: Organization.Organization, noun: 'an institution' },
    ],
    notes: ['With includeContent a publication gives its year, citations, authors and the address of its PDF.'],
  });
