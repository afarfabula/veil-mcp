import { stdin } from 'node:process';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const inputSchema = z.object({ title: z.string().max(300), url: z.string().max(4096), axText: z.string().max(200_000) }).strict();
let input = '';
stdin.setEncoding('utf8');
for await (const chunk of stdin) {
  input += chunk;
  if (input.length > 210_000) throw new Error('Audit JSON exceeds the input limit.');
}
const snapshot = inputSchema.parse(JSON.parse(input));
const client = new Client({ name: 'veil-browser-audit-cli', version: '0.2.0' });
const transport = new StdioClientTransport({
  command: process.execPath,
  args: [fileURLToPath(new URL('./server.js', import.meta.url))],
  env: Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)),
});
try {
  await client.connect(transport);
  const response = await client.callTool({ name: 'audit_browser_snapshot', arguments: snapshot });
  if (!Array.isArray(response.content)) throw new Error('Unexpected MCP response.');
  const message = response.content[0];
  if (message?.type !== 'text' || typeof message.text !== 'string') throw new Error('Missing audit result.');
  if (response.isError) throw new Error(message.text);
  console.log(message.text);
} finally {
  await client.close();
}
