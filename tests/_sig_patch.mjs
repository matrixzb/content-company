// One-shot patch: add the D17 double key at existing test CALL SITES only.
// It never touches assertions. Delete after use.
import fs from 'node:fs';

const FILES = [
  'dispatch-claim', 'video-segment-ledger', 'metric-ledger', 'seats-release',
  'panel-payload-contract', 'handoff-completion-signal', 'reserved-names',
  'write-boundary', 'gscript-gate', 'publish-compliance-gate', 'video-shots-ready-gate',
].map((n) => `tests/${n}.test.js`);

const TOOL_RE = /\bcall\('(company_assign|company_record_video|company_record_metric)',\s*\{/g;
const ROUTE_RE = /\bpost\('(\/api\/content-company\/(?:dispatch\/claim|dispatch\/resolve|seats\/release|gates\/approve))',\s*\{/g;

for (const file of FILES) {
  let src = fs.readFileSync(file, 'utf8');
  const before = src;
  // 1. make sure SIG is imported from the shared helper
  if (!/\bSIG\b[,}]/.test(src.split('\n').filter((l) => l.startsWith('import')).join('\n'))) {
    src = src.replace(/import \{([^}]*)\} from '\.\/helpers\/fake-ctx\.js';/,
      (m, names) => `import {${names}, SIG} from './helpers/fake-ctx.js';`);
  }
  // 2. spread the double key into every gated call site's args literal
  src = src.replace(TOOL_RE, (m) => `${m} ...SIG,`);
  src = src.replace(ROUTE_RE, (m) => `${m} ...SIG,`);
  if (src !== before) {
    fs.writeFileSync(file, src);
    console.log('patched', file);
  } else {
    console.log('NO CHANGE', file);
  }
}
