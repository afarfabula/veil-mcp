import assert from 'node:assert/strict';
import { test } from 'node:test';
import { VeilBrowser } from '../src/browser.js';
import { type Classifier, type FieldDescriptor, validateClassification } from '../src/classifier.js';

const expected = new Map([
  ['requester', 'person'], ['reply', 'email'], ['reference', 'identifier'],
  ['subject', 'public'], ['priority', 'public'],
]);

test('the local browser hides values, validates references, and saves a local draft', async () => {
  let calls = 0;
  const classifier: Classifier = {
    name: 'test-classifier',
    async classify(fields: readonly FieldDescriptor[]) {
      calls++;
      assert.equal(JSON.stringify(fields).includes('Alex Example'), false);
      return { fields: fields.map(field => ({ id: field.id, category: expected.get(field.id) })) };
    },
  };
  const browser = new VeilBrowser(classifier, true);
  try {
    await browser.openDemo();
    const first = await browser.observe();
    const json = JSON.stringify(first);
    assert.equal(first.classifier.status, 'ok');
    assert.match(json, /\[PERSON_1\]/);
    assert.match(json, /\[EMAIL_1\]/);
    assert.match(json, /\[IDENTIFIER_1\]/);
    assert.doesNotMatch(json, /Alex Example|alex@example.invalid|DEMO-CUST-8472/);
    assert.match(first.context.purpose, /synthetic/);
    await assert.rejects(browser.act(first.snapshotId, 'e1', 'fill', 'Other'), /not authorized/);
    await browser.act(first.snapshotId, 'e4', 'fill', 'Replace paper tray');
    await assert.rejects(browser.act(first.snapshotId, 'e5', 'select', 'urgent'), /Stale/);

    const next = await browser.observe();
    await browser.act(next.snapshotId, 'e5', 'select', 'urgent');
    const changed = await browser.observe();
    assert.match(JSON.stringify(changed), /"displayValue":"urgent"/);
    assert.doesNotMatch(JSON.stringify(changed), /Replace paper tray/);
    await browser.act(changed.snapshotId, 'e6', 'click');
    const final = await browser.observe();
    assert.equal(final.status, 'Draft saved locally.');
    assert.equal(calls, 1);
  } finally {
    await browser.close();
  }
});

test('an incomplete or manipulated model result fails closed', async () => {
  const fields: FieldDescriptor[] = [{ id: 'subject', label: 'Issue summary', role: 'textbox', inputType: 'text' }];
  assert.throws(() => validateClassification({ fields: [] }, fields), /omitted/);
  assert.throws(() => validateClassification({ fields: [{ id: 'other', category: 'public' }] }, fields), /unknown/);
  const browser = new VeilBrowser({ name: 'unavailable', async classify() { throw new Error('failure'); } }, true);
  try {
    await browser.openDemo();
    const snapshot = await browser.observe();
    assert.equal(snapshot.classifier.status, 'degraded');
    assert.doesNotMatch(JSON.stringify(snapshot), /Alex Example|alex@example.invalid|DEMO-CUST-8472/);
    await assert.rejects(browser.act(snapshot.snapshotId, 'e4', 'fill', 'Hello'), /not authorized/);
  } finally {
    await browser.close();
  }
});
