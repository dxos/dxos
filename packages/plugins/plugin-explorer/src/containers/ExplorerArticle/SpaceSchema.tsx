//
// Copyright 2026 DXOS.org
//

import React from 'react';

import { type Database } from '@dxos/echo';

import { SchemaDiagram, type SchemaDiagramProps } from '#components';
import { useSpaceTypes } from '#hooks';

export type SpaceSchemaProps = Pick<SchemaDiagramProps, 'classNames'> & { db: Database.Database };

/** The types a space's objects may have; mounted only while shown, since the article's other views do not read them. */
export const SpaceSchema = ({ db, ...props }: SpaceSchemaProps) => (
  <SchemaDiagram {...props} types={useSpaceTypes(db)} />
);
