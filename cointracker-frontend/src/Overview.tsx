import { useState } from 'react'
import { ArrowDownRight, ArrowUpRight, ArrowRight, ChevronRight, Download, ReceiptText, Search } from 'lucide-react'
import { categories, categoryList, expenseCategories, incomeCategories, currentMonth, dateText, money, payments, paymentList, shift, today, total } from './ledger'
import type { Category, Expense, MonthlySummary } from './ledger'

type OverviewProps = {
  month: string
  statement: MonthlySummary
  filter: (category: Category | '') => void
}

function Trend({ daily, month }: { daily: number[]; month: string }) {
  const [selected, select] = useState<number>()
  const values = month === currentMonth() ? daily.slice(0, Number(today().slice(-2))) : daily
  const days = values.length
  const peak = Math.max(1, ...values)
  const points = values.map((amount, i) => [i * 560 / Math.max(1, days - 1), 93 - amount / peak * 75])
  const index = selected == null ? days - 1 : Math.min(days - 1, selected)
  const [x, y] = points[index]
  const curve = points.map(([px, py], i) => {
    if (i === 0) return 'M0 ' + py
    const [lastX, lastY] = points[i - 1]
    const middle = (px + lastX) / 2
    return 'C' + [middle, lastY, middle, py, px, py].join(' ')
  }).join(' ')
  const labels = Array.from(new Set([0, 0.25, 0.5, 0.75, 1].map(f => Math.round((days - 1) * f))))
  return <div className="trend">
    <svg viewBox="0 0 560 110" preserveAspectRatio="none" role="img" aria-label="Daily spending"
      onPointerMove={event => {
        const rect = event.currentTarget.getBoundingClientRect()
        select(Math.max(0, Math.round((event.clientX - rect.left) / rect.width * (days - 1))))
      }} onPointerLeave={() => select(undefined)} onPointerCancel={() => select(undefined)}>
      <defs><linearGradient id="fill" x1="0" x2="0" y1="0" y2="1">
        <stop stopColor="white" stopOpacity=".32"/><stop offset="1" stopColor="white" stopOpacity="0"/>
      </linearGradient></defs>
      {[22, 57, 93].map(pos => <path key={pos} d={'M0 ' + pos + 'H560'} stroke="#ffffff38" strokeDasharray="4 5"/>)}
      <path d={curve + ' L560 110 H0 Z'} fill="url(#fill)"/>
      <path d={curve} fill="none" stroke="white" strokeWidth="2.6" strokeLinecap="round" vectorEffect="non-scaling-stroke"/>
      <path d={'M' + x + ' ' + y + 'V102'} stroke="#ffffff99" strokeDasharray="4 3"/>
      <circle cx={x} cy={y} r="10" fill="#ffffff40"/><circle cx={x} cy={y} r="5" fill="#fff"/>
    </svg>
    <div className="dates">{labels.map(i => <span key={i}>{i + 1} {dateText(month + '-01', {month:'short'})}</span>)}</div>
    {selected != null && <span className="tip">{index + 1} {dateText(month + '-01', {month:'short'})} · {money(values[index])}</span>}
  </div>
}

export function Summary({ month, statement, filter }: OverviewProps) {
  const { count, previousTotal, total: sum } = statement
  const change = previousTotal ? (sum - previousTotal) / previousTotal * 100 : null
  const parts = categoryList.map(key => ({ key, value: statement.categories[key] ?? 0 }))
    .filter(p => p.value).sort((a,b) => b.value - a.value)
  const previous = dateText(shift(month, -1) + '-01', {month:'long'})
  const net = (statement.incomeTotal ?? 0) - sum
  return <>
    {statement.incomeTotal != null && <section className="panel cashflow" aria-label="Monthly cash flow">
      <div>Income<strong className="credit">{money(statement.incomeTotal)}</strong></div>
      <div>Expenses<strong>{money(sum)}</strong></div>
      <div>Net balance<strong className={net < 0 ? 'deficit' : 'credit'}>{money(net)}</strong></div>
    </section>}
    <div className="summary">
    <section className="hero">
      <div className="hero-title"><ReceiptText size={19}/>Total spent</div>
      <div className={'big-number' + (sum > 999999999 ? ' compact' : '')}>{money(sum)}</div>
      <div className="compare">
        {change != null ? <>
          <b className={change <= 0 ? 'down' : ''}>{change <= 0 ? <ArrowDownRight/> : <ArrowUpRight/>}
            {Math.abs(change).toLocaleString('en-IN',{maximumFractionDigits:1})}%</b> vs {previous}
        </> : <span>{count ? 'Daily spending' : 'No expenses this month'}</span>}
      </div>
      <Trend month={month} daily={statement.daily}/>
    </section>
    <section className="panel breakdown">
      <h2>Spending by category</h2>
      <div className="break-body">
        <div className="ring">
          <svg viewBox="0 0 120 120" aria-hidden="true">
            {!parts.length && <circle cx="60" cy="60" r="50" fill="none" stroke="#edf1f7" strokeWidth="15"/>}
            {parts.map(({key, value}, i) => {
              const size = value / sum * 100
              const gap = parts.length === 1 ? 0 : Math.min(.85, size * .25)
              const offset = parts.slice(0,i).reduce((n, part) => n + part.value, 0) / sum * 100
              return <circle key={key} cx="60" cy="60" r="50" fill="none" stroke={categories[key].color}
                strokeWidth="15" transform="rotate(-90 60 60)" pathLength="100"
                strokeDasharray={(size - gap) + ' 100'} strokeDashoffset={-offset - gap / 2}/>
            })}
          </svg>
          <div><strong>{count}</strong>{count === 1 ? 'Expense' : 'Expenses'}</div>
        </div>
        <div className="legend">
          {parts.map(({key, value}) => <button key={key} onClick={() => filter(key)} title={'View ' + key + ' expenses'}>
            <span><i className={'dot ' + key}/>{key}</span><b>{money(value)}</b>
          </button>)}
          {!parts.length && <p className="muted">Your category totals will appear here after your first expense.</p>}
        </div>
      </div>
    </section>
    </div>
  </>
}

const pageSize = 50

export function ExpenseList({ rows, open, viewAll }: {
  rows: Expense[]; open: (row: Expense) => void; viewAll?: () => void
}) {
  const [limit, setLimit] = useState(pageSize)
  const incoming = rows.filter(row => row.income)
  const mixed = incoming.length > 0 && incoming.length < rows.length
  const label = incoming.length === 0 ? 'expense' : 'transaction'
  const amount = mixed ? 2 * total(incoming) - total(rows) : total(rows)
  return <section className="panel list">
    <div className="section-title">
      <h2>{viewAll ? 'Recent transactions' : rows.length + ' ' + label + (rows.length === 1 ? '' : 's')}</h2>
      {viewAll ? <button className="link" onClick={viewAll}>View all <ArrowRight size={16}/></button> :
        <strong>{mixed && 'Net '}{money(amount)}</strong>}
    </div>
    {!rows.length ? <div className="empty"><ReceiptText size={32}/><h3>{viewAll ? 'No transactions yet' : 'No matching transactions'}</h3>
      <span>{viewAll ? 'Add your first transaction to get started.' : 'Try another month or clear your filters.'}</span></div> : <>
      <div className="row columns"><span>Transaction</span><span>Category</span><span>Date</span><span>Payment</span><span>Amount</span></div>
      {rows.slice(0, limit).map(row => {
        const Icon = categories[row.category].icon
        const Payment = payments[row.payment]
        const date = dateText(row.spentOn, { day:'numeric',month:'short',year:'numeric' })
        return <button className="row expense" key={row.id} onClick={() => open(row)}>
          <span className="item"><span className={'tile ' + row.category}><Icon size={19}/></span>
            <span className="item-title">{row.title}<small>{dateText(row.spentOn, {day:'numeric',month:'short'})} · {row.payment}</small></span>
          </span>
          <span className="category"><i className={'dot ' + row.category}/>{row.category}</span>
          <span>{date}</span><span className="payment"><Payment size={16}/>{row.payment}</span>
          <b className={row.income ? 'credit' : ''}>{row.income ? '+' : '-'}{money(row.paise)}</b><ChevronRight size={17}/>
        </button>
      })}
      {rows.length > limit && <button className="link more" onClick={()=>setLimit(limit + pageSize)}>
        Show {Math.min(rows.length - limit, pageSize)} more ({limit} of {rows.length})
      </button>}
    </>}
  </section>
}

export function Expenses({ rows, initial, open, incomeEnabled }: { incomeEnabled?: boolean; rows: Expense[]; initial: Category | ''; open: (row: Expense) => void }) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<string>(initial)
  const [payment, setPayment] = useState('')
  const [kind, setKind] = useState(initial ? 'expense' : '')
  const choices = kind === 'income' ? incomeCategories : kind === 'expense' || !incomeEnabled ? expenseCategories : categoryList
  const search = query.trim().toLowerCase()
  const filtered = rows.filter(e => (!kind || (e.income ? 'income' : 'expense') === kind)
    && (!category || e.category === category) && (!payment || e.payment === payment)
    && (!search || [e.note, e.title, e.category, e.payment, String(e.paise / 100)].join(' ').toLowerCase().includes(search)))
  return <>
    {incomeEnabled && <div className="type-filter" role="group" aria-label="Transaction type">
      {['', 'income', 'expense'].map(value => <button key={value} aria-pressed={kind === value}
        onClick={()=>{setKind(value); setCategory('')}}>{value === '' ? 'All' : value === 'income' ? 'Income' : 'Expenses'}</button>)}
    </div>}
    <div className="filters">
      <label className="search"><Search size={19}/><input type="search" aria-label="Search transactions" placeholder="Search transactions"
        value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <select aria-label="Category" value={category} onChange={e=>setCategory(e.target.value)}>
        <option value="">All categories</option>{choices.map(key=><option key={key}>{key}</option>)}
      </select>
      <select aria-label="Payment" value={payment} onChange={e=>setPayment(e.target.value)}>
        <option value="">All payments</option>{paymentList.map(key=><option key={key}>{key}</option>)}
      </select>
    </div>
    {(query || category || payment || kind) && <button className="link clear" onClick={()=>{
      setQuery(''); setKind(''); setCategory(''); setPayment('')
    }}>Clear filters</button>}
    <ExpenseList key={JSON.stringify([search, category, payment, kind])} rows={filtered} open={open}/>
  </>
}

export function Reports({ statement, exportMonth, busy, error }: {
  statement: MonthlySummary; exportMonth: () => void; busy: boolean; error: string
}) {
  return <section className="panel reports">
    <div className="section-title"><h2>Payment methods</h2>
      <button className="link" disabled={(!statement.count && !statement.incomeCount) || busy} onClick={exportMonth}><Download size={17}/>{busy ? 'Please wait…' : 'Export CSV'}</button>
    </div>
    {error && <p className="export-error" role="alert">{error}</p>}
    {!!statement.incomeCount && <>
      <h3>Income</h3>
      {paymentList.map(name=>{
        const Icon = payments[name]
        const value = statement.incomePayments?.[name]
        return value && <div key={name} className="report-line"><Icon size={20}/><strong>{name}</strong>
          <span>{value.count} {value.count === 1 ? 'payment' : 'payments'}</span><b className="credit">+{money(value.paise)}</b></div>
      })}
      <h3>Expenses</h3>
    </>}
    {paymentList.map(name=>{
      const Icon = payments[name]
      const { count, paise } = statement.payments[name] ?? { count: 0, paise: 0 }
      return <div key={name} className="report-line"><Icon size={20}/><strong>{name}</strong>
        <span>{count} {count === 1 ? 'expense' : 'expenses'}</span><b>{money(paise)}</b></div>
    })}
    <div className="report-line"><strong>Total expenses</strong><b>{money(statement.total)}</b></div>
  </section>
}
