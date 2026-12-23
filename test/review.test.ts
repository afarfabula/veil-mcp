import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseCompletedReview, reviewCompletedSnapshot } from '../src/review.js';

const snapshot = {
  title: '课程考试系统 - 查看已完成答卷',
  url: 'https://example.invalid/review?cmd=dajuan_chakan&huihuabh=1234',
  axText: [
    '11 heading 当前位置：首页 > 答卷查看, Value: 2',
    '19 heading 虚构课程考试（练习）, Value: 3',
    '22 text 学号：999999999999 分数：2.0 考试时间：2026-01-01 10:00',
    '25 text 1、 [判断题] 示例题干。 （分值1.0）',
    '26 text 你的答案： 错误',
    '28 text 2、',
    '29 text [单选题]',
    '30 text 选择一个示例词。',
    '31 text （分值1.0）',
    '35 text A. 示例甲',
    '36 text B．示例乙',
    '37 text C、示例丙',
    '38 text 你的答案： C',
  ].join('\n'),
};

test('completed review parser retains provenance and ordered question options', () => {
  const { context, blocks } = parseCompletedReview(snapshot);
  assert.equal(context.completionStatus, 'completed');
  assert.equal(context.assessmentTitle, '虚构课程考试（练习）');
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0]?.expected.kind, 'true_false');
  assert.deepEqual(blocks[1]?.expected.options.map(option => option.label), ['A', 'B', 'C']);
  assert.doesNotMatch(JSON.stringify(blocks), /你的答案|999999999999/);
  assert.throws(() => parseCompletedReview({ ...snapshot, url: 'https://example.invalid/?cmd=dati' }), /completed answer-review/);
  assert.throws(() => parseCompletedReview({ ...snapshot, axText: snapshot.axText + '\n剩余时间：15 分钟' }), /still active/);
});

test('both review models receive completion context, and answer markers are excluded', async () => {
  let runs = 0;
  const { blocks } = parseCompletedReview(snapshot);
  const report = await reviewCompletedSnapshot(snapshot, 2, async (_model, prompt) => {
    runs++;
    assert.match(prompt, /"completionStatus":"completed"/);
    assert.match(prompt, /虚构课程考试/);
    assert.doesNotMatch(prompt, /你的答案|999999999999/);
    if (runs === 1) return { data: { items: blocks.map(block => block.expected) } };
    return { data: { items: [{ number: 1, topic: 'general' }, { number: 2, topic: 'other' }] } };
  });
  assert.equal(runs, 2);
  assert.equal(report.extraction.matched, 2);
  assert.equal(report.extraction.fallbackQuestions, 0);
  assert.equal(report.review.classifiedQuestions, 2);
  assert.doesNotMatch(JSON.stringify(report), /示例甲|你的答案|999999999999/);
});

test('a model-altered question is replaced from the observed source before topic review', async () => {
  const { blocks } = parseCompletedReview(snapshot);
  let runs = 0;
  const report = await reviewCompletedSnapshot(snapshot, 2, async (_model, prompt) => {
    runs++;
    if (runs === 1) return { data: { items: [{ ...blocks[0]?.expected, stem: '错误改写' }, blocks[1]?.expected] } };
    assert.doesNotMatch(prompt, /错误改写/);
    assert.match(prompt, /示例题干/);
    return { data: { items: [{ number: 1, topic: 'general' }, { number: 2, topic: 'other' }] } };
  });
  assert.equal(report.extraction.matched, 1);
  assert.equal(report.extraction.fallbackQuestions, 1);
  assert.equal(report.review.classifiedQuestions, 2);
});
