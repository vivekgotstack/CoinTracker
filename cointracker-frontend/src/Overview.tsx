import { useState } from 'react'
import { ArrowDownRight, ArrowUpRight, ArrowRight, ChevronRight, Download, ReceiptText, Search } from 'lucide-react'
import { categories, categoryList, currentMonth, dateText, download, money, payments, paymentList, shift, today, total } from './ledger'
import type { Category, Expense, Statement } from './ledger'

type OverviewProps = {
  month: string
  statement: Statement
  filter: (category: Category | '') => void
}

function Trend({ rows, month }: { rows: Expense[]; month: string }) {
  const [selected, select] = useState<number>()
  const days = month === currentMonth() ? Number(today().slice(-2)) :
    new Date(new Date(shift(month, 1) + '-01T00:00Z').valueOf() - 1).getUTCDate()
  const values: number[] = Array(days).fill(0)
  rows.forEach(row => { values[Number(row.spentOn.slice(-2)) - 1] += row.paise })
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
  const { expenses, previousTotal } = statement
  const sum = total(expenses)
  const change = previousTotal ? (sum - previousTotal) / previousTotal * 100 : null
  const parts = categoryList.map(key => ({ key, value: total(expenses.filter(e => e.category === key)) }))
    .filter(p => p.value).sort((a,b) => b.value - a.value)
  const previous = dateText(shift(month, -1) + '-01', {month:'long'})
  return <div className="summary">
    <section className="hero">
      <div className="hero-title"><ReceiptText size={19}/>Total spent</div>
      <div className={'big-number' + (sum > 999999999 ? ' compact' : '')}>{money(sum)}</div>
      <div className="compare">
        {change != null ? <>
          <b className={change <= 0 ? 'down' : ''}>{change <= 0 ? <ArrowDownRight/> : <ArrowUpRight/>}
            {Math.abs(change).toLocaleString('en-IN',{maximumFractionDigits:1})}%</b> vs {previous}
        </> : <span>{expenses.length ? 'Daily spending' : 'No expenses this month'}</span>}
      </div>
      <Trend month={month} rows={expenses}/>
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
          <div><strong>{expenses.length}</strong>{expenses.length === 1 ? 'Expense' : 'Expenses'}</div>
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
}

export function ExpenseList({ rows, open, viewAll }: {
  rows: Expense[]; open: (row: Expense) => void; viewAll?: () => void
}) {
  return <section className="panel list">
    <div className="section-title">
      <h2>{viewAll ? 'Recent expenses' : rows.length + (rows.length === 1 ? ' expense' : ' expenses')}</h2>
      {viewAll ? <button className="link" onClick={viewAll}>View all <ArrowRight size={16}/></button> :
        <strong>{money(total(rows))}</strong>}
    </div>
    {!rows.length ? <div className="empty"><ReceiptText size={32}/><h3>{viewAll ? 'No expenses yet' : 'No matching expenses'}</h3>
      <span>{viewAll ? 'Use Add expense to record your first payment.' : 'Try another month or clear your filters.'}</span></div> : <>
      <div className="row columns"><span>Expense</span><span>Category</span><span>Date</span><span>Payment</span><span>Amount</span></div>
      {(viewAll ? rows.slice(0, 6) : rows).map(row => {
        const Icon = categories[row.category].icon
        const Payment = payments[row.payment]
        const date = dateText(row.spentOn, { day:'numeric',month:'short',year:'numeric' })
        return <button className="row expense" key={row.id} onClick={() => open(row)}>
          <span className="item"><span className={'tile ' + row.category}><Icon size={19}/></span>
            <span className="item-title">{row.title}<small>{dateText(row.spentOn, {day:'numeric',month:'short'})} · {row.payment}</small></span>
          </span>
          <span className="category"><i className={'dot ' + row.category}/>{row.category}</span>
          <span>{date}</span><span className="payment"><Payment size={16}/>{row.payment}</span>
          <b>{money(row.paise)}</b><ChevronRight size={17}/>
        </button>
      })}
    </>}
  </section>
}

export function Expenses({ rows, initial, open }: { rows: Expense[]; initial: Category | ''; open: (row: Expense) => void }) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<string>(initial)
  const [payment, setPayment] = useState('')
  const filtered = rows.filter(e => (!category || e.category === category) && (!payment || e.payment === payment)
    && [e.note, e.title, e.category, e.payment, String(e.paise / 100)].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  return <>
    <div className="filters">
      <label className="search"><Search size={19}/><input type="search" aria-label="Search expenses" placeholder="Search expenses"
        value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <select aria-label="Category" value={category} onChange={e=>setCategory(e.target.value)}>
        <option value="">All categories</option>{categoryList.map(key=><option key={key}>{key}</option>)}
      </select>
      <select aria-label="Payment" value={payment} onChange={e=>setPayment(e.target.value)}>
        <option value="">All payments</option>{paymentList.map(key=><option key={key}>{key}</option>)}
      </select>
    </div>
    <ExpenseList rows={filtered} open={open}/>
  </>
}

export function Reports({ org, month, rows }: { org:string; month:string; rows:Expense[] }) {
  return <section className="panel reports">
    <div className="section-title"><h2>Payment methods</h2>
      <button className="link" disabled={!rows.length} onClick={()=>download(rows,org,month)}><Download size={17}/>Export CSV</button>
    </div>
    {paymentList.map(name=>{
      const Icon = payments[name]
      const items = rows.filter(e=>e.payment===name)
      return <div key={name} className="report-line"><Icon size={20}/><strong>{name}</strong>
        <span>{items.length} {items.length === 1 ? 'expense' : 'expenses'}</span><b>{money(total(items))}</b></div>
    })}
    <div className="report-line"><strong>Monthly total</strong><b>{money(total(rows))}</b></div>
  </section>
}
