import { performance } from 'node:perf_hooks';
import { type Category, type Classifier, type FieldDescriptor, validateClassification } from './classifier.js';

export interface BrowserSnapshot {
  title: string;
  url: string;
  axText: string;
}

interface Candidate {
  value: string;
  label: string;
  category: Category;
}

// Capture only narrow identity patterns. The full snapshot stays local and is never sent to the model.
function identityCandidates(snapshot: string): Candidate[] {
  const candidates: Candidate[] = [];
  const seen = new Set<string>();
  function add(value: string | undefined, label: string, category: Category) {
    if (!value || candidates.length >= 32) return;
    const key = `${category}:${value}`;
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push({ value, label, category });
  }

  // Account greetings on some Chinese portals use 姓名(学号).
  for (const match of snapshot.matchAll(/(?:^|\s)([\p{Script=Han}·]{2,8})[（(]\s*(\d{8,18})\s*[）)]/gmu)) {
    add(match[1], 'Account display name', 'person');
    add(match[2], 'Student enrollment number', 'identifier');
  }
  for (const match of snapshot.matchAll(/(?:指导老师|导师)\s*[:：]\s*(?:\d+\s+link Description:\s*)?([\p{Script=Han}·]{2,8})[（(]\s*(\d{6,18})\s*[）)]/gmu)) {
    add(match[1], 'Instructor display name', 'person');
    add(match[2], 'Instructor or staff identifier', 'identifier');
  }
  for (const match of snapshot.matchAll(/(?:姓名|联系人)\s*[:：]\s*([\p{Script=Han}·]{2,8})(?=\s|$|[，,；;])/gmu)) {
    add(match[1], 'Personal name', 'person');
  }
  for (const match of snapshot.matchAll(/(?:学号|工号|学生编号)\s*[:：]\s*(\d{6,18})(?!\d)/gmu)) {
    add(match[1], 'Student or staff identifier', 'identifier');
  }
  for (const match of snapshot.matchAll(/(?:邮箱|电子邮件|Email)\s*[:：]\s*([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/gimu)) {
    add(match[1], 'Email address', 'email');
  }
  for (const match of snapshot.matchAll(/(?:手机号|手机号码|联系电话|Phone)\s*[:：]\s*(1[3-9]\d{9})(?!\d)/gimu)) {
    add(match[1], 'Telephone number', 'phone');
  }
  return candidates;
}

export async function auditBrowserSnapshot(snapshot: BrowserSnapshot, classifier: Classifier) {
  const started = performance.now();
  const url = new URL(snapshot.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('Expected an HTTP(S) browser page.');
  if (snapshot.axText.length > 200_000 || snapshot.title.length > 300) throw new Error('Snapshot exceeds the audit input limit.');

  // A completed-results or account view is appropriate for privacy audit.
  if (url.searchParams.get('cmd') === 'dati' || /(?:正在进行.{0,30}考试.{0,20}剩余时间|提交答卷)/u.test(snapshot.axText)) {
    throw new Error('Use an account or completed-results page for this privacy audit.');
  }

  const candidates = identityCandidates(snapshot.axText);
  const descriptors: FieldDescriptor[] = candidates.map((candidate, index) => ({
    id: `identity${index + 1}`,
    label: candidate.label,
    role: 'textbox',
    inputType: 'text',
  }));
  let modelStatus: 'ok' | 'degraded' | 'not_needed' = 'not_needed';
  let modelLatencyMs = 0;
  let labels = new Map<string, Category>();
  if (descriptors.length > 0) {
    const modelStart = performance.now();
    try {
      labels = validateClassification(await classifier.classify(descriptors), descriptors);
      modelStatus = 'ok';
    } catch {
      modelStatus = 'degraded';
    }
    modelLatencyMs = Math.round(performance.now() - modelStart);
  }

  const counts = new Map<Category, number>();
  let agreement = 0;
  const preview = candidates.map((candidate, index) => {
    const suggested = labels.get(`identity${index + 1}`);
    if (suggested === candidate.category) agreement++;
    // Identity-format matches are always protected even if the classifier assigns public.
    const category = candidate.category;
    const count = (counts.get(category) ?? 0) + 1;
    counts.set(category, count);
    return { label: candidate.label, category, placeholder: `[${category.toUpperCase()}_${count}]`, originalLength: [...candidate.value].length };
  });

  // The audit returns identity coverage and model overhead, without exporting arbitrary page content.
  const publicTitle = candidates.reduce((title, candidate) => title.replaceAll(candidate.value, `[${candidate.category.toUpperCase()}]`), snapshot.title);
  return {
    context: { title: publicTitle, origin: url.origin, mode: 'privacy-audit-read-only' },
    source: { type: 'Browser MCP accessibility snapshot', characters: snapshot.axText.length, identityCandidates: candidates.length },
    redaction: { preview, protectedCandidates: candidates.length, modelAgreement: modelStatus === 'ok' ? agreement : null },
    model: { name: classifier.name, status: modelStatus, latencyMs: modelLatencyMs, usage: modelStatus === 'ok' ? classifier.lastUsage ?? null : null },
    totalLatencyMs: Math.round(performance.now() - started),
  };
}
