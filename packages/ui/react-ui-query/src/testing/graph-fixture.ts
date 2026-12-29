//
// Copyright 2026 DXOS.org
//

import { type Database, Obj, Ref, Tag } from '@dxos/echo';
import { random } from '@dxos/random';
import { createObjectFactory, createRelationFactory } from '@dxos/schema/testing';
import { Employer, HasConnection, HasRelationship, Organization, Person, Task } from '@dxos/types';

/** The types the query stories register and seed. */
export const TYPES = [
  Organization.Organization,
  Person.Person,
  Task.Task,
  Tag.Tag,
  Employer.Employer,
  HasConnection.HasConnection,
  HasRelationship.HasRelationship,
];

const PROJECTS = ['Ship OQL', 'Launch website', 'Close funding round'];

/**
 * The graph the queries run against: the generated organizations, people and relations other stories
 * use, with a task hierarchy and tags on top so every kind of query has data to find.
 */
export const seed = async (db: Database.Database) => {
  const createObjects = createObjectFactory(db, random);
  const createRelations = createRelationFactory(db, random);
  const objects = await createObjects([
    { type: Organization.Organization, count: 12 },
    { type: Person.Person, count: 30 },
  ]);
  await createRelations([
    { type: Employer.Employer, count: 24 },
    { type: HasConnection.HasConnection, count: 8, data: { kind: 'partner' } },
    { type: HasConnection.HasConnection, count: 6, data: { kind: 'investor' } },
    { type: HasRelationship.HasRelationship, count: 16, data: { kind: 'colleague' } },
  ]);

  const urgent = db.add(Tag.make({ label: 'Urgent', hue: 'red' }));
  const investor = db.add(Tag.make({ label: 'Investor', hue: 'indigo' }));
  const organizations = objects.filter(Obj.instanceOf(Organization.Organization));
  // The generator leaves the reference unset, and a path query needs people who point at an employer.
  objects.filter(Obj.instanceOf(Person.Person)).forEach((person, index) => {
    if (index % 3 !== 0) {
      Obj.update(person, (person) => {
        person.organization = Ref.make(organizations[index % organizations.length]);
      });
    }
  });
  organizations.forEach((organization, index) => {
    if (index % 3 === 0) {
      Obj.update(organization, (organization) => Obj.addTag(organization, investor));
    }
  });

  PROJECTS.forEach((title, projectIndex) => {
    const project = db.add(Task.make({ title, status: 'started', priority: 'high' }));
    ['Write the spec', 'Build it', 'Review and land'].forEach((step, stepIndex) => {
      const task = db.add(
        Task.make({ title: `${title}: ${step}`, status: stepIndex === 0 ? 'done' : 'todo', priority: 'medium' }),
      );
      // The `subtasks` field owns its targets, so this write also sets the parent of the task.
      Obj.update(project, (project) => {
        project.subtasks = [...(project.subtasks ?? []), Ref.make(task)];
      });
      if (stepIndex === projectIndex) {
        Obj.update(task, (task) => Obj.addTag(task, urgent));
      }
    });
  });

  await db.flush({ indexes: true });
};
