import type { FieldDescriptor } from './classifier.js';

export interface DemoField extends FieldDescriptor {
  privateByDesign: boolean;
  editable: boolean;
}

export const demoFields: readonly DemoField[] = [
  { id: 'requester', label: 'Requester', role: 'textbox', inputType: 'text', privateByDesign: true, editable: false },
  { id: 'reply', label: 'Reply address', role: 'textbox', inputType: 'email', privateByDesign: true, editable: false },
  { id: 'reference', label: 'Customer reference', role: 'textbox', inputType: 'text', privateByDesign: true, editable: false },
  { id: 'subject', label: 'Issue summary', role: 'textbox', inputType: 'text', privateByDesign: false, editable: true },
  { id: 'priority', label: 'Priority', role: 'combobox', inputType: 'select', privateByDesign: false, editable: true },
];

export const demoHtml = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Veil MCP — Synthetic support request</title>
<style>
body{font:16px/1.5 system-ui,sans-serif;background:#f4f6f8;color:#142333;margin:0;padding:48px}
main{max-width:600px;margin:auto;background:white;padding:32px;border:1px solid #d5dce3;border-radius:12px}
h1{font-size:26px;margin:0 0 6px} p{color:#4b5b68;margin:0 0 22px} label{display:block;font-weight:600;margin:14px 0 4px}
input,select{width:100%;box-sizing:border-box;font:inherit;border:1px solid #acb9c4;padding:9px;border-radius:5px}
input[readonly]{background:#f2f4f6}button{font:inherit;background:#176448;color:white;border:0;border-radius:5px;padding:10px 16px;margin-top:22px;cursor:pointer}
#status{margin-top:16px;color:#176448;min-height:24px}
</style></head><body><main>
<h1>Internal support request</h1>
<p>Synthetic local demo. Saved drafts stay in this browser page.</p>
<label for="requester">Requester</label><input id="requester" data-testid="requester" readonly value="Alex Example">
<label for="reply">Reply address</label><input id="reply" data-testid="reply" type="email" readonly value="alex@example.invalid">
<label for="reference">Customer reference</label><input id="reference" data-testid="reference" readonly value="DEMO-CUST-8472">
<label for="subject">Issue summary</label><input id="subject" data-testid="subject" value="Printer setup assistance">
<label for="priority">Priority</label><select id="priority" data-testid="priority"><option value="normal">Normal</option><option value="urgent">Urgent</option></select>
<button type="button" data-testid="save-draft">Save draft locally</button>
<div id="status" role="status" data-testid="status"></div>
</main><script>
document.querySelector('[data-testid="save-draft"]').addEventListener('click', () => {
  document.getElementById('status').textContent = 'Draft saved locally.';
});
</script></body></html>`;
