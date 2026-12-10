# @dxos/ai-openai

OpenAI resolver for @dxos/ai, for calling OpenAI directly rather than through EDGE.

Composer, scripts and functions reach models through EDGE with `EdgeResolver` from `@dxos/ai/protocol`, and need
no provider SDK. Add this package only where a caller must reach the provider without EDGE (spec
`org.dxos.compute.ai-service`, F-4).
