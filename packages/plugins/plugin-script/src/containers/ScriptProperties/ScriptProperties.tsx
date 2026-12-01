//
// Copyright 2024 DXOS.org
//

import React from 'react';

import type * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { Form } from '@dxos/react-ui-form';

import { Script } from '#types';

import { FunctionBinding } from './FunctionBinding.tsx';
import { FunctionPublishing } from './FunctionPublishing.tsx';
import { SkillEditor } from './SkillEditor.tsx';

export type ScriptPropertiesProps = AppSurface.ObjectPropertiesProps<Script.Script>;

export const ScriptProperties = ({ subject: object }: ScriptPropertiesProps) => {
  return (
    <>
      <Form.FieldSet>
        <FunctionBinding object={object} />
      </Form.FieldSet>
      <Form.FieldSet>
        <SkillEditor object={object} />
      </Form.FieldSet>
      <Form.FieldSet>
        <FunctionPublishing object={object} />
      </Form.FieldSet>
    </>
  );
};

ScriptProperties.displayName = 'ScriptProperties';
