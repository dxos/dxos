//
// Copyright 2026 DXOS.org
//

import { cleanup, render, screen } from '@testing-library/react';
import * as Schema from 'effect/Schema';
import React from 'react';
import { afterEach, describe, test } from 'vitest';

import { Annotation, DXN, Obj, Ref, Type } from '@dxos/echo';

import { Form } from './Form.tsx';
import { useFormDispatch } from './FormDispatchContext.ts';

const Person = Schema.Struct({
  name: Schema.optional(Schema.String.annotate({ title: 'Name' })),
});

class Author extends Type.makeObject<Author>(DXN.make('com.example.type.author', '0.1.0'))(
  Schema.Struct({ name: Schema.String }).pipe(Annotation.LabelAnnotation.set(['name'])),
) {}

const Paper = Schema.Struct({
  authors: Schema.Array(Ref.Ref(Author)).annotate({ title: 'Authors' }),
});

/** Renders fields the way `ArrayField` and `InlineRefField` do: through the dispatcher from context. */
const DispatchedFields = () => {
  const { FormFields } = useFormDispatch('DispatchedFields');
  return <FormFields />;
};

describe('Form.Root', () => {
  afterEach(() => cleanup());

  test('provides the dispatcher to a field rendered with no Form.Fields above it', ({ expect }) => {
    render(
      <Form.Root schema={Person} values={{ name: 'Ada' }}>
        <DispatchedFields />
      </Form.Root>,
    );
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Ada');
  });

  test('a read-only list of refs shows a target that is not among its candidates', async ({ expect }) => {
    const authors = [Ref.make(Obj.make(Author, { name: 'Ada' })), Ref.make(Obj.make(Author, { name: 'Grace' }))];
    render(
      <Form.Root schema={Paper} values={{ authors }} layout='static'>
        <DispatchedFields />
      </Form.Root>,
    );
    expect(await screen.findByText('Ada')).toBeInTheDocument();
    expect(screen.getByText('Grace')).toBeInTheDocument();
  });

  test('a held ref outside the candidates follows its target', async ({ expect }) => {
    const author = Obj.make(Author, { name: 'Ada' });
    render(
      <Form.Root schema={Paper} values={{ authors: [Ref.make(author)] }} layout='static'>
        <DispatchedFields />
      </Form.Root>,
    );
    expect(await screen.findByText('Ada')).toBeInTheDocument();
    Obj.update(author, (author) => {
      author.name = 'Grace';
    });
    expect(await screen.findByText('Grace')).toBeInTheDocument();
  });
});
