import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultDue, invoiceDates, invoicePeriod} from '../dochazka-app/invoice-calendar.mjs';

test('when invoicing in January, the default is the end of December through the end of January',()=>{
  const jan=new Date(2027,0,9,12);
  assert.equal(invoicePeriod('2027-01',jan),'2026-12');
  assert.equal(invoicePeriod('2027-02',jan),'2026-12');
  assert.deepEqual(invoiceDates(invoicePeriod('2027-01',jan)),{issue:'2026-12-31',due:'2027-01-31'});
});

test('a selected closed report period keeps its own issue and due months',()=>{
  const jan=new Date(2027,0,9,12);
  assert.deepEqual(invoiceDates(invoicePeriod('2026-11',jan)),{issue:'2026-11-30',due:'2026-12-31'});
});

test('uses calendar month ends, including February in leap and common years',()=>{
  assert.deepEqual(invoiceDates('2028-01'),{issue:'2028-01-31',due:'2028-02-29'});
  assert.deepEqual(invoiceDates('2027-01'),{issue:'2027-01-31',due:'2027-02-28'});
  assert.deepEqual(invoiceDates('2028-02'),{issue:'2028-02-29',due:'2028-03-31'});
});

test('an edited issue date suggests the end of the following month, without inventing invalid dates',()=>{
  assert.equal(defaultDue('2026-12-15'),'2027-01-31');
  assert.equal(defaultDue('2027-01-02'),'2027-02-28');
  assert.equal(defaultDue('2027-02-31'),'');
  assert.deepEqual(invoiceDates('2027-13'),{issue:'',due:''});
});
