import assert from 'node:assert/strict';
import { test } from 'node:test';
import { auditBrowserSnapshot } from '../src/audit.js';
import type { Classifier, FieldDescriptor } from '../src/classifier.js';

const snapshot = {
  title: '成绩查询 - 安全教育系统',
  url: 'https://example.invalid/account/results',
  axText: '0 AXWebArea 成绩查询\n  1 text 李示例(999999999999)，欢迎回来\n  2 text 学号：999999999999\n  3 text 已完成：合格',
};

test('an adjacent instructor link is protected along with the account greeting', async () => {
  const supplied = { ...snapshot, axText: '18 text 李示例(999999999999),欢迎登录。指导老师： \n  19 link Description: 王示例(7890123) ;' };
  const classifier: Classifier = {
    name: 'fake-model',
    async classify(fields) {
      assert.equal(fields.length, 4);
      return { fields: fields.map((field, index) => ({ id: field.id, category: index % 2 === 0 ? 'person' : 'identifier' })) };
    },
  };
  const report = await auditBrowserSnapshot(supplied, classifier);
  assert.equal(report.redaction.protectedCandidates, 4);
  assert.equal(report.redaction.modelAgreement, 4);
  assert.doesNotMatch(JSON.stringify(report), /李示例|999999999999|王示例|7890123/);
});

test('read-only Browser MCP audit keeps the page context and does not send PII to the model', async () => {
  const classifier: Classifier = {
    name: 'fake-model',
    lastUsage: { inputTokens: 100, cachedInputTokens: 0, outputTokens: 30 },
    async classify(fields: readonly FieldDescriptor[]) {
      assert.equal(fields.length, 2);
      assert.doesNotMatch(JSON.stringify(fields), /李示例|999999999999|成绩查询|合格/);
      return { fields: fields.map((field, index) => ({ id: field.id, category: index === 0 ? 'person' : 'identifier' })) };
    },
  };
  const report = await auditBrowserSnapshot(snapshot, classifier);
  const json = JSON.stringify(report);
  assert.equal(report.context.title, snapshot.title);
  assert.equal(report.source.identityCandidates, 2);
  assert.equal(report.redaction.protectedCandidates, 2);
  assert.equal(report.redaction.modelAgreement, 2);
  assert.match(json, /\[PERSON_1\]/);
  assert.match(json, /\[IDENTIFIER_1\]/);
  assert.doesNotMatch(json, /李示例|999999999999|已完成：合格/);
  assert.equal(report.model.usage?.inputTokens, 100);
});

test('classification failure preserves identity protection, and timed assessment views are excluded', async () => {
  const classifier: Classifier = { name: 'failure', async classify() { throw new Error('unavailable'); } };
  const report = await auditBrowserSnapshot(snapshot, classifier);
  assert.equal(report.model.status, 'degraded');
  assert.equal(report.redaction.protectedCandidates, 2);
  await assert.rejects(auditBrowserSnapshot({ ...snapshot, url: 'https://example.invalid/?cmd=dati' }, classifier), /completed-results/);
});
