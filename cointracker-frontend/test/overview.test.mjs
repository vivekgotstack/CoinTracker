import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { runnerImport } from 'vite'

const { module: { Summary, Reports, Expenses } } = await runnerImport('./src/Overview.tsx')
const { module: { EntryForm } } = await runnerImport('./src/Forms.tsx')
const rows = Array.from({length: 51}, (_, i) => ({
  id: String(i), title: 'Meal ' + i, paise: 100, spentOn: '2025-01-01',
  category: 'Food', payment: 'UPI', note: '', revision: 0,
}))
const statement = {
  count: 51, total: 5100, previousTotal: 0, expenses: rows.slice(0, 6),
  categories: {Food: 5100}, payments: {UPI: {paise: 5100, count: 51}},
  daily: [5100, ...Array(30).fill(0)],
}

test('dashboard and payment totals use all expenses, including rows outside the preview', () => {
  const summary = renderToStaticMarkup(createElement(Summary, {statement, month:'2025-01'}))
  const reports = renderToStaticMarkup(createElement(Reports, {statement}))
  assert.ok(summary.includes('₹51'))
  assert.ok(summary.includes('<strong>51</strong>Expenses'))
  assert.ok(reports.includes('51 expenses'))
  assert.ok(reports.includes('₹51'))
})

test('large lists render the first 50 rows with a full count and sum', () => {
  const html = renderToStaticMarkup(createElement(Expenses, {rows, initial:'Food'}))
  assert.ok(html.includes('51 expenses'))
  assert.ok(html.includes('₹51'))
  assert.ok(html.includes('Meal 49'))
  assert.ok(!html.includes('Meal 50'))
  assert.ok(html.includes('Show 1 more'))
})

test('income has its own form, affects net balance and never appears as spending', () => {
  const form = renderToStaticMarkup(createElement(EntryForm, {income:true, month:'2025-01', org:'HQ'}))
  assert.match(form, /Save income/)
  assert.match(form, /Received via/)
  assert.match(form, /Sales/)
  assert.doesNotMatch(form, /Travel/)
  const mixed = {...statement, incomeTotal:2500, incomeCount:1}
  const summary = renderToStaticMarkup(createElement(Summary, {statement:mixed, month:'2025-01'}))
  assert.match(summary, /-₹26/)
  const receipt = {...rows[0], id:'invoice', income:true, category:'Sales', paise:2500}
  const list = renderToStaticMarkup(createElement(Expenses, {rows:[rows[0], receipt], initial:'', incomeEnabled:true}))
  assert.match(list, /Net ₹24/)
  assert.match(list, /\+₹25/)
  assert.match(list, /-₹1/)
})

test('income-only months show receipts and allow export', () => {
  const receipts = {...statement, count:0, total:0, payments:{}, incomeCount:1, incomeTotal:2500,
    incomePayments:{Bank:{count:1, paise:2500}}}
  const html = renderToStaticMarkup(createElement(Reports, {statement:receipts}))
  assert.match(html, /\+₹25/)
  assert.doesNotMatch(html, /disabled/)
})
