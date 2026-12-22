'use client'
import { useState, useEffect } from 'react'

const TTL = 30 * 86400000
const historyKey = 'vrt.history'
const currentKey = 'vrt.current'
const expiryKey = 'vrt.rememberUntil'
function read(store, key) {
  try { const a=JSON.parse(store.getItem(key)||'[]')
    return Array.isArray(a)?a.filter(r=>Array.isArray(r?.range)&&r.range.length===2&&r.range.every(Number.isFinite)&&typeof r.id==='string').slice(0,20):[]
  } catch {return []}
}
function remembered(){
 try {
   const expires=Number(localStorage.getItem(expiryKey))
   if(expires>Date.now())return true
   if(expires){localStorage.removeItem(historyKey);localStorage.removeItem(expiryKey)}
 }catch{}
 return false
}
export function loadResults(){
 try {
  if(remembered())return read(localStorage, historyKey)
  return read(sessionStorage, currentKey).slice(0,1)
 }catch{return []}
}
export function storeResults(rows){
 try{
  if(remembered()){
   localStorage.setItem(historyKey,JSON.stringify(rows.slice(0,20)))
   localStorage.setItem(expiryKey,String(Date.now()+TTL))
   sessionStorage.removeItem(currentKey)
  }else sessionStorage.setItem(currentKey,JSON.stringify(rows.slice(0,1)))
  return true
 }catch{return false}
}
export function clearResults(){
 try{localStorage.removeItem(historyKey);localStorage.removeItem(expiryKey);sessionStorage.removeItem(currentKey);return true}
 catch{return false}
}
export function StorageChoice({rows=null,onClear=null}){
 const [on,mark]=useState(false),[message,tell]=useState('')
 useEffect(()=>{mark(remembered())},[])
 function update(yes){
  if(yes){
   const list=rows||loadResults()
   try{localStorage.setItem(expiryKey,String(Date.now()+TTL))
   if(!storeResults(list))throw Error()
   mark(true);tell('Device history enabled. Clear it here at any time.')}
   catch{try{localStorage.removeItem(expiryKey)}catch{}tell('Storage unavailable. You can download a range card instead.')}
  }else{
   if(!clearResults()){tell('Clear site data using your browser settings.');return}
   mark(false);onClear?.();tell('Device history is off. Saved browser results cleared. Account records are unchanged.')
  }
 }
 return <div className="storage-choice"><p>{on?'Remembering up to 20 results for 30 days after the last save.':'Only the latest result follows you in this tab. Remember up to 20 on this device for 30 days after the last save?'}</p>
 <div className="row">{!on&&<button className="outline" onClick={()=>update(true)}>Remember on this device</button>}
 <button className="outline" onClick={()=>update(false)}>{on?'Turn off and clear history':'Clear browser results'}</button></div>
 <p role="status">{message}</p></div>
}
