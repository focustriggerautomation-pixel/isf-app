import fs from 'node:fs';
import path from 'node:path';

const bundleDir = process.argv[2] || 'apps/mobile/.bundle-check';
const files = [];

function walk(dir) {
  if (!fs.existsSync(dir)) return;
  for (const item of fs.readdirSync(dir)) {
    const full = path.join(dir, item);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) {
      walk(full);
    } else {
      files.push(full);
    }
  }
}

walk(bundleDir);

console.log(`Auditing ${files.length} release bundle files in ${bundleDir}...`);

const prohibitedPatterns = [
  { name: 'Supabase Service Role Key Indicator', regex: /service_role/i },
  { name: 'Reviewer Test Password', regex: /Jathara@2026/ },
  { name: 'Admin Master Key Pattern', regex: /SUPABASE_SERVICE_ROLE_KEY/ },
  { name: 'Unsafe Test Domain', regex: /demo\.isf\.local/ },
];

let violations = 0;

for (const file of files) {
  if (file.endsWith('.ttf') || file.endsWith('.png') || file.endsWith('.jpg')) {
    continue; // binary font/image assets
  }
  const content = fs.readFileSync(file);
  // Scan text or binary string representations
  for (const pattern of prohibitedPatterns) {
    if (pattern.regex.test(content.toString('utf-8')) || pattern.regex.test(content.toString('latin1'))) {
      console.error(`[VIOLATION] Found ${pattern.name} in ${file}`);
      violations++;
    }
  }
}

if (violations > 0) {
  console.error(`Audit failed with ${violations} prohibited pattern matches!`);
  process.exit(1);
} else {
  console.log(`[PASS] Bundle audit clean! No service-role keys, reviewer passwords, or sensitive test markers found.`);
  process.exit(0);
}
