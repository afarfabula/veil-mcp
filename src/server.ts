import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { VeilBrowser } from './browser.js';
import { CodexClassifier } from './classifier.js';
import { auditBrowserSnapshot } from './audit.js';
import { reviewCompletedSnapshot } from './review.js';

const browser = new VeilBrowser(new CodexClassifier());
const server = new McpServer({ name: 'veil-mcp', version: '0.3.0' });

function result(value: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }] };
}

// A single queue keeps snapshots and mutations consistent across simultaneous MCP calls.
let pending = Promise.resolve();
function serial<T>(task: () => Promise<T>): Promise<T> {
  const next = pending.then(task);
  pending = next.then(() => undefined, () => undefined);
  return next;
}

server.registerTool('open_demo', {
  description: 'Open the bundled synthetic support request in an isolated Chrome window.',
  inputSchema: {},
}, () => serial(async () => {
  await browser.openDemo();
  return result({ opened: true, next: 'observe' });
}));

server.registerTool('observe', {
  description: 'Read a privacy-aware snapshot of the synthetic support request, including its purpose and action effects.',
  inputSchema: {},
}, () => serial(async () => result(await browser.observe())));

server.registerTool('act', {
  description: 'Apply an authorized local demo action using a reference from the current snapshot.',
  inputSchema: {
    snapshotId: z.string().uuid(),
    ref: z.string().regex(/^e[1-9][0-9]*$/),
    operation: z.enum(['fill', 'select', 'click']),
    value: z.string().max(200).optional(),
  },
}, input => serial(async () => {
  await browser.act(input.snapshotId, input.ref, input.operation, input.value);
  return result({ applied: true, next: 'observe' });
}));

server.registerTool('close_demo', {
  description: 'Close the isolated local demo browser.',
  inputSchema: {},
}, () => serial(async () => {
  await browser.close();
  return result({ closed: true });
}));

server.registerTool('audit_browser_snapshot', {
  description: 'Read-only privacy audit of a Browser MCP accessibility snapshot from an account or completed-results page. Returns identity redaction previews and model usage.',
  inputSchema: {
    title: z.string().max(300),
    url: z.string().max(4096),
    axText: z.string().max(200_000),
  },
  annotations: { readOnlyHint: true },
}, snapshot => serial(async () => result(await auditBrowserSnapshot(snapshot, new CodexClassifier()))));

server.registerTool('review_completed_snapshot', {
  description: 'Verify the source is a completed assessment review, extract a bounded sample of question structure, and measure two-model post-assessment topic review. Returns counts and model metrics.',
  inputSchema: {
    title: z.string().max(300),
    url: z.string().max(4096),
    axText: z.string().max(200_000),
    sampleSize: z.number().int().min(1).max(12).optional(),
  },
  annotations: { readOnlyHint: true },
}, ({ sampleSize, ...snapshot }) => serial(async () => result(await reviewCompletedSnapshot(snapshot, sampleSize))));

for (const event of ['SIGINT', 'SIGTERM'] as const) {
  process.once(event, () => { void browser.close().finally(() => process.exit(0)); });
}

await server.connect(new StdioServerTransport());
