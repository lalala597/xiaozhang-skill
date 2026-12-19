const equal=(x,y)=>x===y||JSON.stringify(x)===JSON.stringify(y)
export const empty=()=>({nodes:[],edges:[],strokes:[],chats:{}})
const indexed=(a,k)=>new Map(a.map(v=>[v[k],v]))
// Keep the existing desktop coordinates. Move the old independent page as a unit.
export function beside(sheet,desk){
 if(!desk||!(desk.nodes.length||desk.strokes.length))return sheet
 function bounds(b){
  let left=Infinity,right=-Infinity
  for(const n of b.nodes){left=Math.min(left,n.position.x);right=Math.max(right,n.position.x+385)}
  for(const s of b.strokes)if(!s.owner)for(const [x] of s.points){left=Math.min(left,x);right=Math.max(right,x)}
  return {left,right}
 }
 const dx=Math.max(0,bounds(desk).right+148-bounds(sheet).left)
 if(!dx)return sheet
 return {...sheet,nodes:sheet.nodes.map(n=>({...n,position:{...n.position,x:n.position.x+dx}})),
  strokes:sheet.strokes.map(s=>s.owner?s:{...s,points:s.points.map(([x,...p])=>[x+dx,...p])})}
}
const SCALAR_KEYS=new Set(['shape','tag','art','artPicked','icon','mark','id','color','label','kind','owner','k','tid','by','source','time','role','seq','threadTitle'])
function fields(base,a,b,key=''){
 if(equal(base,a)||equal(a,b))return b
 if(equal(base,b)||!b)return a
 if(!a)return b
 if([a,b].every(x=>typeof x==='object'&&!Array.isArray(x))){
  const out={}
  for(const k of new Set([...Object.keys(a),...Object.keys(b)])){
   const v=fields(base?.[k],a[k],b[k],k)
   if(v!==undefined)out[k]=v
  }
  return out
 }
 if(Array.isArray(a)&&Array.isArray(b)){
  const n=base?.length||0
  if(equal(a.slice(0,n),base||[])&&equal(b.slice(0,n),base||[]))return [...b,...a.slice(n)]
  return [...b,...a.filter(v=>!b.some(w=>equal(v,w)))]
 }
 if(typeof a==='string'&&typeof b==='string')return SCALAR_KEYS.has(key)?a:[b,a].filter(Boolean).join('\n')
 return a
}
function mergeLegend(base,a,b){
 if(equal(base,a)||equal(a,b))return b
 if(equal(base,b))return a
 if(!a)return undefined
 if(!b)return a
 const bMap=new Map((Array.isArray(base?.items)?base.items:[]).map(x=>[x?.id,x]))
 const aMap=new Map((Array.isArray(a?.items)?a.items:[]).map(x=>[x?.id,x]))
 const rMap=new Map((Array.isArray(b?.items)?b.items:[]).map(x=>[x?.id,x]))
 const items=[]
 for(const id of new Set([...rMap.keys(),...aMap.keys()])){
  if(!id)continue
  const vx=bMap.get(id),ax=aMap.get(id),rx=rMap.get(id)
  const m=equal(ax,vx)?rx:equal(rx,vx)||equal(ax,rx)?ax:ax&&rx?fields(vx,ax,rx,'legendItem'):ax||rx
  if(m)items.push(m)
 }
 return items.length?{items:items.slice(0,6)}:undefined
}
export function reconcile(base,local,remote){
 const out={...remote,chats:fields(base.chats,local.chats,remote.chats)}
 const leg=mergeLegend(base?.legend,local?.legend,remote?.legend)
 if(leg?.items?.length)out.legend=leg
 else delete out.legend
 for(const kind of ['strokes','nodes','edges']){
  const k=kind==='strokes'?'k':'id',before=indexed(base[kind],k),here=indexed(local[kind],k),there=indexed(remote[kind],k)
  const owners=kind==='nodes'?new Set(out.strokes.map(s=>s.owner)):null
  const values=[]
  for(const id of new Set([...there.keys(),...here.keys()])){
   const a=here.get(id),b=there.get(id),v=before.get(id)
   let item=equal(a,v)?b:equal(b,v)||equal(a,b)?a:a&&b?{...b,...a,...(kind==='strokes'?{}:{data:fields(v?.data,a.data,b.data)}),...(kind==='nodes'?{position:equal(a.position,v?.position)?b.position:a.position}:{})}:a||b
   if(!item&&owners?.has(id))item=a||b
   if(item)values.push(item)
  }
  out[kind]=values
 }
 const ids=new Set(out.nodes.map(n=>n.id))
 out.edges=out.edges.filter(e=>ids.has(e.source)&&ids.has(e.target))
 return out
}
