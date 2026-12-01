//
// Copyright 2023 DXOS.org
//

import * as Operation from '@dxos/compute/Operation';
import { Type } from '@dxos/echo';
import { translations as queryTranslations } from '@dxos/react-ui-query/translations';
import type * as Theme from '@dxos/react-ui/Theme';

import { Notebook } from '#types';

import { ScriptNamespace } from './namespace.ts';

export const translations = [
  ...queryTranslations,
  {
    'en-US': {
      // Stored operations are labelled as scripts, since a script is the one a user creates and opens.
      [Type.getTypename(Operation.Definition)]: {
        'typename.label': 'Script',
        'typename.label_zero': 'Scripts',
        'typename.label_one': 'Script',
        'typename.label_other': 'Scripts',
        'object-name.placeholder': 'New script',
        'add-object.label': 'Add script',
        'rename-object.label': 'Rename script',
        'delete-object.label': 'Delete script',
        'object-deleted.label': 'Script deleted',
      },
      [Type.getTypename(Notebook.Notebook)]: {
        'typename.label': 'Notebook',
        'typename.label_zero': 'Notebooks',
        'typename.label_one': 'Notebook',
        'typename.label_other': 'Notebooks',
        'object-name.placeholder': 'New notebook',
        'add-object.label': 'Add notebook',
        'rename-object.label': 'Rename notebook',
        'delete-object.label': 'Delete notebook',
        'object-deleted.label': 'Notebook deleted',
      },
      [ScriptNamespace.key]: {
        'plugin.name': 'Scripts',
        'description.label': 'Description',
        'description.placeholder': 'Enter description',
        'binding.placeholder': 'Function name',
        'function-request.placeholder': 'Function request',
        'deploy.label': 'Deploy',
        'run-once.label': 'Run once',
        'run-output.label': 'Output',
        'run-failed.label': 'Failed',
        'run-no-output.label': 'The script printed and returned nothing.',
        'run-clear.label': 'Clear output',
        'deployed.label': 'Current version of the script is deployed',
        'upload-failed.label': 'Upload failed',
        'copy-link.label': 'Copy function link',
        'format.label': 'Format',
        'toggle-details.label': 'Toggle details panel',
        'authenticate-action.label': 'Authenticate functions service',
        'authenticate-action.description':
          'Sign in to the remote functions service to enable script deployment and execution.',
        'authenticate-button.label': 'Authenticate',
        'name.label': 'Name',
        'remote-function-settings.heading': 'Remote Function',
        'function-url.label': 'Invocation URL',
        'function-binding.label': 'Function binding',
        'function-binding.placeholder': 'Enter binding name (e.g., NAME)',
        'script-publish-settings.label': 'Publishing',
        'script-publish-settings.description': 'Scripts can be shared publicly as Github gists.',
        'no-github-token.label': 'This space has no GitHub access token available.',
        'open-token-manager.label': 'Open Token Manager',
        'publish.label': 'Publish',
        'skill-editor.label': 'Skill',
        'skill-editor.description': 'Create a skill that exposes this script as a tool.',
        'skill-instructions.label': 'Instructions',
        'skill-instructions.placeholder': 'Describe how this tool should be used.',
        'create-skill.label': 'Create skill',
        'update-skill.label': 'Update skill',
        'function-panel.label': 'Debug Function',
        'script-test.label': 'Test',
        'script-logs.label': 'Logs',
        'script-properties.label': 'Properties',
        'compute.label': 'Compute',

        'deployment-dialog.title': 'Default Scripts',
        'deployment-dialog-scripts-found.message': 'Script templates:',
        'deployment-dialog-deploy-functions-button.label_one': 'Create and deploy script',
        'deployment-dialog-deploy-functions-button.label_other': 'Create and deploy scripts',
        'deployment-dialog-deploy-functions-pending-button.label_one': 'Deploying script',
        'deployment-dialog-deploy-functions-pending-button.label_other': 'Deploying scripts',
        'deployment-dialog-skip-button.label': 'Skip',

        'script-deployment-toast.label_one': 'Script deployed',
        'script-deployment-toast.label_other': 'Scripts deployed',
        'script-deployment-toast.description_one': 'Your script has been deployed successfully.',
        'script-deployment-toast.description_other': 'Your scripts have been deployed successfully.',
        'script-deployment-toast-close.label_one': 'Close',
        'script-deployment-toast-close.label_other': 'Close',
        'script-deployment-error-toast.label_one': 'Script deployment failed',
        'script-deployment-error-toast.label_other': 'Scripts deployment failed',
        'script-deployment-error-toast.description_one': 'There was an error deploying your script.',
        'script-deployment-error-toast.description_other': 'There was an error deploying your scripts.',
        'script-deployment-error-toast-close.label_one': 'Close',
        'script-deployment-error-toast-close.label_other': 'Close',

        'notebook-cell.placeholder': 'Enter script',
        'notebook-cell-delete.label': 'Delete cell',
        'notebook-cell-prompt-run.label': 'Run',
        'notebook-cell-insert-markdown.label': 'Insert Markdown',
        'notebook-cell-insert-script.label': 'Insert Script',
        'notebook-cell-insert-prompt.label': 'Insert Prompt',
        'notebook-cell-insert-query.label': 'Insert Query',
        'notebook-markdown.placeholder': 'Enter Markdown',
        'notebook-prompt.placeholder': 'Enter prompt',
        'notebook-cell-insert.label': 'Insert cell',
      },
    },
  },
] as const satisfies Theme.Resource[];
