import {useState,useEffect,useRef} from 'react'
import {api} from './UI'
export default function SupportInbox(){
 const [info,set]=useState(null),[view,show]=useState(null),[warning,warn]=useState('')
 const seq=useRef(0)
 async function refresh(v){
  const id=++seq.current
  try{
   const result=await api('support/inbox?'+(!v?'summary':(v.closed?'closed&':'')+'before='+v.before))
   if(id!==seq.current)return
   set(result);warn('')
  }catch(e){
   if(id!==seq.current)return
   if([401,403].includes(e.status)){set(null);show(null)}
   else warn('Inbox unavailable. Try again.')
  }
 }
 useEffect(()=>{
  const sync=()=>refresh(view)
  sync()
  window.addEventListener('focus',sync)
  return ()=>{seq.current++;window.removeEventListener('focus',sync)}
 },[view])
 async function change(id,action){
  try{await api('support/inbox',{id,action});await refresh(view)}
  catch{warn('Update failed. Refresh and retry.')}
 }
 if(!info)return null
 const top=Number.MAX_SAFE_INTEGER
 return <section aria-label="Support inbox" className="stack inbox">
   <strong role="status">Support inbox · {info.unread} unread</strong>
   <div className="minor">
    <button className="outline" onClick={()=>show({closed:false,before:top})}>Open tickets</button>
    <button className="outline" onClick={()=>show({closed:true,before:top})}>Closed tickets</button>
    <button className="outline" onClick={()=>refresh(view)}>Refresh</button>
    {view&&<button className="outline" onClick={()=>show(null)}>Hide messages</button>}
   </div>
   {warning&&<p role="alert">{warning}</p>}
   {view&&info.items?.length===0&&<p>No {view.closed?'closed':'open'} tickets.</p>}
   {view&&info.items?.map(t=><article key={t.id} style={{overflowWrap:'anywhere'}}>
    <strong>#{t.id} {t.seen_at?'':' · New'} {t.held?' · On hold':''}</strong> · {new Date(t.created_at).toLocaleString()}
    <p>{t.name} {t.email}</p><p style={{whiteSpace:'pre-wrap'}}>{t.message}</p>
    <div className="minor">
    {!t.seen_at&&<button className="outline" onClick={()=>change(t.id,'read')}>Mark read</button>}
    <button className="outline" onClick={()=>change(t.id,t.closed_at?'reopen':'close')}>{t.closed_at?'Reopen':'Close ticket'}</button>
    <button className="outline" onClick={()=>{if(!t.held||confirm('Release hold? Tickets closed over 90 days ago become eligible for deletion.'))change(t.id,t.held?'release':'hold')}}>{t.held?'Release hold':'Hold for review'}</button>
    </div>
   </article>)}
   {view&&info.more&&<button className="outline" onClick={()=>show({...view,before:info.items.at(-1).id})}>Older tickets</button>}
 </section>
}
