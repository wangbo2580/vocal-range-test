import privacy from '../content/privacy.json'
import terms from '../content/terms.json'
import cookies from '../content/cookies.json'
import refund from '../content/refund.json'
import policy from '../content/refund_policy.json'
import contact from '../content/contact.json'
import {isPreviewDeployment} from '../lib/site-config'
import {Rich} from './native/richtext'
import {StorageChoice} from './RangeStorage'
import SupportForm from './SupportForm'
import art from './art.json'
import {SiteEvents} from './SiteEvents'
export const supportPages:Record<string,typeof privacy>={'/contact/':contact,'/refund/':refund,'/privacy/':privacy,'/terms/':terms,'/cookies/':cookies,'/refund-policy/':policy}
export function supportMeta(route:string){
 const {title,description}=supportPages[route]
 return {title,description,alternates:{canonical:'https://vocalrangetest.tools'+route},robots:{index:false,follow:!isPreviewDeployment()}}
}
export default function SupportPage({route}:{route:string}){
 const page=supportPages[route],isRefund=route==='/refund/',form=isRefund||route==='/contact/'
 return <html lang="en"><head><link rel="stylesheet" href="/studio.css"/><link rel="stylesheet" href="/instruments.css"/><link rel="stylesheet" href="/support.css"/></head>
 <body className="A"><header><div className="bar flex items-center justify-between"><a className="brand flex items-center" href="/"><span dangerouslySetInnerHTML={{__html:art.logo}}/>Vocal Range Test</a><a href="/practice/">My practice</a></div></header>
 <main className="support"><p className="mini">Vocal Range Test · 21 Dec 2026</p><h1>{page.h1}</h1><p className="lead">{page.heroText}</p>
 <p><a href="mailto:hello@vocalrangetest.tools">hello@vocalrangetest.tools</a></p>
 {form&&<SupportForm refund={isRefund}/>}
 {route==='/cookies/'&&<StorageChoice/>}
 {route==='/refund-policy/'&&<a className="primary" href="/refund/">Request a refund</a>}
 {page.sections.map(s=><section key={s.id} id={s.id}><h2>{s.title}</h2><Rich text={s.body}/></section>)}
 </main><div className="subnav" dangerouslySetInnerHTML={{__html:art.foot}}/>{!isPreviewDeployment()&&<SiteEvents/>}</body></html>
}
