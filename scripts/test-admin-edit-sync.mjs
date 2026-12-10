import fs from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
const read = p => fs.readFileSync(p, 'utf8');
test('canonical sync does not remount the manager dashboard', () => {
  const route = read('src/pages/AdminModeRoutes.tsx');
  assert.match(route, /const dashboard = <AdminDashboard \/>;/);
  assert.doesNotMatch(route, /syncGeneration|canonical-sync-applied/);
  const patch = read('scripts/patch-sync-runtime-efficiency.mjs');
  assert.doesNotMatch(patch, /setSyncGeneration\(\(value\)/);
  const dashboard = read('src/pages/AdminDashboard.tsx');
  assert.match(dashboard, /onCanonicalData = \(\) => setRemoteRefreshPending\(true\)/);
  assert.equal((dashboard.match(/setViewRevision\(value => value \+ 1\)/g) || []).length, 1);
  assert.match(dashboard, /window\.confirm\(/);
});
test('core views update collections without remounting forms', () => {
  for (const path of ['PaymentManagement','FixedScheduleTab','LessonJournal']) {
    const source = read('src/components/admin/'+path+'.tsx');
    assert.match(source, /addEventListener\('toby:canonical-sync-applied', onCanonicalData\)/);
    assert.match(source, /removeEventListener\('toby:canonical-sync-applied', onCanonicalData\)/);
  }
  const payments = read('src/components/admin/PaymentManagement.tsx');
  assert.match(payments, /\[\.\.\.getOneTimePayments\(\), payment\]/);
  assert.doesNotMatch(payments, /const updatedPayments = \[\.\.\.payments\];/);
  const schedule = read('src/components/admin/FixedScheduleTab.tsx');
  assert.match(schedule, /scheduleFingerprint\(latest.schedule\) !== scheduleFingerprint\(editingTemplate.schedule\)/);
});

test('payment method prebuild patch retains one academic-year helper and uses live collections', () => {
  const payments = read('src/components/admin/PaymentManagement.tsx');
  assert.equal((payments.match(/const getCurrentAcademicBaseYear =/g) || []).length, 1);
  assert.match(payments, /const updatedPayments = getPayments\(\)\.map/);
  const patch = read('scripts/patch-payment-method-ui.mjs');
  assert.match(patch, /source\.includes\('  const getCurrentAcademicBaseYear/);
});
