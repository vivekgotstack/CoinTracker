import { Banknote, Building2, CarFront, CreditCard, Ellipsis, Landmark, Megaphone, Smartphone, Users, Utensils, Zap } from 'lucide-react'

const spending = {
  Office: { icon: Building2, color: '#3466fa' },
  Travel: { icon: CarFront, color: '#8c60ed' },
  Food: { icon: Utensils, color: '#f59a36' },
  Bills: { icon: Zap, color: '#12b79b' },
  Marketing: { icon: Megaphone, color: '#f16e89' },
  Salaries: { icon: Users, color: '#17a3d9' },
  Other: { icon: Ellipsis, color: '#94a2ba' },
}
const sources = {
  Sales: { icon: CreditCard, color: '#078461' },
  Services: { icon: Users, color: '#078461' },
  Salary: { icon: Banknote, color: '#078461' },
  Interest: { icon: Landmark, color: '#078461' },
  Refund: { icon: Banknote, color: '#078461' },
  Other: spending.Other,
}
export const categories = { ...spending, ...sources }
export const expenseCategories = Object.keys(spending) as Category[]
export const incomeCategories = Object.keys(sources) as Category[]
export const payments = { UPI: Smartphone, Cash: Banknote, Card: CreditCard, Bank: Landmark }
export type Category = keyof typeof categories
export type Payment = keyof typeof payments
export type Org = { id: number; name: string }
export type Expense = {
  id: string
  title: string
  paise: number
  category: Category
  payment: Payment
  spentOn: string
  note: string
  revision: number
  income?: boolean
}
export type Statement = { expenses: Expense[]; previousTotal: number }
export type MonthlySummary = Statement & {
  count: number
  total: number
  incomeTotal?: number
  incomeCount?: number
  incomePayments?: Partial<Record<Payment, { count: number; paise: number }>>
  daily: number[]
  categories: Partial<Record<Category, number>>
  payments: Partial<Record<Payment, { count: number; paise: number }>>
}
export type Session = { signedIn: boolean; incomeEnabled?: boolean; csrf: string; username: string | null }
export const categoryList = Object.keys(categories) as Category[]
export const paymentList = Object.keys(payments) as Payment[]
export const total = (rows: Expense[]) => rows.reduce((sum, row) => sum + row.paise, 0)

const indiaDate = new Intl.DateTimeFormat('sv-SE', {timeZone: 'Asia/Kolkata'})
export const today = () => indiaDate.format(new Date())
export const currentMonth = () => today().slice(0, 7)
export function shift(month: string, offset: number) {
  const date = new Date(month + '-01T12:00:00Z')
  date.setUTCMonth(date.getUTCMonth() + offset)
  return date.toISOString().slice(0, 7)
}
const dateFormats = new Map<string, Intl.DateTimeFormat>()
export function dateText(iso: string, options: Intl.DateTimeFormatOptions) {
  const key = JSON.stringify(options)
  let formatter = dateFormats.get(key)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' })
    dateFormats.set(key, formatter)
  }
  return formatter.format(new Date(iso + 'T12:00:00Z'))
}
const wholeRupees = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 })
const fractionalRupees = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export function money(paise: number) {
  return (paise < 0 ? '-₹' : '₹') + (paise % 100 ? fractionalRupees : wholeRupees).format(Math.abs(paise) / 100)
}
export function toPaise(amount: string) {
  if (!/^[0-9]{1,9}([.][0-9]{0,2})?$/.test(amount)) return 0
  const [whole, fraction = ''] = amount.split('.')
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
}

export function expenseCsv(rows: Expense[], name: string) {
  const data = [
    ['Type', 'Date', 'Organization', 'Title', 'Category', 'Payment', 'Amount (INR)', 'Note'],
    ...rows.map(e => [e.income ? 'Income' : 'Expense', e.spentOn, name, e.title, e.category, e.payment, (e.paise / 100).toFixed(2), e.note])
  ]
  return data.map(row => row.map(value => {
    const safe = /^\s*[=+@-]/.test(value) ? "'" + value : value
    return '"' + safe.replaceAll('"', '""') + '"'
  }).join(',')).join('\r\n')
}

export function download(rows: Expense[], name: string, month: string) {
  const csv = expenseCsv(rows, name)
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob(['\ufeff', csv], {type: 'text/csv;charset=utf-8;'}))
  link.download = name.replace(/[^\p{L}\p{N} -]/gu, '') + '-' + month + '.csv'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}

export class SignedOut extends Error {}
export async function api<T>(url: string, csrf?: string, method = 'GET', body?: unknown): Promise<T> {
  const form = body instanceof URLSearchParams
  const headers = new Headers()
  if (csrf) headers.set('X-CSRF-TOKEN', csrf)
  if (body && !form) headers.set('Content-Type', 'application/json')
  let response: Response
  try {
    response = await fetch('/api' + url, {
      method, headers, body: form ? body : JSON.stringify(body), cache: 'no-store',
      signal: AbortSignal.timeout(18000)
    })
  } catch {
    throw new Error('No response. Check your connection and try again.')
  }
  if (response.status === 401 && url === '/login') throw new Error('Incorrect username or password.')
  if ([401, 403].includes(response.status)) throw new SignedOut('Please sign in again.')
  if (response.status === 429) throw new Error('Too many attempts. Try again in a minute.')
  if (response.status === 409) throw new Error((await response.json()).message)
  if (response.status === 400) throw new Error('Check your details and try again.')
  if (!response.ok) throw new Error('Unable to complete this request. Please try again.')
  const text = await response.text()
  return (text ? JSON.parse(text) : undefined) as T
}
export const message = (error: unknown) => error instanceof Error ? error.message : 'Please try again.'
