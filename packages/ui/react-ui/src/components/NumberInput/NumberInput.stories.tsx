//
// Copyright 2026 DXOS.org
//

import '../../theme/index.css';

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useRef, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { translations } from '#translations';

import { SIZES } from '../../sizes.ts';
import { GEOMETRY, byTestId, controlSize, expectEndCell, expectScoped, sizeRow } from '../../testing/geometry.ts';
import { withLayout, withTheme } from '../../testing/index.ts';
import { SIZE_ARG_TYPES, type SizeArgs, withSizes } from '../../testing/stories.tsx';
import { Button } from '../Button/Button.tsx';
import * as Field from '../Field/Field.tsx';
import { Input } from '../Input/Input.tsx';
import { NumberInput } from './NumberInput.tsx';

const DefaultStory = ({ size }: SizeArgs) => {
  const [value, setValue] = useState('8');
  return (
    <>
      <Field.Root>
        <Field.Label>Quantity</Field.Label>
        <NumberInput min={0} max={10} value={value} onValueChange={setValue} data-testid={`number-${size}`} />
        <Field.HelperText>
          Between 0 and 10: <output data-testid={`number-${size}-value`}>{value}</output>
        </Field.HelperText>
      </Field.Root>
      <Input aria-label='Note' data-testid={`input-${size}`} />
      <Field.Root>
        <Field.Label>Price</Field.Label>
        <NumberInput
          defaultValue='1250'
          step={0.5}
          formatOptions={{ style: 'currency', currency: 'USD' }}
          data-testid={`currency-${size}`}
        />
      </Field.Root>
      <Field.Root>
        <Field.Label>Ratio</Field.Label>
        <NumberInput defaultValue='0.5' stepper={false} data-testid={`bare-${size}`} />
      </Field.Root>
      <Field.Root disabled>
        <Field.Label>Locked</Field.Label>
        <NumberInput defaultValue='3' data-testid={`disabled-${size}`} />
      </Field.Root>
    </>
  );
};

const meta = {
  title: 'ui/react-ui-core/components/NumberInput',
  render: DefaultStory,
  decorators: [withSizes(), withLayout({ classNames: 'p-0 w-[32rem]' }), withTheme()],
  args: { size: 'md' },
  argTypes: SIZE_ARG_TYPES,
  parameters: { layout: 'centered', translations },
} satisfies Meta<SizeArgs>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/**
 * The row is a control as wide as an Input at every size, with the compact stepper buttons abutting, inset at its end; the Field label
 * names the input (`spinbutton`). The buttons and ArrowUp/Down step by `step` and stop at `max`/`min`; typing past
 * `max` clamps on blur.
 */
export const Test: Story = {
  args: { allSizes: true },
  play: async ({ canvasElement }) => {
    for (const size of SIZES) {
      const row = byTestId(canvasElement, `number-${size}`);
      const rect = row.getBoundingClientRect();
      await expect(rect.height, `${size} height`).toBeCloseTo(controlSize(size), 0);
      await expect(rect.width, `${size} width`).toBeCloseTo(
        byTestId(canvasElement, `input-${size}`).getBoundingClientRect().width,
        0,
      );
      await expect(parseFloat(getComputedStyle(row).marginTop), `${size} inset`).toBeCloseTo(GEOMETRY[size].inset, 0);
      const increment = within(row).getByRole('button', { name: 'Increment' });
      // The last stepper centres on the end cell, the pair's other half sitting before it.
      await expectEndCell(increment.querySelector('svg'), rect.right, size, `${size} stepper`);
      // Compact steppers: the pair abuts, each narrower than a block cell.
      const decrement = within(row).getByRole('button', { name: 'Decrement' });
      await expect(decrement, `${size} decrement compact`).toHaveAttribute('data-compact');
      await expect(increment.getBoundingClientRect().left, `${size} stepper gap`).toBeCloseTo(
        decrement.getBoundingClientRect().right,
        0,
      );
      for (const button of [decrement, increment]) {
        await expect(button.getBoundingClientRect().width, `${size} stepper width`).toBeLessThan(GEOMETRY[size].block);
        await expect(button.getBoundingClientRect().width).toBeCloseTo(
          GEOMETRY[size].icon + 2 * GEOMETRY[size].inset,
          0,
        );
      }
    }
    await expectScoped(canvasElement);

    const md = sizeRow(canvasElement, 'md');
    const canvas = within(md);
    const value = byTestId(md, 'number-md-value');
    const input = canvas.getByRole('spinbutton', { name: 'Quantity' });
    await expect(input).toHaveAccessibleDescription('Between 0 and 10: 8');
    await expect(input).toHaveAttribute('aria-valuemax', '10');
    await expect(getComputedStyle(input).fontVariantNumeric).toContain('tabular-nums');

    const row = byTestId(md, 'number-md');
    await userEvent.click(within(row).getByRole('button', { name: 'Increment' }));
    await waitFor(() => expect(value).toHaveTextContent('9'));
    await userEvent.click(within(row).getByRole('button', { name: 'Increment' }));
    await userEvent.click(within(row).getByRole('button', { name: 'Increment' }));
    await waitFor(() => expect(value).toHaveTextContent('10'));
    await expect(within(row).getByRole('button', { name: 'Increment' })).toBeDisabled();
    await userEvent.click(input);
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    await waitFor(() => expect(value).toHaveTextContent('8'));

    await userEvent.clear(input);
    await userEvent.type(input, '42');
    await userEvent.tab();
    await waitFor(() => expect(value).toHaveTextContent('10'));

    await expect(canvas.getByRole('spinbutton', { name: 'Price' })).toHaveValue('$1,250.00');
    await expect(within(byTestId(md, 'bare-md')).queryByRole('button')).toBeNull();
    await expect(canvas.getByRole('spinbutton', { name: 'Locked' })).toBeDisabled();
    await expect(getComputedStyle(byTestId(md, 'disabled-md')).opacity).toBe('0.5');
  },
};

const VariantsStory = ({ size }: SizeArgs) => {
  const [value, setValue] = useState('40');
  return (
    <>
      <Field.Root>
        <Field.Label>Split</Field.Label>
        <NumberInput defaultValue='5' stepper='split' data-testid={`split-${size}`} />
      </Field.Root>
      <Field.Root>
        <Field.Label>Aligned</Field.Label>
        <NumberInput defaultValue='1250' align='end' stepper='split' data-testid={`aligned-${size}`} />
      </Field.Root>
      <Field.Root>
        <Field.Label>Hover right-aligned</Field.Label>
        <NumberInput defaultValue='12' align='end' stepperOnHover data-testid={`leading-${size}`} />
      </Field.Root>
      <Field.Root>
        <Field.Label>Hover left-aligned</Field.Label>
        <NumberInput defaultValue='3' stepperOnHover data-testid={`hover-${size}`} />
      </Field.Root>
      <Field.Root>
        <Field.Label>Volume</Field.Label>
        <NumberInput
          min={0}
          max={100}
          step={5}
          value={value}
          onValueChange={setValue}
          stepper={false}
          slider
          align='end'
          data-testid={`slider-${size}`}
        />
        <Field.HelperText>
          <output data-testid={`slider-${size}-value`}>{value}</output>
        </Field.HelperText>
      </Field.Root>
    </>
  );
};

/** Stepper placements (`split`, `start`), hover-revealed steppers, end-aligned figures and the slider button. */
export const Variants: Story = {
  render: VariantsStory,
};

/**
 * `split` puts decrement before the input and increment after it, each inside the row; `align='end'` right-aligns the
 * figures; `stepperOnHover` steppers sit opposite the number and are hidden until the row is hovered or focused; the slider button opens a slider that drives the value.
 */
export const VariantsTest: Story = {
  render: VariantsStory,
  play: async ({ canvasElement }) => {
    const md = sizeRow(canvasElement, 'md');
    const canvas = within(md);

    const split = byTestId(md, 'split-md');
    const splitRect = split.getBoundingClientRect();
    const input = within(split).getByRole('spinbutton');
    const decrement = within(split).getByRole('button', { name: 'Decrement' });
    const increment = within(split).getByRole('button', { name: 'Increment' });
    await expect(decrement.getBoundingClientRect().right).toBeLessThanOrEqual(input.getBoundingClientRect().left);
    await expect(increment.getBoundingClientRect().left).toBeGreaterThanOrEqual(input.getBoundingClientRect().right);
    for (const button of [decrement, increment]) {
      const rect = button.getBoundingClientRect();
      await expect(rect.left).toBeGreaterThanOrEqual(splitRect.left);
      await expect(rect.right).toBeLessThanOrEqual(splitRect.right);
    }
    await userEvent.click(decrement);
    await waitFor(() => expect(input).toHaveValue('4'));
    await userEvent.click(increment);
    await userEvent.click(increment);
    await waitFor(() => expect(input).toHaveValue('6'));

    await expect(getComputedStyle(canvas.getByRole('spinbutton', { name: 'Aligned' })).textAlign).toBe('end');
    await expect(getComputedStyle(canvas.getByRole('spinbutton', { name: 'Split' })).textAlign).not.toBe('end');

    const leading = byTestId(md, 'leading-md');
    const leadingInput = within(leading).getByRole<HTMLInputElement>('spinbutton');
    // Hidden until hovered; focus reveals the pair through the same rule.
    await expect(getComputedStyle(within(leading).getAllByRole('button', { hidden: true })[0]).visibility).toBe(
      'hidden',
    );
    // Clicks before the first digit, which focus overrides.
    await userEvent.pointer({ keys: '[MouseLeft]', target: leadingInput, offset: 0 });
    const leadingIncrement = within(leading).getByRole('button', { name: 'Increment' });
    await expect(leadingIncrement.getBoundingClientRect().right).toBeLessThanOrEqual(
      leadingInput.getBoundingClientRect().left,
    );
    await expect(
      within(leading).getByRole('button', { name: 'Decrement' }).getBoundingClientRect().left,
    ).toBeGreaterThanOrEqual(leading.getBoundingClientRect().left);
    await expect(getComputedStyle(leadingInput).textAlign).toBe('end');
    // Focus puts the caret after the last digit.
    await waitFor(() => expect(leadingInput.selectionStart).toBe(leadingInput.value.length));
    await userEvent.click(leadingIncrement);
    await waitFor(() => expect(leadingInput).toHaveValue('13'));

    const hover = byTestId(md, 'hover-md');
    // Hidden buttons have no accessible name, so take the pair by position.
    const hoverButtons = within(hover).getAllByRole('button', { hidden: true });
    await expect(hoverButtons).toHaveLength(2);
    for (const button of hoverButtons) {
      await expect(getComputedStyle(button).visibility).toBe('hidden');
    }
    // Synthetic pointer events cannot set CSS `:hover`; focus reveals the pair through the same rule.
    await userEvent.click(within(hover).getByRole('spinbutton'));
    await waitFor(() => expect(within(hover).getByRole('button', { name: 'Increment' })).toBeVisible());
    await expect(
      within(hover).getByRole('button', { name: 'Decrement' }).getBoundingClientRect().left,
    ).toBeGreaterThanOrEqual(within(hover).getByRole('spinbutton').getBoundingClientRect().right);
    await userEvent.click(within(hover).getByRole('button', { name: 'Increment' }));
    await waitFor(() => expect(canvas.getByRole('spinbutton', { name: 'Hover left-aligned' })).toHaveValue('4'));

    const sliderRow = byTestId(md, 'slider-md');
    // A trailing slider button takes the same end cell as a trailing stepper, so end-aligned figures line up.
    await expect(within(sliderRow).getByRole('spinbutton').getBoundingClientRect().right).toBeCloseTo(
      canvas.getByRole('spinbutton', { name: 'Aligned' }).getBoundingClientRect().right,
      0,
    );
    await expect(within(sliderRow).queryByRole('button', { name: 'Increment' })).toBeNull();
    await userEvent.click(within(sliderRow).getByRole('button', { name: 'Adjust' }));
    const thumb = await within(canvasElement.ownerDocument.body).findByRole('slider', { name: 'Adjust' });
    await expect(thumb).toHaveAttribute('aria-valuenow', '40');
    thumb.focus();
    await userEvent.keyboard('{ArrowRight}{ArrowRight}');
    await waitFor(() => expect(byTestId(md, 'slider-md-value')).toHaveTextContent('50'));
    await userEvent.keyboard('{Escape}');
  },
};

const TypingStory = () => {
  const [value, setValue] = useState('');
  return (
    <Field.Root>
      <Field.Label>Width</Field.Label>
      <NumberInput value={value} onValueChange={setValue} data-testid='typing' />
    </Field.Root>
  );
};

/**
 * Test:
 * 1. Digits typed faster than a frame land in order: a value written back for an earlier key never moves the caret.
 */
export const TypingTest: Story = {
  render: TypingStory,
  play: async ({ canvasElement }) => {
    const input = within(canvasElement).getByRole('spinbutton', { name: 'Width' });
    for (const text of ['240', '1357', '98', '4096', '777', '31415', '205', '6420', '8642', '13579']) {
      await userEvent.clear(input);
      await userEvent.type(input, text);
      await expect(input).toHaveValue(text);
    }
  },
};

/** Holds each typed value until `Echo` is pressed, as a parent that renders slower than the person types. */
const LateEchoStory = () => {
  const [value, setValue] = useState('');
  const typed = useRef<string[]>([]);
  return (
    <>
      <Field.Root>
        <Field.Label>Width</Field.Label>
        <NumberInput value={value} onValueChange={(next) => typed.current.push(next)} />
      </Field.Root>
      <Button label='Echo' onClick={() => setValue(typed.current.shift() ?? value)} />
      <Button label='Reset' onClick={() => setValue('7')} />
    </>
  );
};

/**
 * Test:
 * 1. A value the parent gives back for an earlier key leaves the later digits and the caret alone.
 * 2. A value the parent sets itself still replaces the text.
 */
export const LateEchoTest: Story = {
  render: LateEchoStory,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole<HTMLInputElement>('spinbutton', { name: 'Width' });
    const echo = async (value: string) => {
      // Not a pointer press, which would blur the input.
      canvas.getByRole('button', { name: 'Echo' }).click();
      await waitFor(() => expect(input).toHaveAttribute('aria-valuenow', value));
      // The machine writes the text back a frame after the effect that follows the render.
      await nextFrame();
      await nextFrame();
    };

    await userEvent.type(input, '64');
    await echo('6');
    await expect(input).toHaveValue('64');
    await userEvent.keyboard('2');
    await echo('64');
    await userEvent.keyboard('0');
    await echo('642');
    await echo('6420');
    await expect(input).toHaveValue('6420');
    await expect(input.selectionStart).toBe(4);

    canvas.getByRole('button', { name: 'Reset' }).click();
    await waitFor(() => expect(input).toHaveValue('7'));
  },
};

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));
