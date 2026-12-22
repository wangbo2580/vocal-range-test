'use client'
import {useState} from 'react'
export default function SupportForm({refund}){
 const [state,set]=useState('idle')
 async function send(e){
  e.preventDefault()
  if(state==='busy')return
  const f=e.currentTarget,d=new FormData(f),get=k=>String(d.get(k)||'').trim()
  const message=refund?['Refund request','Plan: '+get('plan'),'Charge date: '+get('date'),'Order reference: '+(get('reference')||'not provided'),get('message')].join('\n'):get('message')
  if(!get('email')||!message||refund&&(!get('plan')||!get('date'))){set('incomplete');return}
  set('busy')
  try{
   const r=await fetch('/api/_site/contact',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:get('email'),message,path:refund?'/refund/':'/contact/'}),signal:AbortSignal.timeout(15000)})
   const result=await r.json()
   if(!r.ok||result.ok!==true||result.stored!==true)throw Error()
   f.reset();set('stored')
  }catch{set('failed')}
 }
 return <form className="support-fields" method="post" action="/api/_site/contact" onSubmit={send}>
 <label>{refund?'Email on your receipt':'Reply email'}<input name="email" type="email" required autoComplete="email" maxLength={254}/></label>
 {refund&&<><label>Plan or item on receipt<input name="plan" required maxLength={120} placeholder="For example, Practice monthly"/></label>
 <label>Charge date<input name="date" required type="date"/></label>
 <label>Order ID (optional)<input name="reference" maxLength={140}/></label></>}
 <label>{refund?'Details (optional)':'How can we help?'}<textarea name="message" rows={4} required={!refund} maxLength={4200}/></label>
 <p>Do not include passwords, card numbers, codes or audio. We store your message to handle your request. <a href="/privacy/">Privacy policy</a></p>
 <button type="submit" className="primary" disabled={state==='busy'}>{state==='busy'?'Sending…':refund?'Send refund request':'Send message'}</button>
 <p role="status" aria-live="polite">{state==='stored'?(refund?'Request received for review. No refund has been issued yet.':'Message received. We aim to reply within two business days.'):state==='failed'?'Delivery unconfirmed. Please email hello@vocalrangetest.tools.':state==='incomplete'?'Please fill in the required fields.':''}</p>
 </form>
}
