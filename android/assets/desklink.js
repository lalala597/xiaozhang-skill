'use strict';
const requests=new Map()
window.deskDone=id=>{
 const output=window.DeskLink.result(id),f=requests.get(id);requests.delete(id)
 if(f)f(output)
}
window.fromDesk=(route,payload={},signal)=>new Promise((resolve,reject)=>{
 const id=crypto.randomUUID()
 if(signal)signal.addEventListener('abort',()=>{requests.delete(id);reject(new DOMException('取消','AbortError'))},{once:true})
 requests.set(id,raw=>{
  try{
   const out=JSON.parse(raw);if(!out||(out.error&&!(route==='canvas-save'&&payload.op==='delete'&&out.lastBoard)))throw Error(out?.error||'未连接')
   if(route==='canvas'||route==='open'||route==='recent'||route==='thread'){
    window.deskOffline=!!out._cached
    document.querySelectorAll('.deskState').forEach(a=>a.textContent=out._cached?'离线副本':'已同步')
   }
   resolve(out)
  }catch(e){reject(e)}
 })
 window.DeskLink.request(id,route,JSON.stringify(payload))
})
