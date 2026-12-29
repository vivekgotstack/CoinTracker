import assert from 'node:assert/strict'
import test from 'node:test'
import { expenseCsv, money, shift, toPaise } from '../src/ledger.ts'

test('amounts keep paise precision and use Indian grouping', () => {
  assert.equal(toPaise('0.01'), 1)
  assert.equal(toPaise('43.9'), 4390)
  assert.equal(toPaise('999999999.99'), 99999999999)
  assert.equal(money(123456700), '₹12,34,567')
  assert.equal(money(123456709), '₹12,34,567.09')
  for (const invalid of ['0', '-1', '12.345', '1e5', '1000000000', '']) {
    assert.equal(toPaise(invalid), 0)
  }
})

test('month navigation crosses year boundaries', () => {
  assert.equal(shift('2025-01', -1), '2024-12')
  assert.equal(shift('2024-12', 1), '2025-01')
})

test('CSV preserves transaction direction and paise', () => {
  const receipt = {title:'Work', spentOn:'2025-01-02', paise:2505, category:'Services', payment:'Bank', note:'', income:true}
  const csv = expenseCsv([receipt, {...receipt, income:false, category:'Office'}], 'HQ')
  assert.match(csv, /"Income".*"25.05"/)
  assert.match(csv, /"Expense".*"25.05"/)
})

test('CSV exports the full month, quotes fields and guards formulas', () => {
  const rows = Array.from({length: 61}, (_, index) => ({
    title: 'Bill "' + index + '"', spentOn: '2025-01-01', payment: 'UPI', category: 'Food',
    paise: 50, note: '=1+1',
  }))
  const csv = expenseCsv(rows, 'HQ, Delhi')
  assert.equal(csv.split('\r\n').length, 62)
  assert.ok(csv.includes('"HQ, Delhi","Bill ""60"""'))
  assert.ok(csv.endsWith('"0.50","\'=1+1"'))
})
