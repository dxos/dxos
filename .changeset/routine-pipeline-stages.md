---
'@dxos/extractor-lib': minor
'@dxos/plugin-script': minor
---

A pipeline the assistant builds can now save the people the user corresponds with as contacts, summarize each conversation with them, draft a reply to each question they wait on, write a research document for each of their companies from the mail with it, and keep each company on a sales-funnel kanban. The Inbox and CRM skills hold a resource for each stage, `crm.researchOrganization` takes researched sections to write into the document, and `@dxos/extractor-lib` exports the correspondent rules and the summary, reply and organization-profile prompts. Opening an organization or person from CRM's Organizations or People list now opens its record instead of stopping on "Loading...".
