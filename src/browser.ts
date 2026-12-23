import { randomUUID } from 'node:crypto';
import { chromium, type Browser, type Page } from 'playwright';
import { type Category, type Classifier, type FieldDescriptor, validateClassification } from './classifier.js';
import { demoFields, demoHtml } from './fixture.js';

interface Target {
  id: string;
  kind: 'fill' | 'select' | 'click' | 'read';
  label: string;
  originalValue?: string;
}

interface Snapshot {
  id: string;
  targets: Map<string, Target>;
}

export class VeilBrowser {
  private browser?: Browser;
  private page?: Page;
  private snapshot?: Snapshot;
  private classification?: { key: string; values: Map<string, Category> };

  constructor(private readonly classifier: Classifier, private readonly headless = process.env.VEIL_HEADLESS === '1') {}

  async openDemo(): Promise<void> {
    await this.close();
    this.browser = await chromium.launch({ channel: 'chrome', headless: this.headless });
    this.page = await this.browser.newPage();
    // No external web content is loaded in the first prototype.
    await this.page.route('**/*', route => route.abort());
    await this.page.setContent(demoHtml);
  }

  async close(): Promise<void> {
    this.snapshot = undefined;
    this.classification = undefined;
    this.page = undefined;
    const browser = this.browser;
    this.browser = undefined;
    if (browser) await browser.close();
  }

  private requireDemo(): Page {
    const page = this.page;
    if (!page || page.isClosed() || page.url() !== 'about:blank') {
      this.snapshot = undefined;
      throw new Error('Open the bundled synthetic demo first.');
    }
    return page;
  }

  async observe() {
    const page = this.requireDemo();
    this.snapshot = undefined;
    const descriptors: FieldDescriptor[] = [];
    for (const field of demoFields) {
      const label = await page.locator(`label[for="${field.id}"]`).innerText();
      const control = page.getByTestId(field.id);
      if (label !== field.label || !(await control.isVisible())) throw new Error('Demo structure changed.');
      descriptors.push({ id: field.id, label, role: field.role, inputType: field.inputType });
    }

    const key = JSON.stringify(descriptors);
    let classifierStatus: 'ok' | 'degraded' = 'ok';
    let classifications: Map<string, Category>;
    try {
      if (this.classification?.key === key) classifications = this.classification.values;
      else {
        classifications = validateClassification(await this.classifier.classify(descriptors), descriptors);
        this.classification = { key, values: classifications };
      }
    } catch {
      classifierStatus = 'degraded';
      classifications = new Map(descriptors.map(field => [field.id, 'private']));
    }

    const id = randomUUID();
    const targets = new Map<string, Target>();
    const elements = [];
    const categoryCounts = new Map<Category, number>();
    for (const [index, field] of demoFields.entries()) {
      const ref = `e${index + 1}`;
      let category = classifications.get(field.id) ?? 'private';
      if (field.privateByDesign && category === 'public') category = 'private';
      const control = page.getByTestId(field.id);
      const value = await control.inputValue();
      const editable = field.editable && category === 'public' && await control.isEditable();
      let displayValue: string;
      if (category !== 'public') {
        const next = (categoryCounts.get(category) ?? 0) + 1;
        categoryCounts.set(category, next);
        displayValue = value ? `[${category.toUpperCase()}_${next}]` : '';
      } else {
        // Free-form values are not copied to the agent; enum choices are safe in this fixture.
        displayValue = field.role === 'combobox' ? value : value ? '[TEXT_PRESENT]' : '';
      }
      const kind = editable ? (field.role === 'combobox' ? 'select' : 'fill') : 'read';
      targets.set(ref, { id: field.id, kind, label: field.label, originalValue: value });
      elements.push({ ref, role: field.role, label: field.label, category, displayValue, actions: editable ? [kind] : [] });
    }

    const saveRef = `e${demoFields.length + 1}`;
    targets.set(saveRef, { id: 'save-draft', kind: 'click', label: 'Save draft locally' });
    const status = await page.getByTestId('status').innerText();
    this.snapshot = { id, targets };

    return {
      snapshotId: id,
      context: {
        title: await page.title(),
        purpose: 'Internal support request (synthetic test fixture)',
        origin: 'bundled://veil-mcp/demo',
        effects: 'Draft data remains in this isolated browser page; no external submission.',
      },
      classifier: { name: this.classifier.name, status: classifierStatus },
      elements: [...elements, { ref: saveRef, role: 'button', label: 'Save draft locally', actions: ['click'] }],
      status,
    };
  }

  async act(snapshotId: string, ref: string, operation: 'fill' | 'select' | 'click', value?: string): Promise<void> {
    const page = this.requireDemo();
    const snapshot = this.snapshot;
    if (!snapshot || snapshot.id !== snapshotId) throw new Error('Stale snapshot. Observe again.');
    const target = snapshot.targets.get(ref);
    if (!target || target.kind !== operation) throw new Error('Operation is not authorized for this reference.');
    const control = page.getByTestId(target.id);
    if (!(await control.isVisible()) || !(await control.isEnabled())) throw new Error('Element is unavailable.');
    if (operation !== 'click' && await control.inputValue() !== target.originalValue) {
      this.snapshot = undefined;
      throw new Error('Element state changed. Observe again.');
    }
    if (operation === 'click' && await control.innerText() !== target.label) {
      this.snapshot = undefined;
      throw new Error('Button identity changed. Observe again.');
    }
    this.snapshot = undefined;
    switch (operation) {
      case 'fill':
        if (typeof value !== 'string' || value.length > 200) throw new Error('Enter at most 200 characters.');
        await control.fill(value);
        break;
      case 'select':
        if (value !== 'normal' && value !== 'urgent') throw new Error('Unknown priority.');
        await control.selectOption(value);
        break;
      case 'click':
        await control.click();
    }
  }
}
