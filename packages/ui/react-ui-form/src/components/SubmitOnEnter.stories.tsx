//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Schema from 'effect/Schema';
import React, { useMemo, useRef, useState } from 'react';
import { expect, fireEvent, userEvent, waitFor, within } from 'storybook/test';

import { Annotation, Obj, Ref } from '@dxos/echo';
import * as Panel from '@dxos/react-ui/Panel';
import { withTheme } from '@dxos/react-ui/testing';
import * as Typography from '@dxos/react-ui/Typography';

import { useFormContext, useSubmitOnEnter } from '../hooks/index.ts';
import { type PaneArgs, nextTranslations, withNextPane } from '../testing/next-pane.tsx';
import { Organization } from '../testing/schema.ts';
import { Form } from './Form.tsx';

const Job = Schema.Struct({
  title: Schema.optional(Schema.String.annotate({ title: 'Title' })),
  hours: Schema.optional(
    Schema.Number.pipe(Schema.check(Schema.isBetween({ minimum: 10, maximum: 60 }))).annotate({ title: 'Hours' }),
  ),
  salary: Schema.optional(
    Schema.Number.pipe(
      Schema.check(Schema.isInt()),
      Schema.check(Schema.isBetween({ minimum: 0, maximum: 5000 })),
    ).annotate({
      title: 'Salary',
    }),
  ),
  employer: Schema.optional(
    Ref.Ref(Organization).pipe(Annotation.FormInlineAnnotation.set(true)).annotate({ title: 'Employer' }),
  ),
});

const Content = () => {
  const { form } = useFormContext('SubmitOnEnter.Content');
  const contentRef = useRef<HTMLDivElement>(null);
  useSubmitOnEnter(contentRef, () => form.canSave && form.onSave(), { ownFieldsOnly: true });
  return (
    <Form.Content ref={contentRef}>
      <Form.Fields />
    </Form.Content>
  );
};

const DefaultStory = (_: PaneArgs) => {
  const values = useMemo(
    () => ({ title: 'Cook', hours: 20, salary: 1000, employer: Ref.make(Obj.make(Organization, { name: 'Acme' })) }),
    [],
  );
  const [saved, setSaved] = useState<{ hours?: number; salary?: number }[]>([]);
  return (
    <Panel.Root>
      <Panel.Body>
        <Form.Root
          schema={Job}
          values={values}
          onSave={({ hours, salary }) => setSaved((saved) => [...saved, { hours, salary }])}
        >
          <Content />
        </Form.Root>
      </Panel.Body>
      <Panel.Footer>
        <Typography.Text truncate data-testid='saved'>
          {JSON.stringify(saved)}
        </Typography.Text>
      </Panel.Footer>
    </Panel.Root>
  );
};

const meta = {
  title: 'ui/react-ui-form/SubmitOnEnter',
  render: DefaultStory,
  decorators: [withTheme(), withNextPane()],
  parameters: { layout: 'fullscreen', translations: nextTranslations },
} satisfies Meta<PaneArgs>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Test: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const history = (): { hours: number; salary: number }[] =>
      JSON.parse(canvas.getByTestId('saved').textContent ?? '[]');
    const saved = () => history().map(({ hours }) => hours);
    const salaries = () => history().map(({ salary }) => salary);
    // 1. Enter in a field of the object an inline reference leads to does not submit this form.
    await userEvent.click(await canvas.findByDisplayValue('Acme'));
    await userEvent.keyboard('{Enter}');
    // 2. Enter in a field of its own does.
    await userEvent.click(canvas.getByDisplayValue('Cook'));
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(saved()).toEqual([20]));
    // 3. A number out of bounds is first shown as the value it is clamped to, and only then submitted.
    const hours = canvas.getByDisplayValue('20');
    await userEvent.clear(hours);
    await userEvent.type(hours, '1');
    //    An Enter that ends an IME composition leaves it as typed, by either way a browser marks one.
    await fireEvent.keyDown(hours, { key: 'Enter', isComposing: true });
    await fireEvent.keyDown(hours, { key: 'Enter', keyCode: 229 });
    await fireEvent.keyDown(hours, { key: 'Enter', repeat: true });
    await expect(hours).toHaveValue('1');
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(hours).toHaveValue('10'));
    //    The same press, held, does not submit it.
    await fireEvent.keyDown(hours, { key: 'Enter', repeat: true });
    await expect(saved()).toEqual([20]);
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(saved()).toEqual([20, 10]));
    // 4. Text that is no number is likewise first replaced by the value that would be saved.
    await userEvent.clear(hours);
    await expect(hours).toHaveValue('');
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(hours).toHaveValue('10'));
    await expect(saved()).toEqual([20, 10]);
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(saved()).toEqual([20, 10, 10]));
    // 5. Digits typed in groups are a number: one in bounds submits at once, and one out of bounds is clamped.
    const salary = canvas.getByLabelText<HTMLInputElement>('Salary');
    const digits = (text: string) => text.replaceAll(',', '');
    const type = async (text: string) => {
      await userEvent.clear(salary);
      for (const [index, key] of [...text].entries()) {
        await userEvent.keyboard(key);
        await waitFor(() => expect(digits(salary.value)).toBe(digits(text.slice(0, index + 1))));
      }
    };
    await type('2,000');
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(salaries()).toEqual([1000, 1000, 1000, 2000]));
    await type('9,000');
    await expect(salary).toHaveValue('9,000');
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(salary).toHaveValue('5000'));
    await expect(salaries()).toHaveLength(4);
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(salaries()).toEqual([1000, 1000, 1000, 2000, 5000]));
  },
};
