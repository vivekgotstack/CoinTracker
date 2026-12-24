import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { ArrowRight, Building2, Check, ChevronLeft, ChevronRight, Eye, EyeOff, LockKeyhole, PlusSquare, Share, Trash2, X } from 'lucide-react'
import { api, categories, categoryList, currentMonth, dateText, message, money, paymentList, shift, today, toPaise } from './ledger'
import type { Category, Expense, Payment } from './ledger'

export function Brand() {
  return <span className="brand"><img alt="" src="/wallet.svg" width="36" height="36"/><span>CoinTracker</span></span>
}

export function Dialog({ title, close, children, busy }: {title:string; close:()=>void; children:ReactNode; busy?:boolean}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    dialog.querySelector<HTMLElement>('[data-focus]')?.focus()
    return () => dialog.close()
  }, [])
  return <dialog ref={ref} aria-labelledby="modal-title" onCancel={e=>{e.preventDefault(); if (!busy) close()}}
    onClick={e=>{if(e.target === ref.current && !busy) close()}}>
    <div className="sheet">
      <div className="sheet-title"><h2 id="modal-title">{title}</h2>
        <button className="icon" aria-label="Close" disabled={busy} onClick={close}><X/></button></div>
      {children}
    </div>
  </dialog>
}

export function Login({ refresh, install }: {refresh:()=>Promise<void>; install:()=>void}) {
  const [error,setError] = useState('')
  const [busy,setBusy] = useState(false)
  const [visible,setVisible] = useState(false)
  const [signup,setSignup] = useState(false)
  const installed = window.matchMedia('(display-mode: standalone)').matches || ('standalone' in navigator && navigator.standalone === true)
  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const data = new FormData(event.currentTarget)
    setBusy(true)
    try {
      const {csrf} = await api<{csrf:string}>('/session')
      const password = String(data.get('password'))
      if (signup && (password.trim().length < 12 || new TextEncoder().encode(password).length > 72)) {
        throw new Error('Use at least 12 characters and at most 72 bytes for your password.')
      }
      const loginData = new URLSearchParams({username:String(data.get('username')).trim(), password})
      if (signup) {
        await api('/register', csrf, 'POST', loginData)
        setSignup(false)
      }
      await api('/login', csrf, 'POST', loginData)
      await refresh()
    } catch (e) { setError(message(e)) }
    finally { setBusy(false) }
  }
  return <main className="welcome"><div className="panel welcome-box">
    <Brand/>
    <h1>{signup ? 'Create your account' : 'Welcome back'}</h1>
    <p>{signup ? 'Next, you’ll name your first organization.' : 'Sign in to manage your expenses.'}</p>
    <form onSubmit={login}>
      <label>Username<input name="username" autoCapitalize="none" spellCheck={false} autoCorrect="off"
        placeholder="Enter username" autoComplete="username" maxLength={40} required
        pattern={signup ? '[a-zA-Z0-9][a-zA-Z0-9._\\-]{2,39}' : undefined}/></label>
      {signup && <small>Use 3 to 40 letters, numbers, dots, dashes or underscores. Start with a letter or number.</small>}
      <label htmlFor="password">Password</label>
      <div className="password"><LockKeyhole size={18}/>
        <input name="password" id="password" type={visible ? 'text':'password'} autoComplete={signup?'new-password':'current-password'} required
          minLength={signup?12:undefined} placeholder={signup?'At least 12 characters':'Enter password'}/>
        <button type="button" className="icon" aria-label={visible?'Hide password':'Show password'} onClick={()=>setVisible(!visible)}>
          {visible?<EyeOff/>:<Eye/>}</button>
      </div>
      {error && <p role="alert">{error}</p>}
      <button className="primary wide" disabled={busy}>{busy?'Please wait…':signup?'Create account':'Sign in'} <ArrowRight size={18}/></button>
    </form>
    <button className="link install-link" disabled={busy} onClick={()=>{setSignup(!signup);setError('')}}>
      {signup ? 'Already registered? Sign in' : 'Create an account'}
    </button>
    {!installed && <button className="install-link install" onClick={install}><PlusSquare size={17}/>Add to Home Screen</button>}
  </div></main>
}

export function Install() {
  const installed = window.matchMedia('(display-mode: standalone)').matches || ('standalone' in navigator && navigator.standalone === true)
  return installed ? <p>CoinTracker is already running as an app.</p> : <>
    <p className="muted">On your iPhone, open this page in Safari.</p>
    <ol className="steps">
      <li><Share/>Tap Share in the Safari menu.</li>
      <li><PlusSquare/>Choose Add to Home Screen.</li>
      <li><Check/>Turn on Open as Web App if shown, then tap Add.</li>
    </ol>
    <p className="muted">Open CoinTracker from your Home Screen and sign in. You’ll need an internet connection to record expenses.</p>
  </>
}

export function OrgForm({ name, save, error, busy }: {name?:string; save:(value:string)=>void; error:string; busy:boolean}) {
  const [value,setValue] = useState(name ?? '')
  return <form onSubmit={e=>{e.preventDefault();save(value.trim())}}>
    <label htmlFor="org">Organization name</label>
    <div className="password"><Building2 size={19}/><input id="org" data-focus value={value}
      onChange={e=>setValue(e.target.value)} placeholder="e.g. The Morning Expres" maxLength={80} required/></div>
    {error && <p role="alert">{error}</p>}
    <button className="primary wide" disabled={busy || !value.trim()}>{busy ? 'Saving…' : name ? 'Save changes' : 'Create organization'}</button>
  </form>
}

export function MonthPicker({ month, choose }: {month:string; choose:(value:string)=>void}) {
  const [year, setYear] = useState(Number(month.slice(0,4)))
  const now = currentMonth()
  return <>
    <div className="year">
      <button className="icon" disabled={year<=2000} aria-label="Previous year" onClick={()=>setYear(year-1)}><ChevronLeft/></button>
      <strong>{year}</strong>
      <button className="icon" disabled={year>=Number(now.slice(0,4))} aria-label="Next year" onClick={()=>setYear(year+1)}><ChevronRight/></button>
    </div>
    <div className="months">
      {Array.from({length:12},(_,i)=>{
        const key=year + '-' + String(i+1).padStart(2,'0')
        return <button key={key} disabled={key>now} aria-pressed={month===key} onClick={()=>choose(key)}>
          {dateText(key+'-01',{month:'short'})}</button>
      })}
    </div>
    <button className="link wide" onClick={()=>choose(now)}>This month</button>
  </>
}

export function EntryForm({ org, entry, month, busy, error, save, remove }: {
  org:string; entry?:Expense; month:string; busy:boolean; error:string;
  save:(item:Expense)=>void; remove:(item:Expense)=>void
}) {
  const [id] = useState(()=>entry?.id ?? crypto.randomUUID())
  const [amount, setAmount] = useState(entry ? (entry.paise/100).toString() : '')
  const [title, setTitle] = useState(entry?.title ?? '')
  const [category, setCategory] = useState<Category>(entry?.category ?? 'Other')
  const [payment, setPayment] = useState<Payment>(entry?.payment ?? 'UPI')
  const [date, setDate] = useState(entry?.spentOn ?? (month === currentMonth() ? today() :
    new Date(Date.parse(shift(month, 1) + '-01') - 86400000).toISOString().slice(0,10)))
  const [note, setNote] = useState(entry?.note ?? '')
  const [confirm,setConfirm] = useState(false)
  const paise = toPaise(amount)
  if (confirm && entry) return <div className="confirm">
    <p>Move <strong>{entry.title} ({money(entry.paise)})</strong> to deleted expenses? You can restore it in Settings.</p>
    {error && <p role="alert">{error}</p>}
    <button className="danger wide" disabled={busy} onClick={()=>remove(entry)}>Delete expense</button>
    <button className="link wide" disabled={busy} onClick={()=>setConfirm(false)}>Cancel</button>
  </div>
  return <form className="entry" onSubmit={e=>{
    e.preventDefault()
    if (paise && !busy) save({id, paise, title:title.trim() || category, category, payment, spentOn:date, note:note.trim(), revision:entry?.revision ?? 0})
  }}>
    <span className="org-label"><Building2 size={15}/>{org}</span>
    <label className="amount"><span>₹</span><input aria-label="Amount in rupees" inputMode="decimal" data-focus
      value={amount} placeholder="0" maxLength={13} onChange={e=>setAmount(e.target.value.replace(',','.'))} required/></label>
    {amount && !paise && <p role="alert">Enter a positive amount with up to 9 digits and 2 decimal places.</p>}
    <label>What was it for?<input placeholder="e.g. Petrol or team lunch" value={title} maxLength={100} onChange={e=>setTitle(e.target.value)}/></label>
    <fieldset><legend>Category</legend>
      <div className="chips">{categoryList.map(key=>{
        const Icon = categories[key].icon
        return <button type="button" key={key} aria-pressed={key===category} onClick={()=>setCategory(key)}><Icon size={16}/>{key}</button>
      })}</div>
    </fieldset>
    <fieldset><legend>Paid by</legend><div className="methods">{paymentList.map(key=>
      <button type="button" key={key} aria-pressed={key===payment} onClick={()=>setPayment(key)}>{key}</button>)}</div>
    </fieldset>
    <label>Date<input type="date" min="2000-01-01" max={today()} value={date} onChange={e=>setDate(e.target.value)} required/></label>
    <details open={!!entry?.note}><summary>Note (optional)</summary><textarea aria-label="Note" value={note}
      maxLength={400} onChange={e=>setNote(e.target.value)}/></details>
    {error && <p role="alert">{error}</p>}
    <div className="actions">{entry && <button className="icon delete" type="button" aria-label="Delete expense" disabled={busy}
      onClick={()=>setConfirm(true)}><Trash2 size={20}/></button>}
      <button className="primary" disabled={!paise || busy}>{busy ? 'Saving…' : entry ? 'Save changes' : 'Save expense'}</button>
    </div>
  </form>
}
