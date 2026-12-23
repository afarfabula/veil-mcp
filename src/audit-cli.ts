import { stdin } from 'node:process';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const inputSchema = z.object({ title: z.string().max(300), url: z.string().max(4096), axText: z.string().max(200_000), sampleSize: z.number().int().min(1).max(12).optional() }).strict();
let input = '';
stdin.setEncoding('utf8');
for await (const chunk of stdin) {
  input += chunk;
  if (input.length > 210_000) throw new Error('Audit JSON exceeds the input limit.');
}
const snapshot = inputSchema.parse(JSON.parse(input));
const reviewMode = process.argv[2] === 'review';
const client = new Client({ name: 'veil-browser-snapshot-cli', version: '0.3.0' });
const transport = new StdioClientTransport({
  command: process.execPath,
  args: [fileURLToPath(new URL('./server.js', import.meta.url))],
  env: Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)),
});
try {
  await client.connect(transport);
  const response = await client.callTool({ name: reviewMode ? 'review_completed_snapshot' : 'audit_browser_snapshot', arguments: snapshot }, undefined, { timeout: 150_000 });
  if (!Array.isArray(response.content)) throw new Error('Unexpected MCP response.');
  const message = response.content[0];
  if (message?.type !== 'text' || typeof message.text !== 'string') throw new Error('Missing audit result.');
  if (response.isError) throw new Error(message.text);
  console.log(message.text);
} finally {
  await client.close();
}
