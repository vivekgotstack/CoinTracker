import { useEffect, useEffectEvent, useState } from 'react'
import { Building2, CalendarDays, ChartPie, Check, ChevronDown, ChevronRight, CloudOff,
  LayoutDashboard, LogOut, PencilLine, Plus, ReceiptText, RotateCcw, Settings, Trash2 } from 'lucide-react'
import { api, currentMonth, dateText, download, message, money, SignedOut } from './ledger'
import type { Category, Expense, MonthlySummary, Org, Session, Statement } from './ledger'
import { Brand, Dialog, EntryForm, Login, MonthPicker, OrgForm } from './Forms'
import { InstallButton, SafariShortcut } from './InstallButton'
import { Expenses, ExpenseList, Reports, Summary } from './Overview'

const pages = {Overview:LayoutDashboard, Transactions:ReceiptText, Reports:ChartPie}
type Page = keyof typeof pages
type Modal = 'Organizations'|'New organization'|'Rename organization'|'Choose month'|'Add expense'|
  'Edit expense'|'Add income'|'Edit income'|'Settings'|'Deleted transactions'

function storedOrg() {
  try { return Number(localStorage.getItem('cointracker.org')) } catch { return 0 }
}

export function App() {
  const [session, setSession] = useState<Session>()
  const [orgs, setOrgs] = useState<Org[]>([])
  const [selected, setSelected] = useState(storedOrg)
  const [page, setPage] = useState<Page>('Overview')
  const [modal, setModal] = useState<Modal>()
  const [editing, setEditing] = useState<Expense>()
  const [category, setCategory] = useState<Category | ''>('')
  const [month, setMonth] = useState(currentMonth)
  const [version, setVersion] = useState(0)
  const [result, setResult] = useState<{query:string; statement?: Statement | MonthlySummary; error?:string}>()
  const [trash, setTrash] = useState<Expense[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [startupError,setStartupError] = useState('')
  const [notice, setNotice] = useState('')
  const [online, setOnline] = useState(navigator.onLine)

  const org = orgs.find(o=>o.id === selected) ?? orgs[0]
  const path = '/organizations/' + org?.id
  const period = '?month=' + month + '&includeIncome=true'
  const expensesUrl = path + '/expenses' + period
  const query = page === 'Transactions' ? expensesUrl : path + '/summary' + period
  // A background refresh should keep the search form mounted, but never show another ledger.
  const data = result?.query === query ? result : null
  const summary = data?.statement && 'total' in data.statement ? data.statement : null

  function show(value?:Modal) { setError(''); setModal(value) }
  function reload() { setVersion(v=>v+1) }
  const onExpired = useEffectEvent(() => expired())
  function expired() {
    setSession(undefined)
    setResult(undefined)
    setOrgs([])
    setTrash([])
    setEditing(undefined)
    show()
    setPage('Overview')
    setMonth(currentMonth())
    void refresh()
  }
  async function refresh() {
    try {
      const next = await api<Session>('/session')
      if (next.signedIn) setOrgs(await api<Org[]>('/organizations'))
      setSession(next)
      setStartupError('')
    } catch (e) { setStartupError(message(e)) }
  }
  useEffect(()=>{
    void refresh()
    function reconnect() {setOnline(true); reload()}
    function resume() { if (document.visibilityState === 'visible') reload() }
    function offline() { setOnline(false) }
    window.addEventListener('online', reconnect)
    window.addEventListener('offline', offline)
    document.addEventListener('visibilitychange', resume)
    return ()=>{
      window.removeEventListener('online', reconnect)
      window.removeEventListener('offline', offline)
      document.removeEventListener('visibilitychange', resume)
    }
  }, [])
  useEffect(()=>{
    if (!session?.signedIn || !org) return
    let active = true
    api<Statement | MonthlySummary>(query).then(statement=>{if(active) setResult({query,statement})}).catch(e=>{
      if (!active) return
      if (e instanceof SignedOut) onExpired()
      else setResult({query,error:message(e)})
    })
    return ()=>{ active=false }
  },[query,version,session,org])
  useEffect(()=>{
    if (!notice) return
    const timeout=setTimeout(()=>setNotice(''),2800)
    return ()=>clearTimeout(timeout)
  },[notice])

  async function run(task:()=>Promise<void>) {
    if (busy) return
    setBusy(true)
    setError('')
    try { await task() }
    catch (e) {
      if (e instanceof SignedOut) expired()
      else setError(message(e))
    } finally { setBusy(false) }
  }
  function go(next:Page, filter:Category|''='') {
    setError('')
    setCategory(filter)
    setPage(next)
    window.scrollTo({top:0})
  }
  function exportMonth() {
    void run(async()=>{
      const statement = await api<Statement>(expensesUrl)
      download(statement.expenses, org.name, month)
    })
  }
  function switchOrg(id:number) {
    try {localStorage.setItem('cointracker.org',String(id))} catch { /* Storage can be disabled in Safari. */ }
    setSelected(id)
    setMonth(currentMonth())
    go('Overview')
    show()
  }
  function saveOrg(name:string) {
    const rename = modal === 'Rename organization'
    void run(async()=>{
      const saved = await api<Org>(rename ? path : '/organizations', session?.csrf, rename ? 'PUT':'POST', {name})
      setOrgs(prev=>rename ? prev.map(o=>o.id===saved.id ? saved : o) : [...prev,saved])
      switchOrg(saved.id)
      setNotice(rename ? 'Organization renamed' : 'Organization created')
    })
  }
  function open(item?:Expense, income = item?.income ?? false) {
    setEditing(item)
    show(income ? (item ? 'Edit income' : 'Add income') : (item ? 'Edit expense' : 'Add expense'))
  }
  function mutate(item:Expense, action:'add'|'edit'|'delete'|'restore') {
    const url = path + (item.income ? '/income' : '/expenses') + (action==='add'?'':'/'+item.id)
    const rev = '?revision=' + item.revision
    void run(async()=>{
      if (action==='delete') await api(url+rev,session?.csrf,'DELETE')
      else if(action==='restore') await api(url+'/restore'+rev,session?.csrf,'POST')
      else await api(url,session?.csrf,action==='edit'?'PUT':'POST',item)
      show()
      setEditing(undefined)
      if (action!=='delete') setMonth(item.spentOn.slice(0,7))
      const kind = item.income ? 'Income' : 'Expense'
      setNotice({add:kind + ' saved',edit:'Changes saved',delete:'Moved to deleted transactions',restore:kind + ' restored'}[action])
      reload()
    })
  }
  function chooseMonth(value:string) {setMonth(value);show()}
  const dialog = modal && <Dialog title={modal} close={()=>show()} busy={busy}>
    {modal==='Choose month' && <MonthPicker month={month} choose={chooseMonth}/>}
    {(modal==='New organization' || modal==='Rename organization') && <OrgForm
      name={modal==='Rename organization'?org.name:undefined} save={saveOrg} error={error} busy={busy}/>}
    {(modal==='Edit expense' || modal==='Add expense' || modal==='Edit income' || modal==='Add income') &&
      <EntryForm income={modal.endsWith('income')} org={org.name} month={month} entry={editing}
      busy={busy} error={error} save={item=>mutate(item,editing?'edit':'add')} remove={item=>mutate(item,'delete')}/>}
    {modal==='Organizations' && <div className="menu">
      {orgs.map(o=><button key={o.id} onClick={()=>switchOrg(o.id)}><Building2/>{o.name}{o.id===org.id && <Check/>}</button>)}
      <button className="link" onClick={()=>show('New organization')}><Plus/>New organization</button>
    </div>}
    {modal==='Settings' && <div className="menu">
      {org && <>
        <button onClick={()=>show('Rename organization')}><PencilLine/>Rename organization<ChevronRight/></button>
        <button disabled={busy} onClick={()=>run(async()=>{
          setTrash(await api<Expense[]>(path+'/trash?includeIncome=true')); show('Deleted transactions')
        })}><Trash2/>Deleted transactions<ChevronRight/></button>
      </>}
      <InstallButton disabled={busy}/>
      <button disabled={busy} onClick={()=>run(async()=>{await api('/logout',session?.csrf,'POST');expired()})}><LogOut/>Sign out ({session?.username})</button>
      {error && <p role="alert">{error}</p>}
    </div>}
    {modal==='Deleted transactions' && <div className="menu">
      {!trash.length && <p className="muted">No deleted transactions for {org.name}.</p>}
      {trash.map(item=><button key={item.id} disabled={busy} onClick={()=>mutate(item,'restore')}>
        <span>{item.title} · {money(item.paise)}<small>{item.income ? 'Income' : 'Expense'} / {item.spentOn}</small></span>
        <span className="link"><RotateCcw size={16}/> Restore</span>
      </button>)}
      {error && <p role="alert">{error}</p>}
    </div>}
  </Dialog>

  if (startupError) return <main className="welcome"><div className="panel welcome-box">
    <Brand/><p role="alert">{startupError}</p><button className="primary wide" onClick={refresh}>Try again</button>
  </div></main>
  if (!session) return <main className="welcome"><Brand/></main>
  if (!session.signedIn) return <Login refresh={refresh}/>
  const nav = <nav aria-label="Main">{(Object.keys(pages) as Page[]).map(name=>{
    const Icon=pages[name]
    return <button key={name} aria-current={page===name?'page':undefined} onClick={()=>go(name)}><Icon size={18}/>{name}</button>
  })}</nav>
  return <>
    <header><div className="wrap top">
      <button className="logo" onClick={()=>go('Overview')} aria-label="CoinTracker home"><Brand/></button>
      {org && nav}
      <div className="account">
        {org && <button className="org" onClick={()=>show('Organizations')}><Building2 size={18}/><span>{org.name}</span><ChevronDown size={16}/></button>}
        <InstallButton compact disabled={busy}/>
        <button className="icon settings" aria-label="Settings" onClick={()=>show('Settings')}><Settings size={21}/></button>
      </div>
    </div>
      <SafariShortcut/>
    </header>
    {!online && <div className="offline"><CloudOff size={17}/>Offline. Reconnect before saving.</div>}
    {!org ? <main className="welcome setup"><div className="panel welcome-box">
      <span className="tile Office"><Building2/></span><h1>Create an organization</h1>
      <p>Each organization has its own transaction history. Start with a name.</p>
      <OrgForm save={saveOrg} busy={busy} error={error}/>
    </div></main> :
    <main className="wrap dashboard">
      <div className="page-title"><h1>{page}</h1>
        <button className="month" onClick={()=>show('Choose month')}><CalendarDays size={18}/>{dateText(month+'-01',{month:'long',year:'numeric'})}<ChevronDown size={16}/></button>
        <div className="entry-actions">
          {session.incomeEnabled && <button className="primary add income-add" onClick={()=>open(undefined,true)}><Plus size={19}/>Add income</button>}
          <button className="primary add" onClick={()=>open()}><Plus size={19}/>Add expense</button>
        </div>
      </div>
      {data?.error ? <section className="panel empty"><p role="alert">{data.error}</p>
        <button className="link" onClick={reload}>Try again</button></section> :
        !data?.statement ? <section className="panel empty">Loading transactions…</section> : <>
          {summary && <Summary month={month} statement={summary} filter={key=>go('Transactions',key)}/>}
          {page==='Overview' && summary && <ExpenseList rows={summary.expenses} open={open} viewAll={()=>go('Transactions')}/>}
          {page==='Transactions' && <Expenses key={category} initial={category} incomeEnabled={session.incomeEnabled} rows={data.statement.expenses} open={open}/>}
          {page==='Reports' && summary && <Reports statement={summary} exportMonth={exportMonth} busy={busy} error={modal?'':error}/>}
        </>}
    </main>}
    {dialog}
    {notice && <div className="toast" role="status"><Check size={19}/>{notice}</div>}
  </>
}
