import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const { outputFiles } = await build({
  stdin: {
    resolveDir: root,
    contents: `
      export * from './src/core/transfer';
      export * from './src/core/inquiry';
      export * from './src/core/services';
      export * from './src/config/contactChannels';
    `
  },
  bundle: true, format: 'esm', platform: 'node', write: false
});
const { approvedContactLinks, createPreviewServices, estimate, validateInquiry, validateTransfer } =
  await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));

const choice = { from: 'SN', to: 'IN', send: 'XOF', receive: 'INR', amount: 101 };
const record = { ...choice, approved: true, rate: 0.005, fee: 1.5, commission: 0.5 };

test('rounds payout and each charge independently and sums the displayed principal and fees', () => {
  assert.deepEqual(estimate([record], choice), {
    status: 'available',
    quote: { amount: 101, rate: 0.005, fee: 2, commission: 1, received: 0.51, total: 104 }
  });
  const reverse = { from: 'IN', to: 'SN', send: 'INR', receive: 'XOF', amount: 1.01 };
  assert.deepEqual(estimate([{ ...reverse, approved: true, rate: 50, fee: 0.015, commission: 0.005 }], reverse), {
    status: 'available',
    quote: { amount: 1.01, rate: 50, fee: 0.02, commission: 0.01, received: 51, total: 1.04 }
  });
});

test('estimates use approved matching records only and reject unsuitable input', () => {
  assert.deepEqual(estimate([], choice), { status: 'unavailable' });
  assert.deepEqual(estimate([{ ...record, approved: false }], choice), { status: 'unavailable' });
  assert.deepEqual(estimate([record], { ...choice, amount: 101.5 }), { status: 'unavailable' });
  assert.deepEqual(estimate([record], { ...choice, receive: 'CNY' }), { status: 'unavailable' });
  assert.deepEqual(estimate([record], { ...choice, to: 'SN' }), { status: 'same-country' });
});

test('transfer input accepts both decimal separators and restricts precision by currency', () => {
  const base = { from: 'IN', to: 'SN', send: 'INR', receive: 'XOF' };
  for (const amount of ['12,30', '12.30']) {
    assert.deepEqual(validateTransfer({ ...base, amount }).selection, { ...base, amount: 12.3 });
  }
  assert.equal(validateTransfer({ ...base, amount: '  ' }).errors.amount, 'required');
  assert.equal(validateTransfer({ ...base, amount: '0,00' }).errors.amount, 'amountInvalid');
  assert.equal(validateTransfer({ ...base, amount: '12,301' }).errors.amount, 'amountPrecision');
  assert.equal(validateTransfer({ ...base, amount: '99999999999999999999999' }).errors.amount, 'amountRange');
});

test('inquiries reject whitespace and malformed addresses and trim valid input', () => {
  const body = { name: '   ', email: 'hello@wrong..test', subject: ' ', message: '   ' };
  assert.deepEqual(validateInquiry('contact', body).errors, {
    name: 'required', email: 'emailInvalid', subject: 'required', message: 'required'
  });
  assert.deepEqual(validateInquiry('consultation', {
    name: ' Test ', email: ' edit+test@example.test ', subject: '', message: ' Example '
  }).inquiry, { kind: 'consultation', name: 'Test', email: 'edit+test@example.test', message: 'Example' });
  assert.equal(validateInquiry('contact', { ...body, message: 'x'.repeat(2001) }).errors.message, 'tooLong');
  assert.equal(validateInquiry('contact', { ...body, email: '<name>@example.test' }).errors.email, 'emailInvalid');
});

test('the current preview cannot transmit and contact links require individual approval', async () => {
  const preview = createPreviewServices([]);
  assert.equal(preview.inquiryAvailable, false);
  assert.deepEqual(await preview.submitInquiry({ kind: 'consultation', name: 'Test', email: 'example@example.test', message: 'Fixture' }),
    { status: 'unavailable' });
  assert.deepEqual(approvedContactLinks(), { phone: undefined, whatsapp: undefined });
  assert.deepEqual(approvedContactLinks({
    phone: { approved: true, number: '+12025550104' },
    whatsapp: { approved: false, number: '+12025550104' }
  }), { phone: { number: '+12025550104', href: 'tel:+12025550104' }, whatsapp: undefined });
  assert.deepEqual(approvedContactLinks({ whatsapp: { approved: true, number: '+12025550104' } }),
    { phone: undefined, whatsapp: { href: 'https://wa.me/12025550104' } });
  assert.equal(approvedContactLinks({ whatsapp: { approved: true, number: 'https://example.test' } }).whatsapp, undefined);
});
