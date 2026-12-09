//
// Copyright 2026 DXOS.org
//

import { LogLevel, LogProcessorType, log } from '@dxos/log';

// The thread shares the command's stdout, which under `dx mcp serve` carries the MCP protocol; what the code
// prints or fails with reaches the host over the sandbox's own channel.
log.config({ filter: LogLevel.ERROR, processor: LogProcessorType.NOOP });

// Imported after the logger is configured, since the entry starts the sandbox as it loads. A file of the CLI's own
// because a compiled binary can only start a thread from a file it embeds.
await import('@dxos/agent-code-mode/worker-entry');
