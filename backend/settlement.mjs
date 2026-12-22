import {err,json,nowIso} from './util.mjs';
import {tierOf,DAY,iso} from './windows.mjs';
import {workerEventId,recordWorkerEvent} from './events.mjs';

const prices={practice:699,'practice-annual':6900,'range-program':1900};
const billing={practice:'monthly','practice-annual':'yearly'};
const cents=x=>/^\d+(\.\d{1,2}0*)?$/.test(String(x))?Math.round(Number(x)*100):null;
export function catalogMatch(product,tier){
  return product?.status==='active'&&(billing[tier]?product.billingPeriod===billing[tier]:!product.billingPeriod)
    &&product.prices?.some(p=>p.currency==='USD'&&cents(p.priceInfo?.amount)===prices[tier]);
}
const subscribed=new Set(['subscription.activated','subscription.renewed','subscription.recovered']);
const control={
 'subscription.canceling':'canceling','subscription.uncanceled':'active',
 'subscription.canceled':'canceling','subscription.expired':'expired',
 'refund.succeeded':'refunded'
};
const stamp=x=>Number.isFinite(Date.parse(x))?iso(Date.parse(x)):null;
const readMeta=x=>{try{return typeof x==='string'?JSON.parse(x):x||{}}catch{return {}}};
function paidAmount(d,price,subscription){
  const b=subscription?d.planPrice:d.listPrice;
  const total=cents(b?.total??d.total??d.amount);
  const tax=cents(b?.taxAmount??d.taxAmount??'0');
  const sub=cents(b?.subtotal??d.subtotal??d.amount);
  return tax!==null&&sub===price&&total===price+tax&&
    (subscription||cents(d.chargedAmount??d.amount)===total);
}

// Only called after SDK signature validation. A checkout redirect and a
// payment notification alone cannot invent a new subscription period.
export async function settle(env,event){
 const db=env.DB,d=event.data??{},type=event.eventType;
 const mode=env.SHIPSITE_ENVIRONMENT==='preview'?'test':'prod';
 if(!env.WAFFO_STORE_ID||!env.SHIPSITE_PROJECT_ID||event.storeId!==env.WAFFO_STORE_ID||event.mode!==mode)
   return err(403,'foreign_store_or_mode');
 const ok=()=>json({ok:true});
 const sub=subscribed.has(type),charge=type==='subscription.payment_succeeded';
 const activate=sub||type==='order.completed';
 if(type==='checkout.expired'){
   if(d.sessionId)await db.prepare("UPDATE checkouts SET status='expired',settled_at=? WHERE session_id=? AND status='opened'").bind(nowIso(),d.sessionId).run();
   return ok();
 }
 if(!activate&&!charge&&!Object.hasOwn(control,type))return ok();
 const meta=readMeta(d.orderMetadata),prod=readMeta(d.productMetadata);
 const oid=d.orderId,at=stamp(event.timestamp),eid=event.eventId;
 if(!at||typeof oid!=='string'||!oid||typeof eid!=='string'||!eid)return err(400,'incomplete_event');
 const prior=await db.prepare('SELECT * FROM orders WHERE provider_order_id=?').bind(oid).first();
 const project=meta.shipsite_project_id??prod.shipsite_project_id;
 if((!project&&!prior)||(project&&project!==env.SHIPSITE_PROJECT_ID)||
    (prod.shipsite_project_id&&prod.shipsite_project_id!==env.SHIPSITE_PROJECT_ID))return ok();
 const tier=tierOf(meta.shipsite_tier_id??prod.shipsite_tier_id??prior?.product);
 if(!tier||(prior&&tierOf(prior.product)!==tier)||
    (prod.shipsite_tier_id&&tierOf(prod.shipsite_tier_id)!==tier))return err(409,'product_mismatch');
 if(await db.prepare('SELECT 1 FROM payment_receipts WHERE event_id=?').bind(eid).first())return ok();
 const buyer=String(d.buyerEmail||'').trim().toLowerCase();
 const price=prior&&prior.amount_usd>0?Math.round(prior.amount_usd*100):prices[tier];
 let start=stamp(d.currentPeriodStart),end=stamp(d.currentPeriodEnd),uid=prior?.user_id,session=null;
 if(activate||charge){
   if(d.currency!=='USD'||!paidAmount(d,price,sub)||
      (d.paymentStatus&&d.paymentStatus!=='succeeded')||d.orderStatus==='failed')
     return err(409,'payment_mismatch');
   if((sub||charge)!==!!billing[tier])return err(409,'billing_mismatch');
   if(sub&&(!start||!end||end<=start||d.billingPeriod!==billing[tier]))return err(409,'invalid_period');
   if(!sub&&!charge){start=stamp(d.paymentTimestamp)||at;end=iso(Date.parse(start)+30*DAY)}
   if(!prior){
     const row=await db.prepare(`SELECT c.session_id,c.user_id,c.tier,u.email,c.provider_order_id
       FROM checkout_links l JOIN checkouts c ON c.session_id=l.session_id JOIN users u ON u.id=c.user_id
       WHERE l.ref=?`).bind(meta.vrt_ref??'').first();
     if(!row||row.tier!==tier||(row.provider_order_id&&row.provider_order_id!==oid)
       ||!buyer||row.email.toLowerCase()!==buyer)return err(409,'checkout_unmatched');
     uid=row.user_id;session=row.session_id;
   }
 }
 if(type==='refund.succeeded'){
   if(d.currency!=='USD')return err(409,'currency_mismatch');
   const returned=cents(d.refundedAmount??d.amount);
   const original=cents(d.originalChargedAmount??d.originalPayment?.total)??price;
   // Only confirmed full refunds revoke the paid period automatically.
   // Reconcile partial or older-period refunds before changing access.
   if(returned!==original||original<price)return err(409,'refund_reconciliation_required');
   if(prior&&d.paymentId){
     const latest=await db.prepare("SELECT txn FROM payment_receipts WHERE provider_order_id=? AND event_type IN ('order.completed','subscription.payment_succeeded') AND txn IS NOT NULL ORDER BY occurred_at DESC,rowid DESC LIMIT 1").bind(oid).first();
     if(latest&&latest.txn!==d.paymentId)return err(409,'refund_reconciliation_required');
   }
 }
 const statements=[db.prepare('INSERT OR IGNORE INTO payment_receipts(event_id,provider_order_id,event_type,occurred_at,period_end,txn) VALUES (?,?,?,?,?,?)')
   .bind(eid,oid,type,at,end,d.paymentId??null)];
 if(activate){
   const initial=sub?start:prior?.created_at??start;
   statements.push(db.prepare(`INSERT INTO orders(user_id,product,status,period_end,provider_order_id,buyer_email,amount_usd,created_at)
     SELECT ?,?,'active',?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM payment_receipts
       WHERE provider_order_id=? AND event_type='refund.succeeded')
     AND (? IS NULL OR EXISTS(SELECT 1 FROM checkouts WHERE session_id=? AND (provider_order_id IS NULL OR provider_order_id=?)))
     ON CONFLICT(provider_order_id) WHERE provider_order_id IS NOT NULL DO UPDATE SET
       period_end=CASE WHEN orders.period_end IS NULL OR orders.period_end<excluded.period_end THEN excluded.period_end ELSE orders.period_end END,
       created_at=min(orders.created_at,excluded.created_at)
       WHERE orders.user_id=excluded.user_id AND orders.status<>'refunded' AND ?=1`)
     .bind(uid,tier,end,oid,buyer||null,price/100,initial,oid,session,session,oid,sub?1:0));
   if(session)statements.push(db.prepare("UPDATE checkouts SET provider_order_id=?,status='paid',settled_at=? WHERE session_id=? AND (provider_order_id IS NULL OR provider_order_id=?) AND EXISTS(SELECT 1 FROM orders WHERE provider_order_id=?)").bind(oid,at,session,oid,oid));
 }
 // A refund wins even when it arrives before the grant. A stale renewal
 // never shortens the period or clears a subsequent cancellation.
 const lifecycle=`SELECT event_type FROM payment_receipts WHERE provider_order_id=? AND
   event_type IN ('subscription.canceling','subscription.canceled','subscription.uncanceled','subscription.expired')
   ORDER BY occurred_at DESC,event_id DESC LIMIT 1`;
 for(const table of ['orders','orders_pending']){
   statements.push(db.prepare(`UPDATE ${table} SET status=CASE
     WHEN status='refunded' OR EXISTS(SELECT 1 FROM payment_receipts WHERE provider_order_id=? AND event_type='refund.succeeded') THEN 'refunded'
     ELSE CASE (${lifecycle}) WHEN 'subscription.uncanceled' THEN 'active' WHEN 'subscription.canceling' THEN 'canceling'
       WHEN 'subscription.canceled' THEN 'canceling' WHEN 'subscription.expired' THEN 'expired' ELSE status END END
     WHERE provider_order_id=?`).bind(oid,oid,oid));
 }
 if(type==='refund.succeeded'){
   statements.push(db.prepare("UPDATE checkouts SET status='refunded',settled_at=? WHERE provider_order_id=? OR session_id=(SELECT session_id FROM checkout_links WHERE ref=?)").bind(at,oid,meta.vrt_ref??''));
 }
 const [receipt]=await db.batch(statements);
 if(activate&&receipt.meta.changes){
   const order=await db.prepare("SELECT status FROM orders WHERE provider_order_id=? AND user_id=?").bind(oid,uid).first();
   if(order&&order.status!=='refunded'){
     await recordWorkerEvent(env,'checkout_completed','/api/pay/webhook',
       {plan_id:tier,order_id:await workerEventId(['order',oid])},await workerEventId(['checkout_completed',oid]));
   }
 }
 if(receipt.meta.changes&&(type==='refund.succeeded'||charge||type==='order.completed')){
   const name=type==='refund.succeeded'?'refund':'purchase',ref=await workerEventId(['order',oid]);
   const amount=name==='refund'?cents(d.refundedAmount??d.amount):price;
   await recordWorkerEvent(env,name,'/api/pay/webhook',{plan_id:tier,offer_id:tier,amount_usd:amount===null?null:amount/100,order_id:ref},
      await workerEventId([name,oid,d.paymentId??(charge?eid:'once')]));
 }
 return ok();
}
