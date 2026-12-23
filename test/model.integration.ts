import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

test('gpt-6-luna classifies the synthetic form through the MCP server and authorizes local actions', { timeout: 100_000 }, async () => {
  const client = new Client({ name: 'veil-integration-test', version: '0.1.0' });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ['dist/src/server.js'],
    env: { ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)), VEIL_HEADLESS: '1' },
  });
  async function call(name: string, args: Record<string, unknown> = {}) {
    const response = await client.callTool({ name, arguments: args });
    const content = response.content;
    if (!Array.isArray(content)) throw new Error('Expected response content.');
    const text = content[0];
    if (text?.type !== 'text' || typeof text.text !== 'string') throw new Error('Expected text response.');
    if (response.isError) throw new Error(text.text);
    return JSON.parse(text.text);
  }
  try {
    await client.connect(transport);
    const available = await client.listTools();
    assert.deepEqual(available.tools.map(tool => tool.name).sort(), ['act', 'audit_browser_snapshot', 'close_demo', 'observe', 'open_demo', 'review_completed_snapshot']);
    await call('open_demo');
    let observation = await call('observe');
    assert.equal(observation.classifier.status, 'ok');
    assert.match(observation.classifier.name, /^codex:gpt-6-luna$/);
    const actual = Object.fromEntries(observation.elements.filter((element: { category?: string }) => element.category).map((element: { label: string; category: string }) => [element.label, element.category]));
    assert.equal(actual.Requester, 'person');
    assert.equal(actual['Reply address'], 'email');
    assert.equal(actual['Customer reference'], 'identifier');
    assert.equal(actual['Issue summary'], 'public');
    assert.equal(actual.Priority, 'public');
    assert.doesNotMatch(JSON.stringify(observation), /Alex Example|alex@example.invalid|DEMO-CUST-8472/);
    await call('act', { snapshotId: observation.snapshotId, ref: 'e4', operation: 'fill', value: 'Replace paper tray' });
    observation = await call('observe');
    await call('act', { snapshotId: observation.snapshotId, ref: 'e5', operation: 'select', value: 'urgent' });
    observation = await call('observe');
    assert.match(JSON.stringify(observation), /"displayValue":"urgent"/);
    await call('act', { snapshotId: observation.snapshotId, ref: 'e6', operation: 'click' });
    observation = await call('observe');
    assert.equal(observation.status, 'Draft saved locally.');
    console.log('Live model: 5/5 classifications correct; 3/3 fixture actions succeeded; no synthetic private values exposed.');
    await call('close_demo');
  } finally {
    await client.close();
  }
});
