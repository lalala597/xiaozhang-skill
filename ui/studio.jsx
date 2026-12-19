import React,{useRef,useState,useMemo,useEffect,useLayoutEffect,useCallback,memo} from 'react'
import {createRoot} from 'react-dom/client'
import {ReactFlow,ReactFlowProvider,Handle,Position,ConnectionMode,Background,BaseEdge,EdgeLabelRenderer,getBezierPath,useReactFlow,applyNodeChanges,applyEdgeChanges,SelectionMode,ViewportPortal} from '@xyflow/react'
import {Plus,Library,Hand,MousePointer2,PenLine,Eraser,Undo2,Redo2,Maximize,Minus,Search,Folder,ArrowUpRight,ArrowRight,MessageCircle,GitFork,ArrowDown,ArrowUp,BookOpen,Layers,Link2,X,Check,RefreshCw,MoreHorizontal,Trash2,ChevronRight,ChevronDown,Pencil,FilePenLine,Map as MapIcon,CornerDownLeft,Unlink,Scan,Expand,Shrink,Send,Merge,SquareDashedMousePointer,StickyNote,Sparkles,Volume2,Copy,Sticker} from 'lucide-react'
import '@xyflow/react/dist/style.css'
import './board.css'
import {Reader} from './reader.jsx'
import {defaultPen,resetTool,Marks,Surface,Dock,DrawExtras} from './pens.jsx'
import {FileUp,FileDown,Presentation,PenTool,SquarePen,Monitor,PanelTopOpen,Ellipsis,FilePlus,FileText,MoveRight,Minimize2} from 'lucide-react'
import {PdfBoard} from './pdf.jsx'
const offline=!!window.tabletMode
const paired=!offline&&!!window.DeskLink
import {related} from './discover.js'
import {buildInspect,applyLocalOps,undoLocalOp,shortMaps,formatActor,formatOpTime} from './ops_core.js'
const DshPanel=()=>null
import {TINT,VALID_SHAPES,ALL_ART_SET,VALID_REL_ICONS,PRESET_REL_LABELS,sanitizeLegend,TagMark,RelIcon,PaperStylePicker,LegendSection,ArtPicker,RelationPicker,StickerPanel} from './stickers.jsx'
import {WritePanel,readWriterState,saveWriterState} from './writer.jsx'
const api=window.workspace, key=()=>crypto.randomUUID(), clip=(s,n)=>s?.length>n?s.slice(0,n-1)+'…':s||''
const sourceKey=r=>{
 if(r&&r.tid&&r.line!=null){
  const role=r.role||(r.by&&r.by!=='我'&&r.by!=='AI'?'assistant':r.by==='AI'||r.by==='AI 原答'?'assistant':'user')
  const fullLen=(r.full||'').length
  const hasExplicitSlice=Array.isArray(r.slice)&&r.slice.length===2&&(r.slice[0]!==0||r.slice[1]!==fullLen)
  const legacySlice=!hasExplicitSlice&&typeof r.k==='string'&&/:(\d+)-(\d+)$/.exec(r.k)
  const sl=hasExplicitSlice?('slice:'+r.slice[0]+':'+r.slice[1]):(legacySlice?('legacy:'+legacySlice[1]+'-'+legacySlice[2]):'full')
  return 'chat:'+r.tid+':'+r.line+':'+role+':'+sl
 }
 return 'k:'+(r?.k||r?.id||'')
}
const sameRef=(a,b)=>{
 if(!a||!b)return false
 if(a.tid&&a.line!=null&&b.tid&&b.line!=null)return sourceKey(a)===sourceKey(b)
 return !!(a.k&&b.k&&a.k===b.k)
}
let kb,lib,seed
const tint=TINT
const ptrs={r:Position.Right,l:Position.Left,t:Position.Top,b:Position.Bottom}
const classify=t=>[['聆听|扮演','talk'],['信息输入','filter'],['目标','arrows'],['痛苦','planet'],['适用范围','scale'],['用户画像','scene'],['溯源','book'],['自洽','bulb'],['腾出','mug'],['选择简单','pen'],['IPO','blocks'],['压缩','box'],['原子','chain']].find(([s])=>new RegExp(s).test(t))?.[1]||'note'
const BoardMeta=React.createContext([])
function Art({name,ix=0}){return <span className="scrap" dangerouslySetInnerHTML={{__html:api.ink(name,ix%4)}}/>}
function B({icon:I,tip,children,active,onClick,className='',...p}){return <button type="button" title={tip} aria-label={tip||undefined} className={'bx '+(active?'on ':'')+className} onClick={onClick} {...p}>{I&&<I size={18} strokeWidth={1.9}/>}{children}</button>}
const caption=c=>c.src==='Codex 对话'&&c.tid&&c.label?(api.get().theme(c)[0]||c.src):c.src
const raw=c=>({k:c.k||c.id,by:c.by,source:c.time+' · '+caption(c),text:c.q,full:c.full,art:c.art,tid:c.tid,line:c.line,time:c.time,role:c.role,slice:c.slice||undefined,seq:c.seq??undefined,totalUser:c.totalUser??undefined,threadTitle:c.threadTitle||undefined})
const orig=d=>(d.books||[]).map(k=>kb[k]).filter(Boolean)
const evidence=d=>[...orig(d).flatMap(k=>k.lines.length?k.lines:[{k:k.k,by:k.tag,source:k.file,text:k.text}]),...d.refs]
const known=d=>orig(d).flatMap(a=>a.links)
const brief=d=>[d.title,d.note].filter(Boolean).join('\n')
function node(title,x,y,d={}){
 return {id:key(),type:'memo',position:{x,y},data:{title,art:'note',note:'',color:0,books:[],refs:[],...d}}
}
function fromBook(b,x,y,params){
 return node(b.title,x,y,{books:[b.k],art:classify(b.title),origin:b.tag,color:1,...params})
}
function edge(s,t,label='',extra={}){
 return {id:key(),type:'thread',source:s,target:t,sourceHandle:'r',targetHandle:'l',data:{label,why:'',...extra}}
}
function startBoard(){return empty()}
const Card=memo(function Card({id,data:d,selected}){
 const legendItems=React.useContext(BoardMeta)
 const quote=d.reading&&d.refs.find(r=>r.at),chatRef=!quote&&d.refs.find(r=>r.tid),hero=d.hero,sources=evidence(d),n=sources.length,notes=orig(d),hit=notes[0],onlyQuotes=sources.every(r=>r.by==='我')
 const places=new Set(d.refs.map(r=>r.tid).filter(Boolean)).size
 const t=d.note||(!d.books.length&&sources.length&&!d.refs[0].text.startsWith(d.title.replace(/…$/,''))?d.refs[0].text:'')
 const chatOrigin=chatRef?((chatRef.role==='assistant'||chatRef.by==='AI 原答'?'AI 原答':'原话')+(chatRef.time?' · '+chatRef.time.slice(5):'')+(chatRef.seq?' · #'+chatRef.seq:'')):''
 const shape=VALID_SHAPES.has(d.shape)?d.shape:'square'
 const tagItem=d.tag?legendItems.find(x=>x.id===d.tag):null
 const artName=d.artPicked?(d.art==='none'?'':d.art):(onlyQuotes&&n>0&&d.origin==='聊天摘录'?'talk':(d.art==='none'?'':d.art))
 const colorTone=Number.isInteger(d.color)&&tint[d.color]?d.color:0
 return <div className={'sticky shape-'+shape+(selected?' picked':'')+(hero?' hero':'')+(d.folded?' folded':'')+(d.paper?' handSheet':'')+(d.typed?' typedText':'')+(tagItem?' tagged tag-mark-'+tagItem.mark:'')+(artName?' hasArt':'')} style={{'--sheet':tint[colorTone]}} data-note={id}>
 <div className="tape"/>
 {shape==='fold'&&<>
  <span className="foldEdgeT" aria-hidden="true"/>
  <span className="foldEdgeR" aria-hidden="true"/>
  <svg className="foldEar" width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><polygon points="1,1 1,19 19,19" fill="#fffdf5" stroke="#263430" strokeWidth="1.5" strokeLinejoin="round"/></svg>
 </>}
 {shape==='tab'&&<div className="folderTab" aria-hidden="true">{tagItem?<><TagMark mark={tagItem.mark} size={10}/><span>{tagItem.label||'分类'}</span></>:<><i/><i/></>}</div>}
 <div className="meta">
  {tagItem&&shape!=='tab'&&<span className="cardTag"><TagMark mark={tagItem.mark} size={10}/><span>{tagItem.label||'分类'}</span></span>}
  <span className={'metaOrigin'+(quote?' rdLabel':'')}>{quote?quote.by+' · '+quote.time?.slice(5):chatOrigin?chatOrigin:(onlyQuotes&&n>0&&d.origin==='聊天摘录'?'我的原话':d.origin)||hit?.tag||'便签'}</span>
  {d.paper&&artName&&<span className="cardArt miniArt" aria-hidden="true"><Art name={artName} ix={colorTone}/></span>}
  <button className="fold nodrag" onClick={e=>{e.stopPropagation();commands.fold(id)}} title={d.folded?'展开下游':'收起下游'}>{d.folded?<Expand size={15}/>:<Shrink size={15}/>}</button>
 </div>
 <div className="cardBody">
  <div className="cardText">
   <div className={'memoTitle'+(quote?' rdTitle':'')}>{d.title||(d.paper?'':'写下一个想法')}</div>
   {t&&<div className="snip">{clip(t,82)}</div>}
  </div>
  {!d.paper&&artName&&(!d.typed||d.artPicked)&&<div className="cardArt" aria-hidden="true"><Art name={artName} ix={colorTone}/></div>}
 </div>
 <div className="cardbottom">
 {quote&&(!offline||tablet)&&<button className="sources rdSource nodrag" onClick={e=>{e.stopPropagation();commands.quote(id,quote)}}><BookOpen size={15}/>回原文</button>}
 {chatRef&&!offline&&<button className="sources chatOriginBtn nodrag" onClick={e=>{e.stopPropagation();commands.origin(id,chatRef)}}><CornerDownLeft size={14}/>回原话</button>}
 <button className="sources nodrag" onClick={e=>{e.stopPropagation();commands.read(id)}}>{n&&quote?<><Layers size={14}/>{n}</>:n?<><Layers size={14}/>{n} 处{onlyQuotes?'原话':'出处'}{places>1?' · '+places+' 场':''}</>:<><BookOpen size={14}/>{hit?'读原文':'打开'}</>}<ChevronRight size={12}/></button>
 <button className="stickerPen nodrag" title="在这张卡上写" onClick={e=>{e.stopPropagation();commands.drawOn(id)}}><PenLine size={15}/></button>
 <button className="bud nodrag" onClick={e=>{e.stopPropagation();commands.branch(id)}} title="接一张便签"><Plus size={16}/></button>
 </div>
 {Object.entries(ptrs).map(([k,p])=><Handle key={k} id={k} position={p} type="source" className="socket" title="拖到另一张卡连线，拖到空白处分叉"/>)}
 </div>
})
let commands={}
const Thread=memo(function Thread(p){
 const [d,x,y]=getBezierPath({...p,curvature:.38}),highlight=p.selected,tag=p.data?.label
 const relIcon=VALID_REL_ICONS.has(p.data?.icon)?p.data.icon:''
 const isCounter=relIcon==='counter'
 const stroke=highlight?'#146655':p.data.guess?'#9b7352':isCounter?'#9e3a2b':'#4a6457'
 const markerEnd=highlight?'url(#arr-sel)':p.data.guess?'url(#arr-guess)':isCounter?'url(#arr-rust)':'url(#arr-ink)'
 return <><BaseEdge id={p.id} path={d} interactionWidth={22} markerEnd={markerEnd} style={{stroke,strokeWidth:highlight?3.5:isCounter?2.4:2.1,strokeDasharray:p.data.guess?'6 6':''}}/>
 <EdgeLabelRenderer><button className={'relation nodrag nopan '+(highlight?'chosen ':'')+(p.data.guess?'maybe ':'')+(isCounter?'counter ':'')+(relIcon?'hasIcon ':'')+(!tag&&!relIcon?'empty':'')} data-wire={p.id} style={{transform:'translate(-50%,-50%) translate('+x+'px,'+y+'px)'}} onClick={e=>{e.stopPropagation();commands.relate(p.id)}} title={p.data.why||tag||'命名关系'}>{relIcon&&<RelIcon id={relIcon} size={14}/>}{tag?<span className="relText">{clip(tag,10)}</span>:!relIcon&&<Plus size={14}/>}{!isCounter&&<ArrowRight className="relDir" size={12} style={{transform:'rotate('+Math.atan2(p.targetY-p.sourceY,p.targetX-p.sourceX)+'rad)'}}/>}</button></EdgeLabelRenderer></>
})
const nt={memo:Card},et={thread:Thread}
const distinct=values=>Array.from(new Set(values))
function filterVisible(doc){
 let hides=new Set,roots=doc.nodes.filter(n=>n.data.folded)
 if(!roots.length)return hides
 const outgoing=new Map, incoming=new Set
 for(let e of doc.edges){if(!outgoing.has(e.source))outgoing.set(e.source,[]);outgoing.get(e.source).push(e.target);incoming.add(e.target)}
 const walk=(ids,stop)=>{
  const visited=new Set
  while(ids.length){
   let id=ids.pop();if(visited.has(id))continue
   visited.add(id)
   if(!stop.has(id))ids.push(...(outgoing.get(id)||[]))
  }
  return visited
 }
 const cut=new Set(roots.map(n=>n.id)),open=walk(doc.nodes.filter(n=>!incoming.has(n.id)).map(n=>n.id),cut)
 for(let r of roots){
  if(hides.has(r.id))continue
  let subs=walk([r.id],new Set())
  for(let id of subs)if(id!==r.id&&!open.has(id))hides.add(id)
  if(!open.has(r.id)&&!Array.from(subs).some(i=>open.has(i)))open.add(r.id)
 }
 return hides
}
const cleanDoc=doc=>({...doc,nodes:doc.nodes.map(({id,position,data,type})=>({id,position,data,type})),edges:doc.edges.map(({selected,...r})=>r)})
import {empty,beside,reconcile} from './reconcile.js'
const tablet=!!window.PaperDevice
const request=tablet?window.fromDesk:api.api
const boardKey=id=>id==='main'?'shared':'shared-'+id
const camKey=id=>id==='main'?'xyCamera':'xyCamera:'+id
const pendingKey=id=>'pendingMap:'+id
const newBoardId=()=>'b-'+key().replace(/-/g,'').slice(0,16)
const readNative=k=>{const v=window.PaperDevice.load(k);if(v==='read-error')throw Error('暂时无法读到本机画板');return v?JSON.parse(v):null}
function readCamera(id){try{return JSON.parse(localStorage.getItem(camKey(id)))}catch{return null}}
function saveCamera(id,vp){try{localStorage.setItem(camKey(id),JSON.stringify(vp))}catch{}}
function readPending(id){try{const v=localStorage.getItem(pendingKey(id))||(id==='main'?localStorage.getItem('pendingMap'):null);return v?JSON.parse(v):null}catch{return null}}
let boardIndex=null,metaBusy=false
// A conflict carries the server's current revision. It is not a write receipt.
function accepted(r,id,rev){
 return !!r&&!r.conflict&&!r.deleted&&!r.missing&&!r.error&&!r._cached&&
  (r.id===id||(!tablet&&offline&&!r.id))&&r.rev===Math.max(0,rev)+1
}
function readIndex(){
 const idx=readNative('boards-index')
 if(!idx)return null
 if(!Array.isArray(idx.boards)||!idx.boards.length)throw Error('画板目录读取失败，已保留原文件')
 if(!Array.isArray(idx.pendingDeletes))idx.pendingDeletes=[]
 return idx
}
function saveIndex(idx,sync=true){
 if(!tablet||!idx)return
 const raw=JSON.stringify(idx)
 if(!sync&&window.PaperDevice.keepAsync)window.PaperDevice.keepAsync('boards-index',raw)
 else if(!window.PaperDevice.keep('boards-index',raw))throw Error('画板目录保存失败')
}
const opsKey=id=>id==='main'?'ops-log':'ops-log-'+id
function readLocalOps(id){
 if(!tablet){
  try{const v=JSON.parse(localStorage.getItem(opsKey(id))||'[]');return Array.isArray(v)?v:[]}catch{return []}
 }
 try{const v=readNative(opsKey(id));return Array.isArray(v)?v:[]}catch{return []}
}
function writeLocalOps(id,ops,sync=false){
 const trimmed=Array.isArray(ops)?ops.slice(0,80):[]
 if(!tablet){
  try{localStorage.setItem(opsKey(id),JSON.stringify(trimmed))}catch{}
  return
 }
 try{
  const raw=JSON.stringify(trimmed)
  if(!sync&&window.PaperDevice.keepAsync)window.PaperDevice.keepAsync(opsKey(id),raw)
  else window.PaperDevice.keep(opsKey(id),raw)
 }catch{}
}
function appendLocalOp(id,op,sync=true){
 if(!op||!op.opId)return
 let list=readLocalOps(id).filter(x=>x&&x.opId!==op.opId)
 list.unshift(op)
 if(op.undoOf){
  list=list.map(x=>x&&x.opId===op.undoOf&&!x.undoneBy?{...x,undoneBy:op.opId,undoneAt:op.ts}:x)
 }
 writeLocalOps(id,list,sync)
}
function pendingOpsForSync(id){return tablet?readLocalOps(id).filter(x=>x&&x.pendingSync):[]}
function markOpsSynced(id,sentIds){
 if(!sentIds?.length)return
 const set=new Set(sentIds)
 const cur=readLocalOps(id)
 let changed=false
 const next=cur.map(x=>{if(x&&x.pendingSync&&set.has(x.opId)){changed=true;const c={...x};delete c.pendingSync;return c}return x})
 if(changed)writeLocalOps(id,next,false)
}
const live={id:'main',queue:null,rev:0,base:null,active:false,error:'',closed:false,gen:0}
let lastWriteOutcome={gen:0,bid:'',rev:0,result:'',error:''}
let updateStatus=()=>{},canReceive=()=>false,showRemote=()=>{},updateBoards=()=>{},onBoardGone=()=>{},timer,retry,cpTimer,lastInkAt=0
const same=(x,y)=>x===y||(!!x&&!!y&&(x.nodes?.length??-1)===(y.nodes?.length??-1)&&(x.edges?.length??-1)===(y.edges?.length??-1)&&(x.strokes?.length??-1)===(y.strokes?.length??-1)&&JSON.stringify(x)===JSON.stringify(y))
const saved=()=>tablet?(window.DeskLink?'已同步':'已存本机'):'已保存'
const sortBoards=list=>list.sort((a,b)=>(b.updated||0)-(a.updated||0)||(b.created||0)-(a.created||0)||a.id.localeCompare(b.id))
// An intentional deletion on another device must not erase an unsent edit.
const localDraftTitle='别处已删除 · 本机草稿'
function desktopBoards(boards,deletedIds=[]){
 const out=[...boards]
 for(const id of deletedIds){
  const pending=readPending(id)
  if(pending?.board)out.push({id,title:localDraftTitle,rev:pending.rev,nodes:pending.board.nodes.length,strokes:pending.board.strokes.length,localOnly:true})
 }
 return out
}
function openLocalDraft(remote){
 if(!remote.deleted)return remote
 const pending=readPending(remote.id)
 return pending?.board?{...remote,deleted:false,rev:pending.rev,board:pending.base||pending.board,localOnly:true}:remote
}
function protectDraft(){
 if(!live.queue)return false
 if(flushCheckpoint())updateStatus('别处已删除 · 仅存本机')
 return true
}
function mergeBoards(serverBoards,deletedIds=[]){
 if(!Array.isArray(serverBoards))return
 if(!tablet){updateBoards(desktopBoards(serverBoards,deletedIds));return}
 if(!boardIndex)return
 const prevSig=JSON.stringify(boardIndex)
 const serverDel=new Set(deletedIds)
 boardIndex.pendingDeletes=(boardIndex.pendingDeletes||[]).filter(id=>!serverDel.has(id))
 const pendingDel=new Set(boardIndex.pendingDeletes)
 const prev=new Map(boardIndex.boards.map(b=>[b.id,b]))
 const next=[],seen=new Set()
 for(const sb of serverBoards){
  if(pendingDel.has(sb.id))continue
  const old=prev.get(sb.id),item={...sb}
  if(old?.dirtyTitle){item.title=old.title;item.dirtyTitle=true}
  if(old?.dirty){item.dirty=true;item.nodes=old.nodes;item.strokes=old.strokes;item.updated=Math.max(sb.updated||0,old.updated||0)}
  next.push(item);seen.add(sb.id)
 }
 for(const old of boardIndex.boards){
  if(seen.has(old.id)||pendingDel.has(old.id))continue
  if(serverDel.has(old.id)&&((old.id===live.id&&live.queue)||old.dirty||readNative(boardKey(old.id))?.dirty)){
   next.push({...old,title:localDraftTitle,dirty:true,localOnly:true,dirtyTitle:false})
  }else if(!serverDel.has(old.id)&&(old.pending==='create'||old.dirty))next.push(old)
  else if(old.id!==live.id)window.PaperDevice.drop?.(boardKey(old.id))
 }
 if(!next.length)return
 sortBoards(next)
 boardIndex.boards=next
 if(JSON.stringify(boardIndex)!==prevSig){saveIndex(boardIndex,false);updateBoards([...next])}
}
function checkpoint(sync=false,id=live.id,rev=live.rev,queue=live.queue,base=live.base){
 const data={rev,board:queue||base,dirty:!!queue,base:queue?base:undefined}
 if(tablet){
  const k=boardKey(id),raw=JSON.stringify(data)
  if(!sync&&window.PaperDevice.keepAsync)window.PaperDevice.keepAsync(k,raw)
  else if(!window.PaperDevice.keep(k,raw))throw Error('无法保存到平板')
  if(boardIndex){
   const entry=boardIndex.boards.find(b=>b.id===id)
   if(entry){
    const nextDirty=!!queue,nextNodes=queue?queue.nodes.length:entry.nodes,nextStrokes=queue?queue.strokes.length:entry.strokes
    if(entry.dirty!==nextDirty||entry.rev!==rev||entry.nodes!==nextNodes||entry.strokes!==nextStrokes){
     entry.dirty=nextDirty;entry.rev=rev
     if(queue){entry.nodes=nextNodes;entry.strokes=nextStrokes;entry.updated=Date.now()/1000;sortBoards(boardIndex.boards)}
     saveIndex(boardIndex,sync);updateBoards([...boardIndex.boards])
    }
   }
  }
 }else{
  if(queue)localStorage.setItem(pendingKey(id),JSON.stringify(data))
  else localStorage.removeItem(pendingKey(id))
  if(id==='main')localStorage.removeItem('pendingMap')
 }
}
function flushCheckpoint(){
 clearTimeout(cpTimer)
 if(live.queue)try{checkpoint(true);live.error=''}catch{live.error='本机保存失败';updateStatus(live.error);return false}
 return true
}
async function flushMeta(){
 if(!tablet||!boardIndex||metaBusy||live.closed)return
 metaBusy=true
 try{
  for(const did of [...(boardIndex.pendingDeletes||[])]){
   if(live.closed)return
   const r=await request('canvas-save',{op:'delete',id:did})
   if(r.ok||r.deleted||r.lastBoard){
    boardIndex.pendingDeletes=boardIndex.pendingDeletes.filter(x=>x!==did)
    saveIndex(boardIndex,false)
    if(r.boards)mergeBoards(r.boards,r.deletedIds||[])
   }
  }
  for(const b of [...boardIndex.boards]){
   if(live.closed)return
   if(!b.dirtyTitle||b.pending==='create')continue
   const sent=b.title
   const r=await request('canvas-save',{op:'rename',id:b.id,title:sent})
   const cur=boardIndex.boards.find(x=>x.id===b.id)
   if(r.ok||r.deleted||r.missing){
    if(cur&&cur.title===sent)delete cur.dirtyTitle
    saveIndex(boardIndex,false)
    if(r.boards)mergeBoards(r.boards,r.deletedIds||[])
   }
  }
 }catch{}
 finally{metaBusy=false}
}
async function syncDirtyOthers(){
 if(!tablet||!boardIndex||metaBusy||live.closed||(lastInkAt>0&&performance.now()-lastInkAt<2500))return
 metaBusy=true
 try{
  for(const b of [...boardIndex.boards]){
   if(live.closed||b.localOnly||b.id===live.id||(!b.dirty&&b.pending!=='create'))continue
   let st;try{st=readNative(boardKey(b.id))}catch{continue}
   if(!st)continue
   if(!st.dirty&&b.pending!=='create'){
    const cur=boardIndex.boards.find(x=>x.id===b.id)
    if(cur){cur.dirty=false;delete cur.pending;saveIndex(boardIndex,false);updateBoards([...boardIndex.boards])}
    continue
   }
   const sentTitle=b.title,gen=live.gen
   const stillCurrent=()=>{
    if(gen!==live.gen||b.id===live.id||live.closed||!boardIndex.boards.some(x=>x.id===b.id))return false
    const now=readNative(boardKey(b.id))
    return now&&now.rev===st.rev&&now.dirty===st.dirty&&same(now.board,st.board)
   }
   const pendOps=pendingOpsForSync(b.id)
   const r=await request('canvas-save',{id:b.id,rev:st.rev,board:st.board,title:sentTitle,created:b.created,...(pendOps.length?{ops:pendOps}:{})})
   const still=boardIndex.boards.find(x=>x.id===b.id)
   if(!still||!stillCurrent())break
   if(accepted(r,b.id,st.rev)){
    const raw=JSON.stringify({rev:r.rev,board:st.board,dirty:false})
    if(!window.PaperDevice.keep(boardKey(b.id),raw))continue
    if(pendOps.length)markOpsSynced(b.id,pendOps.map(o=>o.opId))
    still.dirty=false;delete still.pending;if(still.title===sentTitle)delete still.dirtyTitle;still.rev=r.rev
    saveIndex(boardIndex,false)
    if(r.boards)mergeBoards(r.boards,r.deletedIds||[])
    else updateBoards([...boardIndex.boards])
   }else if(r.deleted){
    if(r.boards)mergeBoards(r.boards,r.deletedIds||[])
   }else if(r.conflict){
    const v=await request('canvas',{id:b.id})
    if(!v._cached&&!v.deleted&&!v.missing&&v.id===b.id&&v.rev>st.rev&&stillCurrent()){
     const remote=v.board||empty(),merged=reconcile(st.base||empty(),st.board,remote),stillDirty=!!pendOps.length||!same(merged,remote)
     const raw=JSON.stringify({rev:v.rev,board:merged,dirty:stillDirty,base:stillDirty?remote:undefined})
     if(!window.PaperDevice.keep(boardKey(b.id),raw))continue
     const cur=boardIndex.boards.find(x=>x.id===b.id)
     cur.rev=v.rev;cur.dirty=stillDirty;delete cur.pending;cur.nodes=merged.nodes.length;cur.strokes=merged.strokes.length
     saveIndex(boardIndex,false)
     if(v.boards)mergeBoards(v.boards,v.deletedIds||[])
     else updateBoards([...boardIndex.boards])
    }
   }
  }
 }catch{}
 finally{metaBusy=false}
}
function later(ms){clearTimeout(retry);retry=setTimeout(()=>write(true),ms)}
async function write(pull=false,forcePull=false){
 if(tablet&&!window.DeskLink){if(flushCheckpoint())updateStatus('已存本机');return}
 if(live.active||live.closed||(!live.queue&&!pull))return
 if(pull&&!forcePull&&!document.hidden&&lastInkAt>0&&performance.now()-lastInkAt<2500){later(2600);return}
 const gen=live.gen,bid=live.id
 live.active=true
 try{
  if(pull&&tablet&&(boardIndex?.pendingDeletes?.length||boardIndex?.boards?.some(b=>b.dirtyTitle&&b.pending!=='create'))){
   await flushMeta()
   if(live.closed||live.gen!==gen)return
  }
  if(live.rev<0||pull){
   const v=await request('canvas',{id:bid})
   if(live.closed||live.gen!==gen)return
   if(v._cached)throw Error('offline')
   if(v.deleted&&protectDraft()){
    if(v.boards)mergeBoards(v.boards,v.deletedIds||[])
    return
   }
   if(v.boards)mergeBoards(v.boards,v.deletedIds||[])
   if(v.deleted){
    if(tablet)window.PaperDevice.drop?.(boardKey(bid))
    else localStorage.removeItem(pendingKey(bid))
    onBoardGone((v.boards||boardIndex?.boards||[])[0]?.id||'main',true)
    return
   }
   if(v.missing){
    if(!live.queue){
     const fb=(v.boards||boardIndex?.boards||[])[0]?.id||'main'
     if(fb!==bid){onBoardGone(fb,false);return}
    }
   }else if(v.rev>live.rev){
    if(!forcePull&&!canReceive()){later(1400);return}
    const remote=v.board||empty()
    let doc=remote
    if(live.queue){
     const local=live.rev<0?beside(live.queue,remote):live.queue
     doc=reconcile(live.base||empty(),local,remote)
    }
    const wasEmpty=!live.base?.nodes?.length&&!live.base?.strokes?.length
    const first=live.rev<0||(wasEmpty&&!readCamera(bid))
    live.base=remote;live.rev=v.rev;live.queue=same(doc,remote)&&!pendingOpsForSync(bid).length?null:doc
    showRemote(doc,v.items,first)
    checkpoint(document.hidden)
   }else if(v.rev<live.rev)throw Error('earlier')
   else if(v.items&&canReceive())showRemote(null,v.items,false)
  }
  if(live.queue){
   const board=live.queue,meta=boardIndex?.boards?.find(b=>b.id===bid),sentTitle=meta?.title
   const pendOps=pendingOpsForSync(bid)
   updateStatus(tablet?'同步中':'保存中')
   const payload={id:bid,rev:live.rev,board,...(live.rev<=0&&meta?{title:meta.title,created:meta.created}:{}),...(pendOps.length?{ops:pendOps}:{})}
   const r=await request('canvas-save',payload)
   if(live.closed||live.gen!==gen)return
   if(r.deleted){
    lastWriteOutcome={gen,bid,rev:live.rev,result:'deleted',error:'目标画板已在别处删除'}
    const kept=protectDraft()
    if(r.boards)mergeBoards(r.boards,r.deletedIds||[])
    if(kept)return
    if(tablet)window.PaperDevice.drop?.(boardKey(bid))
    else localStorage.removeItem(pendingKey(bid))
    onBoardGone((r.boards||boardIndex?.boards||[])[0]?.id||'main',true)
    return
   }
   if(r.conflict){lastWriteOutcome={gen,bid,rev:live.rev,result:'conflict',error:'冲突合并中'};updateStatus('正在合并');later(160);return}
   if(r.missing){live.rev=0;lastWriteOutcome={gen,bid,rev:0,result:'missing',error:''};later(160);return}
   if(!accepted(r,bid,live.rev))throw Error('missing acknowledgement')
   if(pendOps.length)markOpsSynced(bid,pendOps.map(o=>o.opId))
   live.base=board;live.rev=r.rev
   if(live.queue===board)live.queue=null
   if(meta){delete meta.pending;if(sentTitle&&meta.title===sentTitle)delete meta.dirtyTitle}
   checkpoint(document.hidden)
   lastWriteOutcome={gen,bid,rev:r.rev,result:'accepted',error:''}
   if(r.boards)mergeBoards(r.boards,r.deletedIds||[])
  }
  if(live.gen===gen){
   updateStatus(live.queue?'保存中':saved())
   if(live.queue)later(320)
   else if(tablet)syncDirtyOthers()
  }
 }catch(e){
  if(!live.closed&&live.gen===gen){
   lastWriteOutcome={gen,bid,rev:live.rev,result:e?.message==='offline'?'offline':'error',error:e?.message||'同步失败'}
   updateStatus(live.error||(live.queue?'已存本机 · 待同步':'离线副本'))
   later(7500)
  }
 }finally{if(live.gen===gen)live.active=false}
}
function saveBoard(doc){
 lastInkAt=performance.now()
 live.queue=cleanDoc(doc)
 clearTimeout(timer);clearTimeout(cpTimer)
 live.error='';updateStatus('保存中')
 cpTimer=setTimeout(()=>{try{checkpoint(false)}catch{live.error='本机保存失败';updateStatus(live.error)}},500)
 timer=setTimeout(()=>write(),1200)
}
document.addEventListener('visibilitychange',()=>{if(document.hidden){flushCheckpoint();write()}})
window.addEventListener('pagehide',()=>{flushCheckpoint();live.closed=true})
window.addEventListener('pageshow',()=>{live.closed=false})
window.addEventListener('beforeunload',e=>{if((!tablet&&live.queue)||live.error){e.preventDefault();e.returnValue=true}})
function Board({initial,initialBoardId,initialBoards}){
 const flow=useReactFlow(),canvas=useRef(),inBox=useRef(false),ref=useRef(initial),[doc,setDoc]=useState(initial),history=useRef({undo:[],redo:[]}),[status,setStatus]=useState(tablet?(!window.DeskLink?'已存本机':live.queue?'待同步':'连接中'):'已保存')
 const [boardId,setBoardId]=useState(initialBoardId),[boards,setBoards]=useState(initialBoards),[renamingId,setRenamingId]=useState(null),[renameText,setRenameText]=useState(''),[deletingId,setDeletingId]=useState(null)
 const paneDelay=useRef(0),pendingCam=useRef(null)
 const [tool,setTool]=useState(offline||(!offline&&location.search.includes('draw=1'))?'pen':'hand'),[panel,setPanel]=useState(()=>!offline&&readWriterState(initialBoardId)?.open?{type:'write'}:null),[selected,setSelected]=useState([]),[z,setZoom]=useState(1)
 const [batchFocus,setBatchFocus]=useState(null),[fromDesk,setFromDesk]=useState(false),[writerSize,setWriterSize]=useState({narrow:false,width:440,height:320})
 const boardReturnRef=useRef(null)
 const [force,bump]=useState(0),trail=useRef(null)
 const [pen,setPenState]=useState(()=>{try{
  if(window.PaperDevice&&!localStorage.getItem('gradeBoot')){
   localStorage.setItem('gradeBoot','1')
   const first={...defaultPen,style:'graphite',lastLead:'graphite'}
   localStorage.setItem('brushSettings',JSON.stringify(first));return first
  }
   const saved=JSON.parse(localStorage.getItem('brushSettings'))
   return saved?{...defaultPen,...saved,prefs:saved.prefs||{}}:defaultPen}catch{return defaultPen}})
 function setPen(v){setPenState(v);try{localStorage.setItem('brushSettings',JSON.stringify(v))}catch{}}
 const [plain,setPlainState]=useState(()=>localStorage.getItem('inkPaper')==='yes'||(offline&&!localStorage.getItem('inkPaper')))
 const setPlain=x=>{setPlainState(x);localStorage.setItem('inkPaper',x?'yes':'no')}
 const [stage,present]=useState(false),[pop,showPop]=useState(false),[pdf,openPDF]=useState(null),[blank,remember]=useState(null),file=useRef()
 const [importPack,receive]=useState(null)
 const penMode=tool==='pen'
 const quiet=offline||plain||paired
 function enterDraw(){setTool('pen');close();pick([]);showPop(false);const next=resetTool(pen);if(next!==pen)setPen(next)}
 function doneDraw(){setTool('hand');const next=resetTool(pen);if(next!==pen)setPen(next)}
 function drawOn(id,coord){
  enterDraw()
  const n=ref.current.nodes.find(n=>n.id===id)
  if(!n)return
  const rec=canvas.current.getBoundingClientRect(),zoom=Math.max(.5,Math.min(2,(rec.width-128)/(n.data.paper?348:275),(rec.height-151)/(n.measured?.height||274)))
  const next={x:rec.width*.5-(n.position.x+(n.data.paper?170:128))*zoom,y:rec.height*.5-38-(n.position.y+(n.measured?.height||266)/2)*zoom,zoom}
  flow.setViewport(next,{duration:quiet?0:185})
 }
 function addPaper(){
  let pt=point(),loc=emptySpot({x:pt.x-166,y:pt.y-135})
  for(let i=0;i<80&&allnodes.some(n=>loc.x+356>n.position.x&&loc.x<n.position.x+(n.measured?.width||265)+15&&loc.y+282>n.position.y&&loc.y<n.position.y+(n.measured?.height||235)+16);i++)loc.y+=293
  const n=node('',loc.x,loc.y,{paper:true,art:'pen',color:0,origin:'手写便签'})
  addNodes([n],[],false);requestAnimationFrame(()=>drawOn(n.id))
 }
 function clearArea(){
  enterDraw()
  if(blank){flow.setViewport(blank,{duration:quiet?0:200});remember(null);return}
  remember(flow.getViewport())
  const r=canvas.current.getBoundingClientRect()
  let right=0;const anchors=new Map(allnodes.map(n=>[n.id,n.position.x]))
  for(const n of allnodes)right=Math.max(right,n.position.x+(n.measured?.width||350))
  for(const s of doc.strokes)for(let a of s.points)right=Math.max(right,a[0]+(anchors.get(s.owner)||0))
  flow.setViewport({x:-right-130,y:r.height*.45,zoom:1},{duration:quiet?0:200})
 }
 function ink(t,del,patch){lastInkAt=performance.now();update(b=>{let s=b.strokes;if(del?.size)s=s.filter(a=>!del.has(a.k));if(patch?.size)s=s.map(a=>patch.get(a.k)||a);if(t)s=[...s,...(Array.isArray(t)?t:[t])];return {...b,strokes:s}})}
 function saveCopy(){
  const b=cleanDoc(ref.current),leg=sanitizeLegend(b.legend)
  const bag={format:'zhang-paper-1',nodes:b.nodes.map(n=>({...n,data:{...n.data,refs:distinctRefs([...evidence(n.data).map(r=>({k:r.k,source:r.source,text:r.text,by:r.by,time:r.time,tid:r.tid,line:r.line,role:r.role,slice:r.slice,seq:r.seq,threadTitle:r.threadTitle,at:r.at})),...(n.data.refs||[]).map(r=>({...r,full:undefined}))]),books:[],origin:n.data.origin||'便签'}})),edges:b.edges,strokes:b.strokes,...(leg?{legend:leg}:{})}
  const txt=JSON.stringify(bag)
  if(window.PaperDevice)window.PaperDevice.share(txt)
  else{
   const url=URL.createObjectURL(new Blob([txt],{type:'application/json'}))
   const a=document.createElement('a');a.href=url;a.download=(boards.find(b=>b.id===boardId)?.title||'小张的画板')+'-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),3000)
  }
  showPop(false)
 }
 async function importFile(f){
  if(!f)return
  try{
   if(f.size>16000000)throw Error()
   const pack=JSON.parse(await f.text())
   if(pack.format!=='zhang-paper-1'||![pack.nodes,pack.edges,pack.strokes].every(Array.isArray)||(!pack.nodes.length&&!pack.strokes.length))throw Error()
   const ids=new Set(pack.nodes.map(n=>n.id)),str=x=>typeof x==='string'
   for(let n of pack.nodes){
    const d=n.data
    if(!str(n.id)||![n.position.x,n.position.y].every(Number.isFinite)||!str(d.title)||!str(d.note)||!Array.isArray(d.refs)||!d.refs.every(r=>str(r.text)&&str(r.k)&&str(r.by)&&str(r.source))||!Number.isInteger(d.color))throw Error()
    n.data={title:d.title,note:d.note,color:d.color,hero:!!d.hero,paper:!!d.paper,reading:!!d.reading,typed:!!d.typed,folded:!!d.folded,proposal:!!d.proposal,origin:str(d.origin)?d.origin:'便签',art:ALL_ART_SET.has(d.art)?d.art:'note',...(d.artPicked?{artPicked:true}:{}),...(VALID_SHAPES.has(d.shape)?{shape:d.shape}:{}),...(str(d.tag)&&d.tag.trim()?{tag:d.tag.trim().slice(0,24)}:{}),books:[],refs:d.refs.map(r=>({k:r.k,by:r.by,source:r.source,text:r.text,time:str(r.time)?r.time:undefined,tid:str(r.tid)?r.tid:undefined,line:Number.isSafeInteger(r.line)?r.line:undefined,role:r.role==='assistant'||r.role==='user'?r.role:undefined,slice:Array.isArray(r.slice)&&r.slice.length===2&&r.slice.every(Number.isSafeInteger)?r.slice:undefined,seq:Number.isSafeInteger(r.seq)?r.seq:undefined,threadTitle:str(r.threadTitle)?r.threadTitle.slice(0,80):undefined,at:r.at&&/^[wzdgc][a-f0-9]{10,26}$/.test(r.at.id)&&/^[a-f0-9]{20}$/.test(r.at.version)&&[r.at.part,r.at.start,r.at.end].every(Number.isSafeInteger)?r.at:undefined}))}
   }
   for(let s of pack.strokes)if(!str(s.color)||!/^#[0-9a-f]{6}$/i.test(s.color)||!s.points?.length||!s.points.every(a=>Array.isArray(a)&&a.length>=2&&a.every(Number.isFinite))||s.width!=null&&!Number.isFinite(s.width)||s.kind!=null&&!str(s.kind))throw Error()
   for(let e of pack.edges){
    if(!ids.has(e.source)||!ids.has(e.target)||!str(e.data.label)||!str(e.data.why)||(e.data.comment&&!str(e.data.comment))||(e.data.icon!=null&&!str(e.data.icon)))throw Error()
    if(e.data.icon&&!VALID_REL_ICONS.has(e.data.icon))delete e.data.icon
   }
   pack.legend=sanitizeLegend(pack.legend)
   receive(pack);close();showPop(false)
  }catch{msg('请打开从画板导出的文件')}
  file.current.value=''
 }
 function bring(){
  const pack=importPack,remap=new Map(pack.nodes.map(n=>[n.id,key()]))
  let left=Infinity,right=-Infinity
  const ext=(b,add)=>{for(let n of b.nodes)add(n.position.x+(b===doc?370:0));for(let t of b.strokes)if(!t.owner)for(let p of t.points)add(p[0])}
  ext(pack,x=>{left=Math.min(x,left)});ext(doc,x=>{right=Math.max(x,right)})
  const dx=Number.isFinite(right-left)?right-left+122:0
  const nodes=pack.nodes.map(n=>({id:remap.get(n.id),type:'memo',position:{x:n.position.x+dx,y:n.position.y},data:n.data}))
  const edges=pack.edges.map(e=>({...edge(remap.get(e.source),remap.get(e.target),e.data.label,e.data),sourceHandle:ptrs[e.sourceHandle]?e.sourceHandle:'r',targetHandle:ptrs[e.targetHandle]?e.targetHandle:'l'}))
  const strokes=pack.strokes.map(s=>({...s,k:key(),owner:remap.get(s.owner),points:s.owner?s.points:s.points.map(([x,y,f,...rest])=>[x+dx,y,f??.5,...rest])}))
  update(d=>{
   let legend=d.legend
   if(pack.legend?.items?.length){
    const cur=sanitizeLegend(d.legend)?.items||[]
    const seen=new Set(cur.map(x=>x.id))
    const merged=[...cur,...pack.legend.items.filter(x=>!seen.has(x.id))].slice(0,6)
    if(merged.length)legend={items:merged}
   }
   return {...d,nodes:[...d.nodes,...nodes],edges:[...d.edges,...edges],strokes:[...d.strokes,...strokes],...(legend?{legend}:{})}
  })
  pick([]);doneDraw();receive(null);remember(null);setTimeout(()=>window.showWholeBoard(),120)
 }
 useEffect(()=>{window.showWholeBoard=zoomFit;window.loadTransfer=()=>{const t=window.PaperDevice?.takeTransfer();if(t)importFile(new File([t],'paper.json',{type:'application/json'}))};window.readPdf=value=>{if(!value)return;if(value?.error){msg(value.error);return};showPop(false);openPDF(value)};if(window.waitingPdf){const value=window.waitingPdf;window.waitingPdf=null;window.readPdf(value)};window.closeBook=()=>{if(!document.body.classList.contains('boardOn'))return !!api.closeTopDialog?.();if(pdf){if(window.canClosePdf?.()===false)return true;window.PaperDevice?.releasePdf();openPDF(null);return true}if(stage){present(false);return true}if(panel){close();return true}if(tool==='pen'){doneDraw();return true}return false}})
 
 const [busy,setBusy]=useState(false),busyRef=useRef(false),[library,setLibrary]=useState('卡片盒'),[word,setWord]=useState(''),[chatInput,setChatInput]=useState('')
 const [toast,setToast]=useState(''),lastToast=useRef(),[error,setError]=useState('')
 const [libQuery,setLibQuery]=useState(''),[archive,setArchive]=useState([]),[dates,setDates]=useState(api.get().start)
 const [opsVer,bumpOps]=useState(0),[pickedEdge,setPickedEdge]=useState(null)
 const dragging=useRef(false),edits=useRef(''),drawn=useRef(null),presTimer=useRef(null)
 const legendItems=useMemo(()=>sanitizeLegend(doc.legend)?.items||[],[doc.legend])
 const allnodes=doc.nodes,edges=doc.edges,focus=allnodes.find(n=>n.id===selected[0]),panelNode=allnodes.find(n=>n.id===panel?.id)
 const chosen=selected.map(id=>allnodes.find(n=>n.id===id)).filter(Boolean),hidden=useMemo(()=>filterVisible(doc),[doc])
 const wire=panel?.type==='link'?edges.find(e=>e.id===panel?.id):null
 const activeEdge=wire||(pickedEdge?edges.find(e=>e.id===pickedEdge):null)
 const source=activeEdge&&allnodes.find(n=>n.id===activeEdge.source),target=activeEdge&&allnodes.find(n=>n.id===activeEdge.target)
 const isPhone=innerWidth<720
 const msg=t=>{clearTimeout(lastToast.current);setToast(t);lastToast.current=setTimeout(()=>setToast(''),2400)}
 window.fitPaper=zoomFit
 updateStatus=setStatus
 const queueUndo=(v=ref.current)=>{
  const h=history.current;h.undo.push(v);if(h.undo.length>70)h.undo.shift()
  h.redo=[];edits.current=''
 }
 function swap(n,persist=true){ref.current=n;setDoc(n);if(persist)saveBoard(n)}
 function update(fn,group){
  if(!group||edits.current!==group)queueUndo()
  edits.current=group||''
  swap(fn(ref.current))
 }
 const curUserBy=()=>({agent:'user',device:tablet?'tablet':'desktop',entry:tablet?(offline?'tablet':'desk'):'desktop-web',ts:Date.now()/1000})
 function changeNode(id,x,group){const by=curUserBy();update(b=>({...b,nodes:b.nodes.map(n=>n.id===id?{...n,data:{...n.data,...x,by}}:n)}),group)}
 function changeWire(id,x,group){const by=curUserBy();update(b=>({...b,edges:b.edges.map(e=>e.id===id?{...e,data:{...e.data,...x,by}}:e)}),group)}
 function patchSelected(patch,group){
  if(!selected.length)return
  if(selected.length===1){changeNode(selected[0],patch,group);return}
  const by=curUserBy(),ids=new Set(selected)
  update(b=>({...b,nodes:b.nodes.map(n=>ids.has(n.id)?{...n,data:{...n.data,...patch,by}}:n)}),group)
 }
 function patchLegend(next){
  update(b=>{
   const leg=next?sanitizeLegend(next):undefined
   if(leg)return {...b,legend:leg}
   const copy={...b};delete copy.legend
   return copy
  })
 }
 function pickRelation(e,relId,relLabel){
  const cur=e.data?.label||''
  const patch={icon:relId}
  if(!cur||PRESET_REL_LABELS.has(cur))patch.label=relLabel
  changeWire(e.id,patch)
 }
 function keepClear(id,isEdge=false){
  if(!id)return
  requestAnimationFrame(()=>{
   const box=canvas.current
   if(!box||box.clientWidth<=760)return
   const sel=isEdge?'[data-wire="'+CSS.escape(id)+'"]':'[data-note="'+CSS.escape(id)+'"]'
   const el=box.querySelector(sel)
   if(!el)return
   const r=el.getBoundingClientRect(),b=box.getBoundingClientRect(),safeRight=b.right-348
   if(r.right>safeRight){
    const vp=flow.getViewport()
    flow.setViewport({...vp,x:vp.x-(r.right-safeRight)-22},{duration:quiet?0:160})
   }
  })
 }
 function openStickers(){
  showPop(false);doneDraw();api.stopVoice()
  setPanel({type:'stickers'})
  if(pickedEdge)keepClear(pickedEdge,true)
  else if(selected.length===1)keepClear(selected[0],false)
 }
 function undo(dir){
  const h=history.current,u=dir?h.redo:h.undo,v=dir?h.undo:h.redo
  if(!u.length)return
  v.push(ref.current);if(v.length>70)v.shift();const n=u.pop();edits.current='';swap(n);setSelected([]);setPickedEdge(null);setPanel(null)
 }
 function pick(ids){const d=distinct(ids);setSelected(d);if(d.length)setPickedEdge(null)}
 function close(){if(panel?.type==='write')saveWriterState(live.id,{open:false});setPanel(null);setPickedEdge(null);edits.current='';setChatInput('');setError('');api.stopVoice()}
 function read(id,type='read'){setPickedEdge(null);pick([id]);setPanel({type,id});edits.current='';api.stopVoice()}
 function editWire(id){setPickedEdge(null);setPanel({type:'link',id});pick([]);edits.current=''}
 function selectEdge(id){if(panel?.type==='stickers'){setPickedEdge(id);pick([]);keepClear(id,true)}else if(panel?.type==='write'){setPickedEdge(id);pick([])}else editWire(id)}
 function center(id){
  const node=ref.current.nodes.find(n=>n.id===id)
  if(!node)return
  if(hidden.has(id))unfoldAll()
  const v=flow.getViewport(),box=canvas.current,width=box.clientWidth,height=box.clientHeight
  const isW=panel?.type==='write'
  const offsetX=isW&&!writerSize.narrow?writerSize.width/2:(panel&&!isW&&width>760?(panel?.type==='stickers'?160:180):0)
  const offsetY=isW&&writerSize.narrow?writerSize.height/2:0
  flow.setCenter(node.position.x+120+offsetX/Math.max(.5,v.zoom),node.position.y+95+offsetY/Math.max(.5,v.zoom),{zoom:Math.max(.85,Math.min(1.14,v.zoom)),duration:245})
 }
 function point(){
  const r=canvas.current.getBoundingClientRect()
  const isW=panel?.type==='write'
  const dw=isW?(writerSize.narrow?0:writerSize.width):(panel&&r.width>720?(panel?.type==='stickers'?342:380):0)
  const dh=isW&&writerSize.narrow?writerSize.height:0
  return flow.screenToFlowPosition({x:r.x+(r.width-dw)/2,y:r.y+(r.height-dh)/2})
 }
 function emptySpot(at,others=ref.current.nodes){
  let {x,y}=at
  for(let i=0;i<200&&others.some(n=>Math.abs(n.position.x-x)<279&&y<n.position.y+(n.measured?.height||218)+19&&y+235>n.position.y);i++){
   const step=Math.ceil((i+1)/2)
   y=at.y+(i%2===0?1:-1)*step*263
  }
  return {x,y}
 }
 function addNodes(items,wires=[],pan=true){
  if(!items.length)return
  update(b=>({...b,nodes:[...b.nodes,...items],edges:[...b.edges,...wires]}))
  pick(items.map(n=>n.id));setTool('hand')
  if(pan)requestAnimationFrame(()=>center(items[0].id))
 }
 function typeHere(){
  const at=point(),n=node('',at.x-115,at.y-52,{art:'note',typed:true,color:0})
  addNodes([n],[],false);read(n.id,'edit')
  requestAnimationFrame(()=>document.querySelector('.entryTitle')?.focus())
 }
 function newNote(at,from,handle='r'){
  let origin=ref.current.nodes.find(n=>n.id===from)
  if(origin?.data.folded)changeNode(from,{folded:false})
  let p=at||point(),anchor=origin?{x:origin.position.x+385,y:origin.position.y}:null
  let loc=emptySpot(at||anchor||{x:p.x-114,y:p.y-88})
  let n=node('',loc.x,loc.y,{art:'pen',color:origin?(origin.data.color+1)%5:0})
  let e=from?edge(from,n.id):null
  if(e){e.sourceHandle=handle;e.targetHandle={t:'b',l:'r',b:'t',r:'l'}[handle]||'l'}
  addNodes([n],e?[e]:[],true);read(n.id,'edit')
 }
 function link(src,dest,sh='r',th='l',proposal={}){
  if(src===dest)return
  const old=edges.find(e=>e.source===src&&e.target===dest)
  if(old){editWire(old.id);return}
  if(hidden.has(dest))unfoldAll()
  const e=edge(src,dest,'',proposal);e.sourceHandle=sh;e.targetHandle=th
  update(b=>({...b,edges:[...b.edges,e]}));editWire(e.id)
 }
 function remove(ids){
  const removeEdge=e=>!ids.includes(e.source)&&!ids.includes(e.target)
  update(b=>({...b,nodes:b.nodes.filter(n=>!ids.includes(n.id)),edges:b.edges.filter(removeEdge),strokes:b.strokes.filter(t=>!ids.includes(t.owner))}))
  pick([]);close()
 }
 function unfoldAll(){
  update(b=>({...b,nodes:b.nodes.map(n=>n.data.folded?{...n,data:{...n.data,folded:false}}:n)}))
 }
 function fold(id){
  let n=allnodes.find(a=>a.id===id)
  if(!edges.some(e=>e.source===id)){
   if(known(n.data).length){read(id);return}
   msg('从边缘圆点向外拖，就能接出分支');return
  }
  close();changeNode(id,{folded:!n.data.folded});pick([id])
 }
 function branch(id){newNote(null,id)}
 function goOrigin(nodeId,r){
  if(!r?.tid||offline)return
  try{
   const vp=flow.getViewport()
   boardReturnRef.current={boardId:live.id,viewport:vp,nodeId,panel}
   saveCamera(live.id,vp)
  }catch{}
  api.openThreadAt?.({tid:r.tid,line:r.line??null,role:r.role||'user',slice:r.slice||null,text:r.text,k:r.k,returnToBoard:true})
 }
 const keepCardAboveWriter=useCallback(()=>{
  const id=selected[0]
  if(!id||!canvas.current)return
  const n=ref.current.nodes.find(x=>x.id===id)
  if(!n)return
  const box=canvas.current.getBoundingClientRect(),v=flow.getViewport()
  const visH=Math.max(120,box.height-(writerSize.narrow?writerSize.height:0))
  const zoom=Math.max(.55,Math.min(1.05,v.zoom))
  flow.setViewport({x:box.width/2-(n.position.x+130)*zoom,y:visH/2-(n.position.y+95)*zoom,zoom},{duration:quiet?0:150})
 },[selected,writerSize,quiet,flow])
 commands={read,branch,fold,relate:selectEdge,drawOn,origin:goOrigin,quote:(id,r)=>{pick([id]);openReader(r);frameReading([id])}}
 function attachBook(k,owner=null,connect=null){
  let original=kb[k],old=allnodes.find(n=>n.data.books.includes(k))
  if(!original)return
  if(old){
   if(connect&&connect!==old.id&&!edges.find(e=>[e.source,e.target].includes(connect)&&[e.source,e.target].includes(old.id))){
    let a=allnodes.find(n=>n.id===connect)
    link(connect,old.id,'r','l',{existing:true,why:known(a.data).find(l=>l.to===k)?.why||'',label:'原有连接'})
    return
   }
   if(owner&&owner!==old.id){pick([owner,old.id]);close();msg('这张卡已经在图上，两张都选好了。');return}
   center(old.id);read(old.id);return
  }
  if(owner){let old=allnodes.find(n=>n.id===owner);changeNode(owner,{books:[...old.data.books,k]});read(owner);return}
  let parent=allnodes.find(n=>n.id===connect),p=point()
  const loc=emptySpot(parent?{x:parent.position.x+407,y:parent.position.y}:{x:p.x-120,y:p.y-80})
  let n=fromBook(original,loc.x,loc.y,{color:(allnodes.length+1)%5})
  addNodes([n],parent?[edge(connect,n.id,'原有连接',{existing:true,why:known(parent.data).find(l=>l.to===k)?.why||''})]:[])
  close()
 }
 function layoutBatch(items,existingNodes,strokes){
  const groups=new Map()
  items.forEach((item,idx)=>{
   const gk=item.tid||('single-'+idx)
   if(!groups.has(gk))groups.set(gk,[])
   groups.get(gk).push(item)
  })
  const orderedGroups=[...groups.values()].map(arr=>arr.sort((a,b)=>(a.time||'').localeCompare(b.time||'')||((a.line??0)-(b.line??0))||((a.slice?.[0]??0)-(b.slice?.[0]??0))))
  orderedGroups.sort((ga,gb)=>((ga[0].time||'').localeCompare(gb[0].time||'')||((ga[0].line??0)-(gb[0].line??0))))
  let minTop=Infinity,maxRight=-Infinity
  for(const n of existingNodes){minTop=Math.min(minTop,n.position.y);maxRight=Math.max(maxRight,n.position.x+(n.measured?.width||265))}
  const posMap=new Map(existingNodes.map(n=>[n.id,n.position]))
  for(const s of (strokes||[])){
   const p=s.owner?posMap.get(s.owner):null
   for(const pt of (s.points||[])){
    const px=pt[0]+(p?.x||0),py=pt[1]+(p?.y||0)
    minTop=Math.min(minTop,py);maxRight=Math.max(maxRight,px)
   }
  }
  const hasExisting=Number.isFinite(maxRight)&&Number.isFinite(minTop)
  const originX=hasExisting?maxRight+160:120
  let curY=hasExisting?minTop:100
  const colGap=316,rowGap=250,groupGap=140,cols=4
  const taken=[...existingNodes],newCards=[],groupSizes=[]
  for(const grp of orderedGroups){
   groupSizes.push(grp.length)
   for(let j=0;j<grp.length;j++){
    const c=grp[j]
    const rawX=originX+(j%cols)*colGap
    const rawY=curY+Math.floor(j/cols)*rowGap
    const loc=emptySpot({x:rawX,y:rawY},taken)
    const isAi=c.role==='assistant'||c.by==='AI 原答'
    const card=node(clip(c.text,38),loc.x,loc.y,{
     art:c.art||'talk',color:isAi?5:0,refs:[c],note:'',chatCard:true,
     origin:isAi?'AI 原答':'我的原话'
    })
    taken.push(card);newCards.push(card)
   }
   curY+=Math.ceil(grp.length/cols)*rowGap+groupGap
  }
  return {newCards,firstGroupCount:groupSizes[0]||newCards.length}
 }
 function frameNodes(ids,opts={}){
  if(!ids?.length||!canvas.current)return
  if(ids.some(id=>hidden.has(id)))unfoldAll()
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
   const box=canvas.current;if(!box)return
   const nodes=ref.current.nodes.filter(n=>ids.includes(n.id))
   if(!nodes.length)return
   const isW=panel?.type==='write'
   const rw=isW&&!writerSize.narrow?writerSize.width:(panel&&!isW&&box.clientWidth>760?(panel?.type==='stickers'?342:380):0)
   const rh=isW&&writerSize.narrow?writerSize.height:0
   const vw=Math.max(200,box.clientWidth-rw),vh=Math.max(180,box.clientHeight-rh)
   const leftPad=rw===0||box.clientWidth-rw>640?64:16,topPad=56
   const usableW=Math.max(160,vw-leftPad-40),usableH=Math.max(140,vh-topPad-56)
   const boundsOf=arr=>{
    let l=Infinity,t=Infinity,r=-Infinity,b=-Infinity
    for(const n of arr){l=Math.min(l,n.position.x);t=Math.min(t,n.position.y);r=Math.max(r,n.position.x+(n.measured?.width||265));b=Math.max(b,n.position.y+(n.measured?.height||215))}
    return {l,t,r,b}
   }
   const fullB=boundsOf(nodes)
   const fitAllZoom=Math.max(.08,Math.min(1.12,usableW/Math.max(fullB.r-fullB.l,120),usableH/Math.max(fullB.b-fullB.t,120)))
   if(opts.forceAll||(nodes.length<=6&&fitAllZoom>=0.62)){
    flow.setViewport({x:leftPad+usableW/2-(fullB.l+fullB.r)/2*fitAllZoom,y:topPad+usableH/2-(fullB.t+fullB.b)/2*fitAllZoom,zoom:fitAllZoom},{duration:quiet?0:220})
    setBatchFocus(null)
   }else{
    const shown=Math.min(4,Math.max(1,opts.firstGroupCount||4),nodes.length)
    const sub=boundsOf(nodes.slice(0,shown))
    const zoom=Math.max(.72,Math.min(1.0,usableW/Math.max(sub.r-sub.l,265),usableH/Math.max(sub.b-sub.t,215)))
    flow.setViewport({x:leftPad+usableW/2-(sub.l+sub.r)/2*zoom,y:topPad+usableH/2-(sub.t+sub.b)/2*zoom,zoom},{duration:quiet?0:220})
    setBatchFocus({ids,count:nodes.length,shown})
   }
  }))
 }
 async function flushSaveAndReport(timeoutMs=7500){
  if(!flushCheckpoint())return {ok:false,savedLocal:false,synced:false,error:live.error||'本机保存失败'}
  const waitStart=Date.now()
  while(live.active&&Date.now()-waitStart<1200){await new Promise(r=>setTimeout(r,60))}
  if(live.closed)return {ok:false,savedLocal:true,synced:false,error:'画板已关闭'}
  if(!live.queue)return {ok:true,savedLocal:true,synced:!offline,conflict:false}
  const curGen=live.gen,curBid=live.id
  const res=await Promise.race([write(false).then(()=>'done'),new Promise(r=>setTimeout(()=>r('timeout'),timeoutMs))])
  if(live.gen!==curGen||live.id!==curBid)return {ok:false,savedLocal:true,synced:false,error:'目标画板已切换，已保留选材'}
  if(res==='timeout')return {ok:true,savedLocal:true,synced:false,pendingSync:true}
  if(!live.queue&&lastWriteOutcome.result==='accepted')return {ok:true,savedLocal:true,synced:!offline,conflict:false}
  if(lastWriteOutcome.result==='conflict'){
   await Promise.race([write(true,true),new Promise(r=>setTimeout(r,timeoutMs))])
   if(!live.queue&&lastWriteOutcome.result==='accepted')return {ok:true,savedLocal:true,synced:!offline,conflict:false}
   return {ok:false,savedLocal:true,synced:false,conflict:true,error:'画板发生冲突，待合并后可重试（已保留选材）'}
  }
  if(lastWriteOutcome.result==='deleted')return {ok:false,savedLocal:true,synced:false,error:'目标画板已在别处删除，已保留本机草稿与选材'}
  if(lastWriteOutcome.result==='offline'||lastWriteOutcome.result==='error'){
   return {ok:true,savedLocal:true,synced:false,pendingSync:true}
  }
  return {ok:true,savedLocal:true,synced:!live.queue&&!offline}
 }
 function importRefs(list,owner=null,asOne=false){
  const pack=list.filter(Boolean)
  if(!pack.length)return
  let n=allnodes.find(a=>a.id===owner)
  if(n){
   const refs=distinctRefs([...n.data.refs,...pack]);changeNode(n.id,{refs});read(n.id);return
  }
  const taken=[...allnodes],p=point(),newCards=[]
  let existing=[]
  for(let [j,g] of (asOne?[pack]:pack.map(a=>[a])).entries()){
   let c=g[0],old=taken.find(n=>n.data.refs.some(r=>sameRef(r,c)))
   if(old&&!asOne){existing.push(old.id);continue}
   const loc=emptySpot({x:p.x-128+Math.floor(j/3)*320,y:p.y-100+(j%3)*230},taken)
   const item=node(c.title||clip(c.text,38),loc.x,loc.y,{art:c.art||'talk',color:(j+taken.length)%5,refs:g,origin:c.role==='assistant'||c.by==='AI 原答'?'AI 原答':c.by==='AI'?'AI 回答':'聊天摘录'})
   taken.push(item);newCards.push(item)
  }
  close()
  if(newCards.length)addNodes(newCards)
  else if(existing.length){pick(existing);center(existing[0]);msg('这句话已经在画板上')}
 }
 function distinctRefs(a){
  const m=new Map()
  for(const r of a)if(r)m.set(sourceKey(r),r)
  return Array.from(m.values())
 }
 function merge(){
  if(chosen.length<2)return
  if(doc.strokes.some(s=>selected.includes(s.owner))){msg('手写卡请用连线，避免合并时覆盖字迹');return}
  let main=chosen[0],rest=chosen.slice(1),merged=rest.map(n=>n.id)
  const books=distinct(chosen.flatMap(n=>n.data.books))
  let refs=distinctRefs(chosen.flatMap(n=>n.data.refs))
  for(let n of rest)if(!n.data.refs.length&&!n.data.books.length||n.data.books.length&&n.data.title!==orig(n.data)[0]?.title||n.data.note&&!n.data.refs.some(r=>r.text.startsWith(n.data.note))||n.data.edited)refs.push({k:n.id,text:brief(n.data),source:'合并前的便签',by:n.data.origin==='AI 回答'?'AI':'画板'})
  let es=[],mapId=id=>merged.includes(id)?main.id:id
  for(let e of edges){
   let a=mapId(e.source),b=mapId(e.target);if(a===b)continue
   let previous=es.find(e2=>e2.source===a&&e2.target===b&&e2.data.label===e.data.label)
   if(!previous)es.push({...e,source:a,target:b})
  }
  update(b=>({...b,nodes:b.nodes.filter(n=>!merged.includes(n.id)).map(n=>n.id===main.id?{...n,data:{...main.data,refs:distinctRefs(refs),books,folded:false}}:n),edges:es}))
  read(main.id);msg('已合到第一张，出处保留在卡里。')
 }
 function makeArticle(){
  const mats=[]
  for(let n of chosen){
   const d=n.data
   if(brief(d)&&!(d.reading&&d.refs.some(r=>r.at&&r.text.startsWith(d.title.replace(/…$/,'')))&&!d.note))mats.push({dynamic:true,q:brief(d),label:clip(d.title,14),art:d.art,by:d.origin==='AI 回答'?'AI':d.origin==='卡片盒'&&d.title===orig(d)[0]?.title&&!d.note?'我':'画板便签'})
   for(let card of orig(d)){
    if(!card.lines.length)mats.push({dynamic:true,q:clip(card.text,1600),label:clip(card.title,14),art:d.art,by:card.tag})
    else for(let r of card.lines.slice(0,3))mats.push({dynamic:true,q:r.text,label:clip(r.text,14),art:d.art,by:r.by,time:r.source.match(/20[0-9-]{8}/)?.[0]})
   }
   for(let ref of d.refs)if(ref.at||ref.text!==d.note||ref.by==='我')mats.push({dynamic:true,q:ref.text,label:clip(ref.text,14),art:ref.art||d.art,by:ref.at?ref.by+' · '+ref.source:ref.by,time:ref.time})
  }
  if(!mats.length){msg('选中的便签还是空的');return}
  api.formArticle(mats)
 }

 function openReader(entry=null){
  showPop(false);doneDraw();api.stopVoice();setPickedEdge(null)
  setPanel({type:'reader',entry})
 }
 function frameReading(ids){
  if(ids.some(id=>hidden.has(id)))unfoldAll()
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
   const box=canvas.current
   if(!box)return
   const pane=box.querySelector('.readingPane')
   const width=box.clientWidth-(pane&&box.clientWidth>760?pane.offsetWidth+29:0)
   const nodes=ref.current.nodes.filter(n=>ids.includes(n.id))
   if(!nodes.length)return
   const left=Math.min(...nodes.map(n=>n.position.x)),top=Math.min(...nodes.map(n=>n.position.y))
   const right=Math.max(...nodes.map(n=>n.position.x+(n.measured?.width||258)))
   const bottom=Math.max(...nodes.map(n=>n.position.y+(n.measured?.height||240)))
   const zoom=Math.max(.08,Math.min(1.15,(width-Math.min(115,width*.2))/(right-left),(box.clientHeight-140)/(bottom-top)))
   const x=width/2-(left+right)*zoom/2+(width>500?18:0),y=box.clientHeight/2-(top+bottom)*zoom/2-12
   flow.setViewport({x,y,zoom},{duration:0})
  }))
 }
 function placeQuote(r,from){
  const list=ref.current.nodes,anchor=list.find(n=>n.id===from)
  const existing=list.find(n=>n.data.refs.some(v=>v.k===r.k))
  const pos=anchor?{x:anchor.position.x+(anchor.measured?.width||258)+100,y:anchor.position.y}:point()
  if(!anchor){pos.x-=126;pos.y-=95}
  if(!existing&&anchor&&list.some(v=>Math.abs(v.position.x-pos.x)<280&&Math.abs(v.position.y-pos.y)<245)){
   const free=[{x:anchor.position.x,y:anchor.position.y+310},{x:anchor.position.x,y:anchor.position.y-310},{x:anchor.position.x-355,y:anchor.position.y}].find(p=>!list.some(v=>Math.abs(v.position.x-p.x)<280&&Math.abs(v.position.y-p.y)<265))
   if(free)Object.assign(pos,free)
  }
  const p=emptySpot(pos)
  const n=existing||node(clip(r.text,100),p.x,p.y,{color:1,art:'book',origin:r.by,refs:[r],reading:true})
  const link=anchor&&n.id!==from&&!ref.current.edges.some(e=>e.source===from&&e.target===n.id||e.target===from&&e.source===n.id)
  const dy=n.position.y-(anchor?.position.y||0),dx=n.position.x-(anchor?.position.x||0)
  const handles=Math.abs(dy)>Math.abs(dx)?(dy>0?['b','t']:['t','b']):(dx<0?['l','r']:['r','l'])
  if(!existing||link)update(b=>({...b,
   nodes:[...b.nodes.map(v=>link&&v.id===from&&v.data.folded?{...v,data:{...v.data,folded:false}}:v),...(existing?[]:[n])],
   edges:link?[...b.edges,edge(from,n.id,'',{sourceHandle:handles[0],targetHandle:handles[1]})]:b.edges}))
  pick([n.id]);frameReading(link?[from,n.id]:[n.id])
 }

 function boardLibrary(owner){
  if(penMode)doneDraw()
  setPickedEdge(null);setPanel({type:'library',owner});setDates(api.get().start);setArchive([]);setLibQuery('');setLibrary(owner?'聊天':'卡片盒');setWord('')
 }
 function localChat(ids,wireId){
  const session=(wireId?'line'+wireId:ids.slice().sort().join('_'))
  setPickedEdge(null);setPanel({type:'chat',ids,session,wireId});setChatInput('');setError('')
 }
 async function ask(){
  const question=chatInput.trim()
  if(!question||busyRef.current)return
  const s=panel.session,ids=panel.ids,chat=doc.chats[s]||[]
  const context=ids.map(i=>allnodes.find(n=>n.id===i)).filter(Boolean)
  const items=context.map(n=>({卡片:brief(n.data),类型:n.data.origin||'便签',摘录:evidence(n.data).slice(0,16).map(r=>({来源:r.by+' '+r.source,内容:clip(r.text,420)}))}))
  const links=edges.filter(e=>ids.includes(e.source)&&ids.includes(e.target)).map(e=>({起点:ids.indexOf(e.source)+1,终点:ids.indexOf(e.target)+1,关系:e.data.label,说明:e.data.why,用户标注:e.data.comment,试连:!!e.data.guess}))
  busyRef.current=true;setBusy(true);setError('');setChatInput('')
  const turn={role:'user',text:question}
  update(b=>({...b,chats:{...b.chats,[s]:[...chat,turn]}}))
  try{
   const result=await api.api('discuss',{items,links,chat,question})
   update(b=>({...b,chats:{...b.chats,[s]:[...chat,turn,{role:'assistant',text:result.text}]}}))
  }catch(e){setError(e.message);setChatInput(question)}
  finally{busyRef.current=false;setBusy(false)}
 }
 function pinAI(text,ids){
  const centerN=allnodes.find(n=>n.id===ids.at(-1));if(!centerN)return
  let p=emptySpot({x:centerN.position.x+400,y:centerN.position.y})
  const n=node(clip(text.split(/(?<=[？！。])/)[0],32),p.x,p.y,{origin:'AI 回答',art:'bulb',color:3,refs:[{k:key(),text,by:'AI',source:'本机模型 · 画板对话'}]})
  addNodes([n],ids.map(s=>edge(s,n.id,'AI 延伸',{guess:true})));close()
 }
 async function seekMatches(id){
  if(busyRef.current)return
  const d=allnodes.find(n=>n.id===id).data
  const job={type:'related',owner:id,loading:true,matches:[],back:panel}
  setPanel(job);busyRef.current=true;setBusy(true)
  try{
   const pool=[...recent,...archive,...Object.values(seed)]
   const start=api.get().start
   for(let delta of [5,10,15,20,25]){
    const date=new Date(new Date(start+'T12:00Z').getTime()-delta*86400000).toISOString().slice(0,10)
    try{
     let r=await api.api('recent',{start:date})
     pool.push(...r.utterances.map(c=>({...c,art:'talk',label:clip(c.full,14)})))
    }catch{break}
   }
   const candidates=related(d,evidence(d),pool)
   const topic=[d.title,d.note,...evidence(d).slice(0,4).map(r=>r.text)].filter(Boolean).join('\n')
   const checked=await api.api('related',{topic,options:candidates.map(c=>c.q)})
   const matches=checked.ids.map(i=>candidates[i]).filter(Boolean)
   setPanel(old=>old===job?{...job,loading:false,matches}:old)
  }catch(e){setPanel(old=>old===job?job.back:old);msg(e.message)}
  finally{busyRef.current=false;setBusy(false)}
 }
 async function splitText(c){
  if(busyRef.current)return
  const input=word||c.full
  setBusy(true);busyRef.current=true;setError('')
  try{
   const result=await api.api('split',{text:input})
   const rows=result.cards.map(({title,quotes})=>({title,active:true,refs:quotes.filter(q=>c.full.includes(q)).map(q=>({...raw(c),text:q,k:c.id+':'+c.full.indexOf(q)+'-'+q.length}))})).filter(row=>row.refs.length)
   if(!rows.length)throw Error('没有找到可核对的原句')
   setPanel(old=>old?.part===c&&old?.type==='excerpt'?{type:'split',rows,back:old}:old)
  }catch(e){msg(e.message)}
  finally{setBusy(false);busyRef.current=false}
 }
 function placeSplit(){
  const picks=panel.rows.filter(r=>r.active)
  const inserted=[],duplicates=[],at=point(),first={x:at.x-116,y:at.y-96}
  const endX=first.x+Math.min(3,picks.length)*320,endY=first.y+Math.ceil(picks.length/3)*292
  for(let n of [...allnodes].sort((a,b)=>a.position.y-b.position.y))if(n.position.x+295>first.x&&n.position.x<endX&&n.position.y<first.y+(endY-(at.y-96))&&n.position.y+280>first.y)first.y=n.position.y+Math.max(280,(n.measured?.height||210)+45)
  for(let row of picks){
   const match=allnodes.find(n=>row.refs.every(ref=>n.data.refs.some(r=>r.k===ref.k)))
   if(match){duplicates.push(match.id);continue}
   const j=inserted.length
   const pos=emptySpot({x:first.x+(j%3)*320,y:first.y+Math.floor(j/3)*292},[...allnodes,...inserted])
   const n=node(row.title,pos.x,pos.y,{refs:row.refs,art:classify(row.title)==='note'?'talk':classify(row.title),color:(j+allnodes.length)%5,origin:'聊天摘录',proposal:true})
   inserted.push(n)
  }
  close()
  if(!inserted.length){if(duplicates.length){pick(duplicates);center(duplicates[0]);msg('这些原话已在图上')}return}
  addNodes(inserted,[],false)
  setTimeout(()=>flow.fitView({nodes:inserted,padding:.24,duration:270,maxZoom:1.1}),90)
 }
 const qs=library==='聊天'||library==='旧问题'
 const recent=api.get().fresh
 const libraryItems=useMemo(()=>{
  if(library==='卡片盒'||library==='公理卡'||library==='灵感发酵池')return lib.filter(b=>b.tag===library)
  const found=[],seen=new Set()
  const a=library==='旧画布'?Object.values(seed):(dates!==api.get().start?archive:[...recent,...Object.values(seed).filter(c=>c.by==='我'&&c.time.slice(0,10)>=dates),...Object.values(api.get().data.extra).filter(c=>c.by==='我'&&c.src!=='无限画板'&&c.time.slice(0,10)>=dates)])
  for(const c of a){
   const many=library==='旧问题'?(c.full.match(/[^。！？\n?]{4,240}[?？]/g)||[]):[c.q]
   for(let q of many){
    q=q.trim()
    if(!q)continue
    const key=sourceKey({...c,q,slice:q===c.q?c.slice:[c.full.indexOf(q),c.full.indexOf(q)+q.length]})
    if(seen.has(key))continue
    seen.add(key);found.push({...c,q,key:c.id+(q===c.q?'':':'+c.full.indexOf(q)+'-'+q.length)})
   }
  }
  return found
 },[library,force,recent,archive,dates])
 const match=libQuery.trim().toLowerCase()
 const results=libraryItems.filter(x=>(x.text?x.title+' '+x.text:x.q+' '+x.full+' '+x.src+' '+x.time).toLowerCase().includes(match))
 async function changeDate(delta){
  const start=delta?new Date(new Date(dates+'T12:00Z').getTime()+delta*86400000).toISOString().slice(0,10):api.get().start
  if(start>api.get().start)return
  try{
   const r=await api.api('recent',{start});setDates(start)
   setArchive(r.utterances.map(c=>({...c,q:c.full.match(/[^。！？\n]{4,135}[。！？]/)?.[0]||c.full.slice(0,160),art:'talk',label:clip(c.full,18)})).reverse())
   if(!r.utterances.length)msg('这几天没有读到聊天')
   if(r.miss)msg(r.miss+' 份文件未能读取')
  }catch(e){msg(e.message)}
 }
 function openExcerpt(c){
  setPanel({...panel,type:'excerpt',part:c,back:panel})
  setWord('')
 }
 function piece(c,partial){
  let text=partial?.trim()||c.q
  if(!text)return
  let row={...raw(c),k:text===c.q&&c.key?c.key:c.id+(text===c.q?'':':'+c.full.indexOf(text)+'-'+text.length),text}
  if(text===c.q&&seed[c.id]&&c.label?.length<=18)row.title=c.label
  importRefs([row],panel.owner)
 }
 function tear(r){
  let spot=emptySpot({x:panelNode.position.x+396,y:panelNode.position.y})
  let n=node(clip(r.text,38),spot.x,spot.y,{refs:[r],art:r.art||'note',origin:'原话摘录',color:5})
  addNodes([n],[edge(panelNode.id,n.id,'原话')]);close()
 }
 function zoomFit(){
  const r=canvas.current.getBoundingClientRect()
  const isW=panel?.type==='write'
  const openW=isW&&!writerSize.narrow?writerSize.width:(panel&&!isW&&r.width>740?(panel.type==='stickers'?342:384):0)
  const openH=isW&&writerSize.narrow?writerSize.height:0
  const visible=allnodes.filter(n=>!hidden.has(n.id)),ps=doc.strokes.filter(s=>!hidden.has(s.owner)).flatMap(s=>{const p=allnodes.find(n=>n.id===s.owner)?.position;return p?s.points.map(([x,y])=>[x+p.x,y+p.y]):s.points})
  let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity
  for(const n of visible){const {x,y}=n.position;left=Math.min(x,left);top=Math.min(y,top);right=Math.max(x+(n.measured?.width||257),right);bottom=Math.max(y+(n.measured?.height||205),bottom)}
  for(let [x,y] of ps){left=Math.min(x,left);right=Math.max(x,right);top=Math.min(y,top);bottom=Math.max(y,bottom)}
  if(!isFinite(left)){flow.setViewport({x:0,y:0,zoom:1});return}
  const w=Math.max(200,r.width-openW),h=Math.max(180,r.height-openH-(penMode?120:0))
  let zoom=Math.max(.06,Math.min(1.36,(w-(w>740?166:45))/Math.max(right-left,100),(h-125)/Math.max(bottom-top,90)))
  const view={x:w/2-(left+right)/2*zoom+(w>740?19:0),y:h/2+(penMode?45:-21)-(top+bottom)/2*zoom,zoom}
  flow.setViewport(view,{duration:quiet?0:180})
 }
 function onNodes(changes){
  if(inBox.current){
   let changeset=changes.filter(c=>c.type==='select')
   if(changeset.length)setSelected(prev=>{
    const next=new Set(prev)
    for(const c of changeset)c.selected?next.add(c.id):next.delete(c.id)
    return [...next]
   })
  }
  let go=changes.filter(c=>c.type!=='select')
  if(!go.length)return
  if(go.some(c=>c.type==='position')&&!dragging.current){queueUndo();dragging.current=true}
  let nodes=applyNodeChanges(go,ref.current.nodes)
  swap({...ref.current,nodes},go.some(c=>c.type==='position'&&!c.dragging))
 }
 function onEdges(changes){
  let go=changes.filter(c=>!['select','remove'].includes(c.type));if(!go.length)return
  swap({...ref.current,edges:applyEdgeChanges(go,ref.current.edges)},false)
 }
 function startClick(e,n){
  if(panel?.type==='reader'||panel?.type==='write'){pick([n.id]);return}
  if(e.shiftKey||e.metaKey||e.ctrlKey||tool==='box'){
   pick(selected.includes(n.id)?selected.filter(k=>k!==n.id):[...selected,n.id]);if(panel?.type!=='stickers')close()
  }else if(panel?.type==='stickers'){
   pick([n.id]);keepClear(n.id,false)
  }else if(panel?.type==='library'&&panel.owner){return}
  else if(selected.length===1&&selected[0]===n.id)read(n.id)
  else{pick([n.id]);if(panel)read(n.id)}
 }
 function endLine(e,state){
  if(state.isValid||!state.fromNode||!state.fromHandle||state.toNode||!e.target.closest('.react-flow__pane'))return
  const evt=e.changedTouches?.[0]||e,p=flow.screenToFlowPosition({x:evt.clientX,y:evt.clientY})
  const h=state.fromHandle.id
  paneDelay.current=performance.now()+250
  newNote({x:p.x-(h==='r'?0:h==='l'?250:122),y:p.y-(h==='t'?175:h==='b'?0:82)},state.fromNode.id,h)
 }
 function changeTool(t){setTool(t);if(t!=='hand'){close();pick([]);setPickedEdge(null)}}
 useEffect(()=>{window.refreshPen?.()},[penMode,panel?.type,selected.length,pickedEdge,legendItems.length,stage,pdf])
 useEffect(()=>{
  window.canvasBridge={
   getActiveBoard:()=>({id:live.id,title:boards.find(b=>b.id===live.id)?.title||'默认画板',rev:live.rev}),
   listBoards:()=>boards,
   switchBoard:async id=>await switchRef.current(id),
   createBoard:async title=>await createBoard(title),
   focusNodes:(ids,forceAll=false)=>frameNodes(ids,{forceAll}),
   setFromDesk:flag=>setFromDesk(!!flag),
   restoreReturnViewport:()=>{
    const r=boardReturnRef.current;boardReturnRef.current=null
    if(!r)return
    if(r.boardId&&r.boardId!==live.id)switchRef.current(r.boardId)
    if(r.viewport)requestAnimationFrame(()=>{flow.setViewport(r.viewport,{duration:0});setZoom(r.viewport.zoom)})
    if(r.nodeId)pick([r.nodeId])
   },
   importFromDesk:async(items,opts={})=>{
    const pack=(items||[]).filter(Boolean)
    const keys=pack.map(c=>c._selKey||sourceKey(c))
    if(!pack.length)return {ok:false,error:'没有可贴的原话',succeededKeys:[],failedKeys:[]}
    const targetId=opts.boardId||live.id
    if(targetId!==live.id){
     const okSwitch=await switchRef.current(targetId)
     if(!okSwitch||live.id!==targetId){
      return {ok:false,error:'切换目标画板失败，已保留选材',succeededKeys:[],failedKeys:keys}
     }
    }
    const targetMeta=(boardIndex?.boards||boards).find(b=>b.id===live.id)
    if(targetMeta?.localOnly){
     return {ok:false,error:'目标画板仅剩本机草稿，请先切换或新建画板',succeededKeys:[],failedKeys:keys}
    }
    const refs=pack.map(c=>({...raw(c),_selKey:c._selKey||sourceKey(c)}))
    const curNodes=ref.current.nodes
    const existingIds=[],toAdd=[]
    const seenBatch=new Set()
    for(const r of refs){
     const sk=sourceKey(r)
     if(seenBatch.has(sk))continue
     seenBatch.add(sk)
     const found=curNodes.find(n=>(n.data?.refs||[]).some(er=>sameRef(er,r)))
     if(found)existingIds.push(found.id)
     else toAdd.push(r)
    }
    let addedIds=[],firstGroupCount=0
    if(toAdd.length){
     const built=layoutBatch(toAdd,curNodes,ref.current.strokes)
     firstGroupCount=built.firstGroupCount
     const cleanNew=built.newCards.map(n=>({...n,data:{...n.data,refs:n.data.refs.map(({_selKey,...rr})=>rr)}}))
     addedIds=cleanNew.map(n=>n.id)
     update(b=>({...b,nodes:[...b.nodes,...cleanNew]}))
     setTool('hand')
    }
    const allIds=distinct([...existingIds,...addedIds])
    const receipt=toAdd.length?await flushSaveAndReport():{ok:true,savedLocal:true,synced:!live.queue&&!offline,conflict:false}
    const title=(boardIndex?.boards||boards).find(b=>b.id===live.id)?.title||'默认画板'
    if(!receipt.ok){
     return {...receipt,boardId:live.id,boardTitle:title,total:refs.length,added:addedIds.length,existing:existingIds.length,addedIds,existingIds,allIds,succeededKeys:[],failedKeys:keys}
    }
    if(opts.jump&&allIds.length){
     setFromDesk(true)
     pick(allIds)
     frameNodes(allIds,{firstGroupCount})
    }
    return {ok:true,boardId:live.id,boardTitle:title,total:refs.length,added:addedIds.length,existing:existingIds.length,addedIds,existingIds,allIds,savedLocal:receipt.savedLocal,synced:receipt.synced,conflict:!!receipt.conflict,pendingSync:!!receipt.pendingSync,succeededKeys:keys,failedKeys:[]}
   }
  }
  window.canvasImport=list=>{window.canvasBridge.importFromDesk(list,{jump:true})}
  window.paintChanged=()=>bump(x=>x+1)
 },[doc,panel,boards,boardId,writerSize])
 useEffect(()=>{
  if(panel?.type==='chat')requestAnimationFrame(()=>{const el=document.querySelector('.dialogue');if(el)el.scrollTop=el.scrollHeight})
 },[panel?.session,doc.chats,busy])
 const keyRef=useRef(null)
 keyRef.current=e=>{
  if(!document.body.classList.contains('boardOn')||document.querySelector('dialog[open]'))return
  if(pdf)return
  if(e.key==='Escape'){if(stage){present(false);return}if(pop){showPop(false);return}if(importPack){receive(null);return}if(panel){close();return}if(pickedEdge){setPickedEdge(null);return}changeTool('hand');pick([]);return}
  if(stage||panel?.type==='reader'||e.target.closest('input,textarea,select,[contenteditable]'))return
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();undo(e.shiftKey);return}
  if(e.ctrlKey||e.metaKey||e.altKey)return
  if(['Delete','Backspace'].includes(e.key)){e.preventDefault();if(wire){update(b=>({...b,edges:b.edges.filter(a=>a.id!==wire.id)}));close()}else if(panel?.type==='stickers'&&activeEdge){update(b=>({...b,edges:b.edges.filter(a=>a.id!==activeEdge.id)}));setPickedEdge(null)}else if(selected.length)remove(selected)}
  if(e.key==='Tab'&&focus&&!panel&&!e.shiftKey&&e.target===document.body){e.preventDefault();branch(focus.id)}
  if(e.key==='Enter'&&focus&&!panel){e.preventDefault();read(focus.id,'edit')}
  if(e.key==='n')newNote()
  if(e.key==='f')zoomFit()
  if(e.key==='p')enterDraw()
  if(e.key==='v')changeTool('hand')
  if(!offline&&e.key==='a'&&selected.length)localChat(selected)
 }
 useEffect(()=>{
  const h=e=>keyRef.current?.(e)
  window.addEventListener('keydown',h)
  return ()=>window.removeEventListener('keydown',h)
 },[])

 const currentBoard=boards.find(b=>b.id===boardId),currentTitle=currentBoard?.title||'默认画板'
 function nextNewTitle(){
  const used=new Set(boards.map(b=>b.title))
  if(!used.has('新画布'))return '新画布'
  for(let i=2;;i++)if(!used.has('新画布 '+i))return '新画布 '+i
 }
 function formatBoardTime(ts){
  if(!ts)return ''
  const d=new Date(ts*1000),now=new Date(),hm=String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')
  if(d.toDateString()===now.toDateString())return hm
  return String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')+' '+hm
 }
 async function switchBoard(nextId,opts={}){
  if(!nextId||(nextId===live.id&&!opts.force)){if(panel?.type==='boards')close();return true}
  if(busyRef.current){msg('AI 正在回答，请稍候再切换');return false}
  try{saveCamera(live.id,flow.getViewport())}catch{}
  clearTimeout(timer);clearTimeout(retry);clearTimeout(cpTimer)
  const previous=live.id,gen=live.gen
  if(!opts.skipSaveOld){
   if(!flushCheckpoint()){msg(live.error);later(500);return false}
   if(!tablet&&live.queue&&!live.active){
    await write(false)
    if(live.closed||live.gen!==gen||live.id!==previous)return false
    if(!flushCheckpoint()){msg(live.error);later(500);return false}
   }
  }
  let nextDoc
  if(tablet){
   let st=null
   try{
    st=readNative(boardKey(nextId))
    if(!st&&nextId==='main'){const p=readNative('board');if(p)st={rev:-1,board:p.board||empty(),dirty:!!(p.board?.nodes?.length||p.board?.strokes?.length||p.board?.edges?.length)}}
    if(boardIndex){saveIndex({...boardIndex,activeId:nextId},true);boardIndex.activeId=nextId}
   }catch(e){msg(e.message||'读取失败，已保留原画板');return false}
   live.gen++;live.active=false;live.error='';lastInkAt=0
   if(!st)st={rev:0,board:opts.initialDoc||empty(),dirty:!!opts.isNewOffline,base:opts.initialDoc||empty()}
   const pend=readPending(nextId)
   nextDoc=st.board||empty()
   if(paired&&pend?.board){
    nextDoc=reconcile(pend.base||(pend.rev===st.rev&&st.board)||empty(),pend.board,nextDoc)
    st.dirty=true
   }
   localStorage.removeItem(pendingKey(nextId));if(nextId==='main')localStorage.removeItem('pendingMap')
   live.id=nextId;live.rev=st.rev;live.base=st.dirty?st.base:nextDoc;live.queue=(st.dirty||opts.isNewOffline)?nextDoc:null
  }else{
   let remote=null
   if(opts.initialDoc===undefined){
    try{
     remote=openLocalDraft(await request('canvas',{id:nextId}))
     if(live.closed||live.gen!==gen||live.id!==previous)return false
     if(!opts.skipSaveOld&&!flushCheckpoint()){msg(live.error);later(500);return false}
     if(remote.boards)mergeBoards(remote.boards,remote.deletedIds)
     if(remote.deleted||remote.missing){msg('这张画布不存在');return false}
    }catch(e){msg(e.message||'切换画布失败');return false}
   }
   live.gen++;live.active=false;live.error='';lastInkAt=0
   try{localStorage.setItem('activeBoardId',nextId)}catch{}
   if(opts.initialDoc!==undefined){
    live.id=nextId;live.rev=opts.initialRev??1;live.base=opts.initialDoc;live.queue=null;nextDoc=opts.initialDoc
   }else{
    live.id=nextId;live.rev=remote.rev;live.base=remote.board||empty();live.queue=null;nextDoc=remote.board||empty()
    const pend=readPending(nextId)
    if(pend?.board){
     nextDoc=pend.rev===remote.rev?pend.board:reconcile(pend.base||empty(),pend.board,nextDoc)
     live.queue=cleanDoc(nextDoc)
    }
   }
  }
  history.current={undo:[],redo:[]};edits.current='';dragging.current=false;inBox.current=false;trail.current=null
  const reopenWrite=!offline&&readWriterState(nextId)?.open
  setSelected([]);setPickedEdge(null);setBatchFocus(null);setPanel(reopenWrite?{type:'write'}:null);showPop(false);remember(null);receive(null);setRenamingId(null);setDeletingId(null);setChatInput('');setError('');api.stopVoice()
  ref.current=nextDoc;setDoc(nextDoc);setBoardId(nextId)
  const cam=readCamera(nextId)
  pendingCam.current=cam?{id:nextId,cam}:{id:nextId,fit:true}
  setStatus(tablet?(!window.DeskLink?'已存本机':live.queue?'待同步':'连接中'):(live.queue?'保存中':'已保存'))
  if(tablet){if(opts.isNewOffline)write(false);else write(true)}
  else if(live.queue)saveBoard(nextDoc)
  return true
 }
 async function createBoard(customTitle){
  if(busyRef.current){msg('AI 正在回答，请稍候');return {ok:false,error:'AI 正在回答，请稍候'}}
  const title=String(customTitle||'').replace(/\s+/g,' ').trim().slice(0,40)||nextNewTitle()
  if(tablet){
   const id=newBoardId(),now=Date.now()/1000,blankDoc=empty()
   try{
    if(!window.PaperDevice.keep(boardKey(id),JSON.stringify({rev:0,board:blankDoc,dirty:true,base:blankDoc})))throw Error()
   }catch{msg('无法保存到平板');return {ok:false,error:'无法保存到平板'}}
   if(boardIndex){
    boardIndex.boards.unshift({id,title,created:now,updated:now,rev:0,nodes:0,strokes:0,dirty:true,pending:'create'})
    saveIndex(boardIndex,true)
    setBoards([...boardIndex.boards])
   }
   await switchBoard(id,{isNewOffline:true})
   msg('已新建「'+title+'」')
   return {ok:true,id,title}
  }else{
   try{
    const r=await request('canvas-save',{op:'create',title})
    if(r.boards)mergeBoards(r.boards,r.deletedIds)
    await switchBoard(r.id,{initialDoc:empty(),initialRev:r.rev})
    msg('已新建「'+title+'」')
    return {ok:true,id:r.id,title}
   }catch(e){msg(e.message||'新建画布失败');return {ok:false,error:e.message||'新建画布失败'}}
  }
 }
 async function commitRename(id){
  if(boards.find(b=>b.id===id)?.localOnly){msg('这张画布仅保留本机草稿');return}
  const title=renameText.replace(/\s+/g,' ').trim().slice(0,40)
  if(!title){msg('画布名称不能为空');return}
  setRenamingId(null)
  if(tablet){
   const b=boardIndex?.boards.find(x=>x.id===id);if(!b)return
   b.title=title;b.dirtyTitle=true;b.updated=Date.now()/1000
   sortBoards(boardIndex.boards);saveIndex(boardIndex,true);setBoards([...boardIndex.boards])
   flushMeta()
  }else{
   try{
    const r=await request('canvas-save',{op:'rename',id,title})
    if(r.error){msg(r.error);return}
    if(r.boards)mergeBoards(r.boards,r.deletedIds)
   }catch(e){msg(e.message||'重命名失败')}
  }
 }
 async function confirmDelete(id){
  if(!boards.some(b=>b.id!==id&&!b.localOnly)){msg('至少保留一张画布');return}
  setDeletingId(null)
  if(tablet){
   const remaining=(boardIndex?.boards||boards).filter(b=>b.id!==id&&!b.localOnly)
   if(!remaining.length)return
   if(id===live.id){
    await switchBoard(remaining[0].id,{skipSaveOld:true})
    if(id===live.id){msg('未能切换，原画布已保留');return}
   }
   if(boardIndex){
    boardIndex.boards=boardIndex.boards.filter(b=>b.id!==id)
    if(!boardIndex.pendingDeletes.includes(id))boardIndex.pendingDeletes.push(id)
    saveIndex(boardIndex,true);setBoards([...boardIndex.boards])
   }
   window.PaperDevice.drop?.(boardKey(id))
   localStorage.removeItem(camKey(id));localStorage.removeItem(pendingKey(id))
   flushMeta()
   msg('已删除画布')
  }else{
   try{
    const r=await request('canvas-save',{op:'delete',id})
    if(r.error){msg(r.error);return}
    localStorage.removeItem(pendingKey(id));localStorage.removeItem(camKey(id))
    if(r.boards)mergeBoards(r.boards,r.deletedIds)
    if(id===live.id&&r.boards?.length)await switchBoard(r.boards[0].id,{skipSaveOld:true})
    msg('已删除画布')
   }catch(e){msg(e.message||'删除画布失败')}
  }
 }
 const switchRef=useRef(switchBoard)
 switchRef.current=switchBoard
 useEffect(()=>{
  if(pendingCam.current?.id!==boardId)return
  const job=pendingCam.current;pendingCam.current=null
  if(job.cam){flow.setViewport(job.cam,{duration:0});setZoom(job.cam.zoom)}
  else setTimeout(()=>window.fitPaper?.(),80)
 },[boardId])

 useEffect(()=>{
  canReceive=()=>!document.hidden&&!trail.current&&!dragging.current&&!busyRef.current&&!(lastInkAt>0&&performance.now()-lastInkAt<=2500)&&!document.querySelector('dialog[open],textarea:focus,input:focus,.rightPanel:not(.readingPane):not(.dshPane):not(.stickerPane):not(.writePane)')
  showRemote=(board,items,first)=>{
   if(items){lib=items;kb=Object.fromEntries(lib.map(x=>[x.k,x]));bump(v=>v+1)}
   if(!board||same(board,cleanDoc(ref.current)))return
   history.current={undo:[],redo:[]};swap(board,false);if(!document.querySelector('.readingPane,.dshPane,.stickerPane,.writePane')){pick([]);close()}
   if(first)setTimeout(()=>window.fitPaper?.(),200)
  }
  updateBoards=setBoards
  onBoardGone=(fallbackId,wasDeleted)=>{switchRef.current(fallbackId,{skipSaveOld:true});msg(wasDeleted?'当前画布已在别处删除，已切换':'已切换到可用画布')}
  const sync=()=>{if((!tablet||window.DeskLink)&&!document.hidden&&(canReceive()||live.queue))write(true)}
  const pulse=setInterval(sync,tablet?10500:8000)
  if(tablet||live.queue)sync()
  document.addEventListener('visibilitychange',sync);window.addEventListener('focus',sync);window.addEventListener('online',sync)
  return ()=>{clearInterval(pulse);clearTimeout(retry);document.removeEventListener('visibilitychange',sync);window.removeEventListener('focus',sync);window.removeEventListener('online',sync)}
 },[])
 const initialCamera=useRef(null)
 if(!initialCamera.current){
  initialCamera.current=readCamera(initialBoardId)
 }
 
 const tools=[['hand',Hand,'移动画布'],['box',SquareDashedMousePointer,'多选或框选'],['pen',PenLine,'自由画笔']]
 const panelName={boards:'全部画布',split:'拆出的知识点',related:'别处也说过吗？',book:'原卡',library:panel?.owner?'添加出处':'找一张卡',excerpt:'从原话里摘一句',read:'这张卡',edit:'编辑便签',link:'这条线',chat:'和 AI 聊',keys:'画板操作',dsh:'本机 DSH',stickers:'贴纸盒',write:'写作'}
 function collectPromptContext(){
  const {orderedNodes,nodeShort}=shortMaps(ref.current)
  const badges=[]
  for(const n of orderedNodes){
   const sh=nodeShort[n.id]
   const el=document.querySelector('[data-note="'+CSS.escape(n.id)+'"]')
   if(el){
    const r=el.getBoundingClientRect()
    badges.push({short:sh,x:Math.round(r.left),y:Math.round(r.top)})
   }else{
    const sp=flow.flowToScreenPosition(n.position)
    badges.push({short:sh,x:Math.round(sp.x),y:Math.round(sp.y)})
   }
  }
  let drawerWidth=0
  const rp=document.querySelector('.rightPanel')
  if(rp){
   const rr=rp.getBoundingClientRect()
   if(rr.left>window.innerWidth*0.4&&rr.width<window.innerWidth*0.85){
    drawerWidth=Math.round(window.innerWidth-rr.left+2)
   }
  }
  const counts=ref.current
  const boardHint=`当前画布「${currentTitle}」(rev=${live.rev})，共 ${counts.nodes.length} 张卡、${counts.edges.length} 条线、${counts.strokes.length} 笔手写`
  return {badges,drawerWidth,boardHint}
 }
 async function executeUndoOp(targetOpId,expectedBoardId,undoOpId,actor){
  let local=readLocalOps(live.id)
  let target=local.find(x=>x&&x.opId===targetOpId)
  if(!target&&window.DeskLink){
   try{
    const r=await window.fromDesk('canvas-history',{boardId:live.id,limit:60})
    if(r?.ok&&Array.isArray(r.ops))target=r.ops.find(x=>x&&x.opId===targetOpId)
   }catch{}
  }
  if(!target)return {ok:false,error:'未找到该操作记录'}
  if(target.inverse?.length===1&&target.inverse[0].kind==='rename_board'){
   const step=target.inverse[0]
   const b=boardIndex?.boards?.find(x=>x.id===step.boardId)
   if(!b)return {ok:false,error:'画布不存在'}
   if(b.title!==step.afterTitle)return {ok:false,code:'stale_target',error:'画布名称已被再次修改，跳过撤销'}
   b.title=step.beforeTitle;b.dirtyTitle=true;b.updated=Date.now()/1000
   sortBoards(boardIndex.boards);saveIndex(boardIndex,true);setBoards([...boardIndex.boards]);flushMeta()
   const uid=String(undoOpId||('undo-'+key().replace(/-/g,'').slice(0,14)))
   const rec={opId:uid,boardId:step.boardId,ts:Date.now()/1000,revBefore:live.rev,revAfter:live.rev,actor:{...actor,opId:uid,ts:Date.now()/1000},summary:`撤销重命名「${step.afterTitle}」`,actions:[{op:'undo',targetOpId}],changes:{reverted:1,skipped:[]},inverse:[],undoOf:targetOpId,pendingSync:true}
   appendLocalOp(live.id,rec,true);bumpOps(v=>v+1)
   return {ok:true,undoOpId:uid,targetOpId,boardId:step.boardId,revertedCount:1,skipped:[]}
  }
  const res=undoLocalOp({boardId:live.id,rev:live.rev,doc:ref.current,targetOp:target,actor,undoOpId,existingOps:local})
  if(res.ok&&!res.duplicate&&!res.alreadyUndone){
   if(res.revertedCount>0&&res.nextDoc){
    queueUndo(ref.current)
    swap(res.nextDoc,true)
   }
   appendLocalOp(live.id,res.receipt,true)
   bumpOps(v=>v+1)
   try{checkpoint(true)}catch{}
   if(tablet){clearTimeout(timer);write(false)}
   const out={...res};delete out.nextDoc
   return out
  }
  return res
 }
 async function handleManualUndoOp(targetOpId){
  const res=await executeUndoOp(targetOpId,live.id,null,curUserBy())
  if(res.ok){
   if(res.alreadyUndone)msg('这条操作已经撤销过了')
   else if(res.skipped?.length&&!res.revertedCount)msg('目标已被你后续修改或加了手写，未改动原内容')
   else if(res.skipped?.length)msg(`已撤销 ${res.revertedCount} 项，跳过 ${res.skipped.length} 项后续修改`)
   else msg('已精确撤销，其余内容和手写都保留')
  }else{
   msg(res.error||'撤销失败')
  }
 }
 const rpcRef=useRef(null)
 rpcRef.current=async(method,args)=>{
  if(method==='inspect'){
   const insp=buildInspect({boardId:live.id,title:currentTitle,rev:live.rev,boards,doc:ref.current,selectedIds:selected,viewport:flow.getViewport(),includeRefs:args?.includeRefs!==false,compact:!!args?.compact,cardFilter:args?.cards})
   if(args?.includeImage){
    const snap=collectPromptContext()
    insp.badges=snap.badges;insp.drawerWidth=snap.drawerWidth
   }
   return insp
  }
  if(method==='history'){
   return {ok:true,boardId:live.id,ops:readLocalOps(live.id)}
  }
  if(method==='undo'){
   return await executeUndoOp(args?.targetOpId,args?.expectedBoardId,args?.opId,args?.actor||{})
  }
  if(method==='apply'){
   const acts=Array.isArray(args?.actions)?args.actions:[]
   if(acts.length===1&&['create_board','rename_board','switch_board'].includes(acts[0]?.op||acts[0]?.type)){
    const a=acts[0],op=a.op||a.type,oid=String(args?.opId||('op-'+key().replace(/-/g,'').slice(0,16)))
    const dup=readLocalOps(live.id).find(x=>x&&x.opId===oid)
    if(dup)return {ok:true,duplicate:true,receipt:dup}
    const actorStamp={...(args?.actor||{}),opId:oid,ts:Date.now()/1000}
    if(op==='create_board'){
     const title=(a.title||'新画布').replace(/\s+/g,' ').trim().slice(0,40)||'新画布'
     const id=a.id||newBoardId(),now=Date.now()/1000,blankDoc=empty()
     if(typeof id!=='string'||!/^[a-z0-9_-]{1,40}$/.test(id))return {ok:false,error:'画布编号无效'}
     if(id===live.id||(boardIndex?.boards||boards).some(x=>x.id===id)||boardIndex?.pendingDeletes?.includes(id))return {ok:false,error:'画布编号已存在，保留原画布'}
     if(tablet){
      if(readNative(boardKey(id)))return {ok:false,error:'本机已有同编号画布，保留原画布'}
      if(!window.PaperDevice.keep(boardKey(id),JSON.stringify({rev:0,board:blankDoc,dirty:true,base:blankDoc})))return {ok:false,error:'无法保存到平板'}
      if(boardIndex){boardIndex.boards.unshift({id,title,created:now,updated:now,rev:0,nodes:0,strokes:0,dirty:true,pending:'create'});saveIndex(boardIndex,true);setBoards([...boardIndex.boards])}
      await switchBoard(id,{isNewOffline:true})
     }else{
      const r=await request('canvas-save',{op:'create',id,title,requireNew:true})
      if(!r.ok||r.id!==id||r.deleted||r.rev!==1)return {ok:false,error:'创建画布失败'}
      if(r.boards)mergeBoards(r.boards,r.deletedIds)
      await switchBoard(r.id,{initialDoc:empty(),initialRev:r.rev})
     }
     if(live.id!==id)return {ok:false,error:'未能切换到新画布'}
     const rec={opId:oid,boardId:id,ts:now,revBefore:0,revAfter:1,actor:actorStamp,summary:`新建画布「${title}」`,actions:acts,changes:{createdBoard:{id,title}},inverse:[],pendingSync:false}
     appendLocalOp(id,rec,true);bumpOps(v=>v+1)
     return {ok:true,opId:oid,boardId:id,summary:rec.summary,receipt:rec}
    }
    if(op==='rename_board'){
     const tid=a.boardId||live.id,title=String(a.title||'').replace(/\s+/g,' ').trim().slice(0,40)
     if(!title)return {ok:false,error:'画布名称不能为空'}
     const b=(boardIndex?.boards||boards).find(x=>x.id===tid)
     if(!b)return {ok:false,error:'找不到指定画布'}
     const beforeTitle=b.title
     if(tablet&&boardIndex){
      b.title=title;b.dirtyTitle=true;b.updated=Date.now()/1000;sortBoards(boardIndex.boards);saveIndex(boardIndex,true);setBoards([...boardIndex.boards]);flushMeta()
     }else{
      const r=await request('canvas-save',{op:'rename',id:tid,title})
      if(r.error)return {ok:false,error:r.error}
      if(r.boards)mergeBoards(r.boards,r.deletedIds)
     }
     const rec={opId:oid,boardId:tid,ts:Date.now()/1000,revBefore:live.rev,revAfter:live.rev,actor:actorStamp,summary:`将画布重命名为「${title}」`,actions:acts,changes:{renamedBoard:{id:tid,from:beforeTitle,to:title}},inverse:[{kind:'rename_board',boardId:tid,beforeTitle,afterTitle:title}],pendingSync:true}
     appendLocalOp(tid,rec,true);bumpOps(v=>v+1)
     return {ok:true,opId:oid,boardId:tid,summary:rec.summary,receipt:rec}
    }
    const target=boards.find(x=>x.id===a.boardId||x.title===a.title||x.title===a.boardId)
    if(!target)return {ok:false,error:'目标画布不存在'}
    await switchBoard(target.id)
    if(live.id!==target.id)return {ok:false,error:'未能切换到目标画布'}
    return {ok:true,opId:oid,boardId:target.id,title:target.title,summary:`切换到画布「${target.title}」`}
   }
   const res=applyLocalOps({boardId:live.id,rev:live.rev,doc:ref.current,req:args,existingOps:readLocalOps(live.id),kb:kb||{}})
   if(res.ok&&!res.duplicate&&res.nextDoc){
    queueUndo(ref.current)
    swap(res.nextDoc,true)
    appendLocalOp(live.id,res.receipt,true)
    bumpOps(v=>v+1)
    try{checkpoint(true)}catch{}
    if(tablet){clearTimeout(timer);write(false)}
    const out={...res};delete out.nextDoc
    return out
   }
   return res
  }
  return {ok:false,error:'unknown rpc method'}
 }
 useEffect(()=>{
  window.__paperRpc=async(reqId,method,argJson)=>{
   let out={ok:false,error:'执行异常'}
   try{
    const args=argJson?JSON.parse(argJson):{}
    out=await rpcRef.current(method,args)
   }catch(e){
    out={ok:false,error:String(e?.message||e||'画板执行失败')}
   }finally{
    window.DshLink?.bridgeDone(reqId,JSON.stringify(out))
   }
  }
  return ()=>{delete window.__paperRpc}
 },[])
 useEffect(()=>{
  if(tablet)return
  clearTimeout(presTimer.current)
  presTimer.current=setTimeout(()=>{
   try{api.api('canvas-presence',{boardId,viewport:flow.getViewport(),selectedIds:selected}).catch(()=>{})}catch{}
  },600)
  return ()=>clearTimeout(presTimer.current)
 },[boardId,selected,z])
 const visibleNodes=useMemo(()=>allnodes.map(n=>({...n,selected:selected.includes(n.id),hidden:hidden.has(n.id)})),[allnodes,selected,hidden])
 const visibleEdges=useMemo(()=>edges.map(e=>({...e,selected:activeEdge?.id===e.id,hidden:hidden.has(e.source)||hidden.has(e.target)})),[edges,activeEdge?.id,hidden])
 const zoomTier=z<0.48?'far':z<0.72?'mid':'near'
 const current=panelNode?.data,extras=panel?.part
 const inputTitle=panel?.type==='edit'
 const quoteAt=extras?.full?.indexOf(extras.q)??-1
 useLayoutEffect(()=>{
  if(panel?.type!=='excerpt')return
  const mark=canvas.current.querySelector('.excerpt mark')
  if(mark){let box=mark.closest('.scrollPad');box.scrollTop=Math.max(0,mark.getBoundingClientRect().top-box.getBoundingClientRect().top-box.clientHeight*.32)}
 },[extras])
 function switchSurface(){
  if(window.deskWorking?.()){msg('正在保存，请稍候');return}
  if(!flushCheckpoint()){msg(live.error);return}
  try{if(boardIndex){boardIndex.activeId=live.id;saveIndex(boardIndex,true)}}catch(e){msg(e.message);return}
  live.closed=true
  window.PaperDevice.desk(offline)
 }
 const toolHeader=<div className="navBar">
  <div className="navLeft">{window.DeskLink?<button className="deskSwitch" onClick={switchSurface}><Layers size={18}/>{offline?'电脑创作台':'返回平板'}</button>:<div className="canvasLogo"><span className="mark"><Layers size={22}/></span>小张创作台</div>}<button type="button" className={'boardPick'+(panel?.type==='boards'?' on':'')} onClick={()=>{showPop(false);if(panel?.type==='boards')close();else{api.stopVoice();setRenamingId(null);setDeletingId(null);setPanel({type:'boards'})}}} title="切换或管理画布"><span className="boardPickName">{currentTitle}</span><ChevronDown size={15}/></button></div>
  <div className="switcher"><B active={!penMode&&panel?.type!=='reader'&&panel?.type!=='write'} icon={GitFork} onClick={()=>{doneDraw();if(panel?.type==='reader')close()}}>无限画板</B><B active={penMode} icon={PenLine} onClick={()=>penMode?doneDraw():enterDraw()}>画画</B>{(!offline||tablet)&&<B active={panel?.type==='reader'} icon={BookOpen} onClick={()=>panel?.type==='reader'?close():openReader()}>阅读</B>}<B active={panel?.type==='write'} icon={FilePenLine} onClick={()=>{if(offline){msg('写作和「我的稿子」依赖电脑同步，请点左上角「电脑创作台」');return}doneDraw();showPop(false);if(panel?.type==='write')close();else{api.stopVoice();setPickedEdge(null);setPanel({type:'write'})}}}>写作</B>{!offline&&<B icon={MapIcon} onClick={()=>{api.toDays();close();showPop(false)}}>五天全景</B>}</div>
  <div className="topBtns"><span className={'storage '+(live.error?'warn':'')}>{status}</span>
   {!offline&&<B className="folderButton" icon={Folder} onClick={()=>api.shelf()}>我的稿子</B>}
   {tablet&&window.DshLink&&<B icon={Sparkles} active={panel?.type==='dsh'} className="dshBtn labeled" onClick={()=>{showPop(false);if(panel?.type==='dsh')close();else{doneDraw();api.stopVoice();setPanel({type:'dsh'})}}}>DSH</B>}
   <B icon={Ellipsis} tip="画板选项" onClick={()=>showPop(!pop)}/>
   {!offline?<B icon={Library} className="mainBtn" onClick={()=>{showPop(false);boardLibrary(null)}}>找卡片</B>:<B icon={FileText} className="mainBtn" onClick={()=>window.PaperDevice?.pickPdf()}>PDF 批注</B>}
  </div>
 </div>
 return <BoardMeta.Provider value={legendItems}><div className={'canvasApp'+(plain?' calmPaper':'')+(stage?' onStage':'')+(offline?' offline':'')}>{toolHeader}
 <input type="file" ref={file} accept=".json,application/json" hidden onChange={e=>importFile(e.target.files?.[0])}/>
 {pop&&<><div className="menuVeil" onClick={()=>showPop(false)}/><div className="boardMenu rack">
 <B icon={FilePlus} onClick={()=>{showPop(false);createBoard()}}>新建画布</B>
 <B icon={Presentation} onClick={()=>{pick([]);close();showPop(false);doneDraw();present(true)}}>展示画板</B>
 <B icon={PenLine} onClick={clearArea}>{blank?'回到刚才的位置':'到空白处画画'}</B>
 <B icon={FileDown} onClick={saveCopy}>导出画板副本</B>
 <B icon={FileUp} onClick={()=>window.PaperDevice?window.PaperDevice.pickTransfer():file.current.click()}>{offline?'导入画板或配对文件':'导入到旁边'}</B>
 {!offline&&<B className="smallFolder" icon={Folder} onClick={()=>{showPop(false);api.shelf()}}>我的稿子</B>}
 </div></>}
 {importPack&&<div className="packPrompt rack"><span>{importPack.nodes.length} 张卡 · {importPack.strokes.length} 笔</span><B onClick={()=>receive(null)}>取消</B><B className="mainBtn" onClick={bring}>放在旁边</B></div>}
 {stage&&<B tip="退出展示" className="exitStage" icon={Minimize2} onClick={()=>present(false)}/>}
 <div className={'paperPlane mode-'+tool+' zoom-'+zoomTier+(panel?.type==='reader'?' withReader':panel?.type==='write'?' withWriter':panel?.type==='stickers'?' withStickers':panel?' withPanel':'')} ref={canvas} style={panel?.type==='write'?{'--writer-w':writerSize.width+'px','--writer-h':writerSize.height+'px'}:undefined}>
 <ReactFlow nodes={visibleNodes} edges={visibleEdges} nodeTypes={nt} edgeTypes={et} onNodesChange={onNodes} onEdgesChange={onEdges}
  defaultViewport={initialCamera.current||{x:100,y:40,zoom:.9}} minZoom={.055} maxZoom={4}
  onInit={()=>{if(!initialCamera.current||(isPhone&&!offline))setTimeout(zoomFit,145);else setZoom(initialCamera.current.zoom)}}
  onMove={(_,vp)=>setZoom(prev=>Math.round(prev*100)===Math.round(vp.zoom*100)?prev:vp.zoom)}
  onMoveEnd={(_,vp)=>{setZoom(prev=>Math.round(prev*100)===Math.round(vp.zoom*100)?prev:vp.zoom);saveCamera(live.id,vp);if(!tablet){clearTimeout(presTimer.current);presTimer.current=setTimeout(()=>api.api('canvas-presence',{boardId:live.id,viewport:vp,selectedIds:selected}).catch(()=>{}),500)}}}
  nodesConnectable={!stage&&!penMode} nodesDraggable={!stage&&!penMode} elementsSelectable={!stage&&!penMode}
  onNodeClick={stage?undefined:startClick} onNodeDoubleClick={stage?undefined:(e,n)=>read(n.id,'edit')}
  onNodeDragStart={(e,n)=>{queueUndo();dragging.current=true;if(!selected.includes(n.id))pick([n.id])}}
  onNodeDragStop={()=>{dragging.current=false;saveBoard(ref.current)}}
  onEdgeClick={stage?undefined:(e,ed)=>selectEdge(ed.id)}
  onConnect={c=>link(c.source,c.target,c.sourceHandle,c.targetHandle)}
  onConnectEnd={endLine} connectionMode={ConnectionMode.Loose} connectOnClick
  onPaneClick={()=>{if(paneDelay.current>performance.now())return;if(panel&&!['reader','dsh','stickers','write'].includes(panel.type))close();pick([]);setPickedEdge(null)}}
  onDoubleClick={e=>{if(!stage&&e.target.classList.contains('react-flow__pane')){const p=flow.screenToFlowPosition({x:e.clientX,y:e.clientY});newNote({x:p.x-110,y:p.y-72})}}}
  onSelectionStart={()=>{if(!['stickers','write'].includes(panel?.type))close();inBox.current=true;pick([]);setPickedEdge(null)}} onSelectionEnd={()=>{inBox.current=false}}
  zoomOnDoubleClick={false} panOnDrag={tool==='hand'?true:[1,2]} selectionOnDrag={tool==='box'}
  selectionMode={SelectionMode.Partial} multiSelectionKeyCode={['Shift','Meta','Control']} deleteKeyCode={null}
  onSelectionDragStart={()=>{queueUndo();dragging.current=true}} onSelectionDragStop={()=>{dragging.current=false;saveBoard(ref.current)}}
  fitView={false} preventScrolling connectionRadius={28}>
  <svg style={{position:'absolute',width:0,height:0,pointerEvents:'none'}} aria-hidden="true"><defs>
   <marker id="arr-ink" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto"><path d="M1 1.5L8.5 5L1 8.5Z" fill="#4a6457"/></marker>
   <marker id="arr-sel" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto"><path d="M1 1.5L8.5 5L1 8.5Z" fill="#146655"/></marker>
   <marker id="arr-guess" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto"><path d="M1 1.5L8.5 5L1 8.5Z" fill="#9b7352"/></marker>
   <marker id="arr-rust" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto"><path d="M1 1.5L8.5 5L1 8.5Z" fill="#9e3a2b"/></marker>
  </defs></svg>
  {!plain&&!stage&&<Background gap={22} size={1.3} color="#c9cac0"/>}
  <ViewportPortal><Marks items={doc.strokes} nodes={allnodes} hidden={hidden}/></ViewportPortal>
 </ReactFlow>
 {penMode&&offline&&!allnodes.length&&!doc.strokes.length&&<div className="penHint"><strong>落笔就能画</strong>一指移动 · 双指缩放</div>}
 {penMode&&!pdf&&<Surface sheet={'board:'+boardId} active={!panel&&!pop&&!importPack&&!stage} pen={pen} onInk={ink} strokes={doc.strokes} view={()=>flow.getViewport()} setView={v=>{flow.setViewport(v);setZoom(prev=>Math.round(prev*100)===Math.round(v.zoom*100)?prev:v.zoom)}} nodes={allnodes} hidden={hidden} trail={trail}/>}
 <div className="leftRack rack">
  <B icon={Plus} className="mainBtn" tip="新便签 · N" onClick={()=>newNote()}/>
  <B icon={StickyNote} tip="手写便签" onClick={addPaper}/>
  {tools.map(([k,I,t])=><B key={k} icon={I} tip={t} active={tool===k} onClick={()=>k==='pen'&&!penMode?enterDraw():changeTool(tool===k?'hand':k)}/>)}
  <hr/><B icon={Undo2} tip="撤销" disabled={!history.current.undo.length} onClick={()=>undo(false)}/><B icon={Redo2} tip="重做" disabled={!history.current.redo.length} onClick={()=>undo(true)}/>
 </div>
 {!panel&&!stage&&!pdf&&!importPack&&<button type="button" className={'stickerTab rack'+(selected.length||activeEdge?' ready':'')} onPointerDown={e=>e.stopPropagation()} onClick={openStickers} aria-label="打开贴纸盒" title="贴纸盒"><Sticker size={19} strokeWidth={2}/><span>贴纸</span></button>}
 {legendItems.length>0&&!stage&&!penMode&&!pdf&&!panel&&<button type="button" className="boardLegend rack" onPointerDown={e=>e.stopPropagation()} onClick={openStickers} title="点击修改本板图例">{legendItems.map(it=><span key={it.id} className="boardLegendItem" style={{'--chip':tint[it.color]??tint[0]}}><TagMark mark={it.mark} size={9}/><span>{it.label}</span></span>)}</button>}
 {penMode&&<>
 <DrawExtras pen={pen} setPen={setPen} text={typeHere} sticky={()=>newNote()}/>
 <Dock pen={pen} setPen={setPen} plain={plain} setPlain={setPlain} undo={()=>undo(false)} redo={()=>undo(true)} canUndo={!!history.current.undo.length} canRedo={!!history.current.redo.length} addNote={addPaper} finish={doneDraw}/>
 <div className="floatDraw rack"><B icon={Hand} tip="移动画布" onClick={doneDraw}/><B icon={PenLine} onClick={clearArea}>{blank?'回到原处':'去空白处'}</B></div></>}
 <div className="zoomRack rack"><B icon={Minus} tip="缩小" onClick={()=>flow.zoomOut({duration:125})}/><B tip="回到原大" onClick={()=>flow.zoomTo(1,{duration:155})}>{Math.round(z*100)}%</B><B icon={Plus} tip="放大" onClick={()=>flow.zoomIn({duration:125})}/><B icon={Maximize} tip="查看全图 · F" onClick={zoomFit}/></div>
 {!offline&&!chosen.length&&!panel&&tool==='hand'&&<div className="legend"><span>{edges.some(e=>!e.data.existing&&!e.data.guess)?'已连接':'卡片盒原连线'}</span><span>试连</span><B tip="怎样操作" onClick={()=>setPanel({type:'keys'})}>?</B></div>}
 {chosen.length>0&&!panel&&tool!=='pen'&&<div className="bottomRack rack">
  {chosen.length===1?<><B icon={PenLine} onClick={()=>drawOn(focus.id)}>手写</B><B icon={Layers} onClick={()=>read(focus.id)}>{offline?'打开':'看出处'}</B><B icon={Pencil} tip="编辑" onClick={()=>read(focus.id,'edit')}/><B icon={GitFork} tip="接一张便签" onClick={()=>branch(focus.id)}/></>:<>
  <span className="amount">已选 {chosen.length} 张</span>
  {chosen.length===2&&<B icon={Link2} onClick={()=>link(selected[0],selected[1])}>连线</B>}
  <B icon={Merge} onClick={merge}>合成一张</B></>}
  
  <B icon={FilePenLine} className="onlineOnly" onClick={makeArticle}>拼文章</B>
  <B icon={Trash2} tip="从画板移除" onClick={()=>remove(selected)}/>
 </div>}
 {fromDesk&&!offline&&!stage&&!pdf&&<button type="button" className="returnDeskPill rack" onClick={()=>{setFromDesk(false);api.toDays({restore:true})}}><CornerDownLeft size={14}/>返回创作台</button>}
 {batchFocus&&!stage&&!pdf&&<div className="batchPill rack"><span>已定位前 {batchFocus.shown} 张（共 {batchFocus.count} 张）</span><button type="button" className="batchAllBtn" onClick={()=>frameNodes(batchFocus.ids,{forceAll:true})}>看整批</button><button type="button" className="batchCloseBtn" aria-label="收起提示" onClick={()=>setBatchFocus(null)}><X size={14}/></button></div>}
 {toast&&<div className="hint">{toast}</div>}
 {panel?.type==='write'&&<WritePanel boardId={boardId} boardTitle={currentTitle} draftsApi={api.drafts} chosen={chosen} onClose={close} onKeepCardVisible={keepCardAboveWriter} onNotify={msg} onLayoutSize={sz=>setWriterSize(prev=>prev.narrow===sz.narrow&&prev.width===sz.width&&prev.height===sz.height?prev:sz)}/>}
 {panel?.type==='reader'&&<Reader request={request} entry={panel.entry} allnodes={allnodes} owner={chosen.length===1?focus:null} place={placeQuote} find={id=>{pick([id]);frameReading([id])}} close={close}/>}
 {panel&&panel.type!=='reader'&&panel.type!=='write'&&<aside className={'rightPanel'+(panel.type==='dsh'?' dshPane':'')+(panel.type==='stickers'?' stickerPane':'')} key={panel.type==='stickers'?'stickers-box':panel.type+'-'+(panel.id||panel.session||'view')} onPointerDown={e=>e.stopPropagation()}>
 <div className="panelHead"><b>{panelName[panel.type]}</b><div className="fill"/>
 {panel.type==='boards'&&<B icon={Plus} className="mainBtn" onClick={createBoard}>新建</B>}
 {panel.type==='read'&&<B icon={Pencil} tip="编辑这张卡" onClick={()=>read(panel.id,'edit')}/>}
 {['excerpt','related','split'].includes(panel.type)&&<B onClick={()=>setPanel(panel.back)}>返回</B>}
 <B icon={X} tip="收起" onClick={close}/></div>
 {panel.type==='boards'&&<div className="scrollPad boardList">
  {boards.map(b=>renamingId===b.id?<form key={b.id} className="boardRow editing" onSubmit={e=>{e.preventDefault();commitRename(b.id)}}>
   <input autoFocus maxLength={40} value={renameText} onChange={e=>setRenameText(e.target.value)} onKeyDown={e=>{if(e.key==='Escape')setRenamingId(null)}}/>
   <B icon={Check} className="mainBtn" type="submit" tip="保存名称"/>
   <B icon={X} tip="取消" onClick={()=>setRenamingId(null)}/>
  </form>:deletingId===b.id?<div key={b.id} className="boardRow confirming">
   <span>删除「{clip(b.title,12)}」？</span>
   <div style={{display:'flex',gap:6}}><B onClick={()=>setDeletingId(null)}>取消</B><B className="dangerBtn" onClick={()=>confirmDelete(b.id)}>删除</B></div>
  </div>:<div key={b.id} className={'boardRow'+(b.id===boardId?' chosenBoard':'')}>
   <button type="button" className="boardRowMain" onClick={()=>switchBoard(b.id)}>
    <strong>{b.title}</strong>
    <small>{[b.nodes?b.nodes+' 张卡':'',b.strokes?b.strokes+' 笔':''].filter(Boolean).join(' · ')||'空白'}{formatBoardTime(b.updated)?' · '+formatBoardTime(b.updated):''}{b.dirty||b.pending==='create'?' · 待同步':''}</small>
   </button>
   <B icon={Pencil} tip="重命名" onClick={()=>{setDeletingId(null);setRenamingId(b.id);setRenameText(b.title)}}/>
   {boards.length>1&&<B icon={Trash2} tip="删除画布" onClick={()=>{setRenamingId(null);setDeletingId(b.id)}}/>}
  </div>)}
  <p className="boardHint">所有画布会自动保存并同步。</p>
 </div>}
 {panel.type==='keys'&&<div className="pad guide">
  <p>拖动画布，滚轮缩放。双击空白处贴便签，双击卡片编辑。</p>
  <p>从卡边的圆点拖到另一张卡，点线中间写关系。拖到空白处，会接出新卡。</p>
  <p>按住 Shift 点选几张，或用框选工具。合成一张时，第一张留下，其余内容收进它的出处。</p>
  <p>“找卡片”可从不同对话分别摘句。选卡后点“看出处”，能把另一场聊天的原话放进同一张卡。</p>
  <p>卡片盒只读。画板上的修改单独保存在本机。虚线和聊天短标题为试拟。</p>
 </div>}
 {panel.type==='library'&&<>
 <div className="tabShelf">{['卡片盒','聊天','旧问题','旧画布','公理卡','灵感发酵池'].map(t=><B key={t} active={library===t} onClick={()=>{setLibrary(t);setLibQuery('')}}>{t}</B>)}</div>
 <div className="libSearch"><Search size={16}/><input autoFocus placeholder="搜原话或标题" value={libQuery} onChange={e=>setLibQuery(e.target.value)}/></div>
 <div className="libMeta">{qs?<><B icon={ArrowUp} tip="前五天" onClick={()=>changeDate(-5)}/><B onClick={()=>changeDate(0)}>{dates===api.get().start&&api.get().today===new Date(new Date(dates+'T12:00Z').getTime()+4*86400000).toISOString().slice(0,10)?'最近五天':dates.slice(5)+' 起'}</B><B icon={ArrowDown} tip="后五天" disabled={dates>=api.get().start} onClick={()=>changeDate(5)}/><B icon={RefreshCw} tip="刷新聊天" onClick={async()=>{setArchive([]);setDates(api.get().start);await api.refresh()}}/></>:<span>{library} · 只读</span>}<span>{results.length} {qs?'段':'张'}</span></div>
 <div className="libList" key={library}>{results.map(c=>{
  const book=!!c.tag,k=book?c.k:c.key,exists=allnodes.find(n=>book?n.data.books.includes(k):n.data.refs.some(r=>r.k===k))
  const place=()=>book?attachBook(c.k,panel.owner):piece(c)
  return <div className="libRow" key={k}>
   <button className="libraryTitle" onClick={()=>book?setPanel({...panel,type:'book',book:c,back:panel}):openExcerpt(c)}>
    <Art name={book?classify(c.title):c.art||'note'} ix={c.lane||0}/>
    <span><small>{book?c.tag==='卡片盒'?c.lines.length+' 处原话 · '+c.links.length+' 条线':c.tag:c.time+' · '+c.by}</small><strong>{book?c.title:c.q}</strong></span>
   </button>
   <B icon={exists?Scan:Plus} tip={exists&&!panel.owner?'定位已有卡':panel.owner?'贴进这张卡':'放上画板'} onClick={place}/>
  </div>
 })}{!results.length&&<p>这次没有找到。</p>}</div>
 </>}
 {panel.type==='related'&&<><div className="scrollPad">
 <small>{panel.loading?'正在翻看别处的原话…':'近期对话和旧画布 · 本机 AI 挑选'}</small>
 {!panel.loading&&!panel.matches.length&&<p>暂时没找到接近的原话。</p>}
 {panel.matches.map(c=><div className="proof" key={c.key}><small>{c.time} · {caption(c)}</small><p>{c.q}</p>
 <div className="proofButtons"><B onClick={()=>openExcerpt(c)}>看上下文</B><B icon={Plus} className="soft" onClick={()=>piece(c)}>收进这张卡</B></div></div>)}
 </div></>}
 {panel.type==='split'&&<><div className="scrollPad">
 <small>标题由本机 AI 试拟，勾选想留下的卡。</small>
 {panel.rows.map((r,i)=><label className="splitPick" key={i}><input type="checkbox" checked={r.active} onChange={()=>setPanel({...panel,rows:panel.rows.map(v=>v===r?{...v,active:!v.active}:v)})}/><strong>{r.title}</strong><small>{clip(r.refs[0].text,90)}</small></label>)}
 </div><div className="panelFoot"><B onClick={()=>setPanel({...panel,rows:panel.rows.map(v=>({...v,active:!panel.rows.every(y=>y.active)}))})}>{panel.rows.every(v=>v.active)?'全不选':'全选'}</B>
 <B className="mainBtn" icon={Plus} disabled={!panel.rows.some(r=>r.active)} onClick={placeSplit}>贴上 {panel.rows.filter(r=>r.active).length} 张卡</B></div></>}
 {panel.type==='book'&&<><div className="scrollPad"><h2>{panel.book.title}</h2><p className="plain">{panel.book.text}</p><small>{panel.book.file}</small></div>
 <div className="panelFoot"><B onClick={()=>setPanel(panel.back)}>返回</B><B icon={Plus} className="mainBtn" onClick={()=>attachBook(panel.book.k,panel.owner)}>{panel.owner?'加入这张卡':'放上画板'}</B></div></>}
 {panel.type==='excerpt'&&<><div className="scrollPad"><small>{extras.time} · {extras.by} · {caption(extras)}</small>
 <p className="plain excerpt" onMouseUp={()=>setWord(window.getSelection().toString().trim())} onTouchEnd={()=>setTimeout(()=>setWord(window.getSelection().toString().trim()),100)}>{quoteAt<0?extras.full:<>{extras.full.slice(0,quoteAt)}<mark>{extras.q}</mark>{extras.full.slice(quoteAt+extras.q.length)}</>}</p></div>
 <div className="panelFoot excerptFoot"><small>{!word?'划选原话可以只摘一句':'已划选 '+word.length+' 字'}</small><B icon={Plus} className="mainBtn" onClick={()=>piece(extras,word||extras.full)}>{word?'贴上这句话':panel.owner?'收进这张卡':'贴上这一段'}</B></div></>}
 {current&&inputTitle&&<><div className="scrollPad">
 <label>卡片上写什么</label><textarea autoFocus={!tablet} className="entryTitle" spellCheck="false" placeholder="写下一个想法" value={current.title} onChange={e=>changeNode(panel.id,{title:e.target.value,edited:true,proposal:false},panel.id+':edit')}/>
 <textarea className="entryText" spellCheck="false" placeholder="补充细节…" value={current.note} onChange={e=>changeNode(panel.id,{note:e.target.value},panel.id+':edit')}/>
 {legendItems.length>0&&<LegendSection legendItems={legendItems} activeTag={current.tag||''} compact onPickTag={(tagId,tagColor)=>changeNode(panel.id,{tag:tagId||'',...(tagId&&Number.isInteger(tagColor)?{color:tagColor}:{})})} onChangeLegend={patchLegend}/>}
 <PaperStylePicker color={current.color??0} shape={current.shape||'square'} onColor={color=>changeNode(panel.id,{color})} onShape={shape=>changeNode(panel.id,{shape})}/>
 <ArtPicker value={current.artPicked?(current.art||'note'):current.art} color={current.color??0} renderArt={(id,c)=><Art name={id} ix={c}/>} onPick={art=>changeNode(panel.id,{art,artPicked:true})}/>
 </div><div className="panelFoot"><B icon={PenLine} onClick={()=>drawOn(panel.id)}>手写</B><B className="onlineOnly" onClick={()=>boardLibrary(panel.id)} icon={Layers}>加出处</B><B className="mainBtn" icon={Check} onClick={close}>完成</B></div></>}
 {current&&panel.type==='read'&&<>
 <div className="scrollPad"><small className="readLbl">我的标题与批注</small><h2>{current.title}</h2>
 {current.note?<p className="plain">{current.note}</p>:<p className="quietNote">还没写个人批注（点右上角铅笔补充）</p>}
 {current.proposal&&<small>试拟标题 · 下面保留原话</small>}
 {current.by&&<small className="byTag">最近改动：{formatActor(current.by)} · {formatOpTime(current.by.ts)}</small>}
 {orig(current).map(book=><details key={book.k}><summary>{book.tag}原件 · {clip(book.title,16)}</summary><p className="plain">{book.text}</p></details>)}
 <div className="sect"><b>原始出处（只读） · {evidence(current).length}</b><B className="soft onlineOnly" icon={Plus} onClick={()=>boardLibrary(panel.id)}>加一处</B></div>
 {evidence(current).map((r,j)=><div className="proof" key={r.k+j}>
  <small>{r.by==='AI 原答'?'Codex 已归档原答':r.by} · {r.source}{r.seq?' · #'+r.seq:''}</small><p>{r.text}</p>
  <div className="proofButtons">
  {r.at&&(!offline||tablet)&&<B onClick={()=>openReader(r)} icon={BookOpen}>回原文</B>}
  {r.tid&&(!offline?<B onClick={()=>goOrigin(panel.id,r)} icon={CornerDownLeft}>回原话</B>:<small className="offlineNote">回原话需切到电脑创作台</small>)}
  {r.full&&r.full!==r.text&&<B onClick={()=>setPanel({...panel,type:'excerpt',part:{id:r.k,by:r.by,q:r.text,full:r.full,time:r.time,src:r.source.replace(r.time+' · ',''),art:r.art,tid:r.tid,line:r.line,role:r.role,slice:r.slice,seq:r.seq},back:panel})}>看上下文</B>}
  <B onClick={()=>tear(r)} icon={GitFork}>展开为卡</B>
  {current.refs.includes(r)&&<B icon={X} tip="从这张卡移除原话" onClick={()=>changeNode(panel.id,{refs:current.refs.filter(s=>s!==r)})}/>}</div></div>)}
 {known(current).length>0&&<><div className="sect"><b>原卡还连到</b></div>
 {known(current).filter(l=>kb[l.to]).map(l=><button className="related" key={l.to} onClick={()=>attachBook(l.to,null,panel.id)}><GitFork size={16}/><span>{kb[l.to].title}</span><ArrowUpRight size={17}/></button>)}</>}
 </div>
 <div className="panelFoot"><B icon={GitFork} onClick={()=>branch(panel.id)}>分叉</B><B icon={FilePenLine} className="mainBtn onlineOnly" onClick={makeArticle}>拼文章</B></div></>}
 {panel.type==='link'&&wire&&source&&target&&<>
 <div className="scrollPad"><div className="endpoints"><p>{source.data.title||'便签'}</p><ArrowDown size={18}/><p>{target.data.title||'便签'}</p></div>
 <label>它们是什么关系？</label><input className="field" autoFocus={!tablet} value={wire.data.label} placeholder="给这条线起名" onChange={e=>changeWire(wire.id,{label:e.target.value},wire.id+':label')}/>
 <RelationPicker compact icon={wire.data.icon||''} onPick={(id,label)=>pickRelation(wire,id,label)} onClear={()=>changeWire(wire.id,{icon:''})}/>
 {wire.data.existing&&<div className="proof"><small>卡片盒里的原连接</small><p>{wire.data.why}</p></div>}
 <textarea value={wire.data.comment||''} placeholder="为什么放在一起？" onChange={e=>changeWire(wire.id,{comment:e.target.value},wire.id+':comment')}/>
 <div className="sect"><B icon={Link2} active={!wire.data.guess} onClick={()=>changeWire(wire.id,{guess:false})}>实线</B><B active={wire.data.guess} onClick={()=>changeWire(wire.id,{guess:true})}>虚线 · 试连</B></div>
 {wire.data.by&&<small className="byTag">最近改动：{formatActor(wire.data.by)} · {formatOpTime(wire.data.by.ts)}</small>}
 </div><div className="panelFoot"><B icon={Unlink} tip="断开连线" onClick={()=>{update(b=>({...b,edges:b.edges.filter(e=>e.id!==wire.id)}));close()}}/><B icon={Check} className="mainBtn" onClick={close}>完成</B></div></>}
 {panel.type==='stickers'&&<StickerPanel
  chosen={chosen}
  activeEdge={activeEdge}
  sourceCard={source}
  targetCard={target}
  legendItems={legendItems}
  renderArt={(id,c)=><Art name={id} ix={c}/>}
  clip={clip}
  onPatchCards={patchSelected}
  onChangeLegend={patchLegend}
  onPickRelation={pickRelation}
  onPatchEdge={changeWire}
  onOpenEdgeText={id=>editWire(id)}
 />}
 {panel.type==='dsh'&&<DshPanel
  entry={offline?'tablet':'desk'}
  boardId={boardId}
  boardTitle={currentTitle}
  syncStatus={status}
  selectedCount={selected.length}
  getPromptContext={collectPromptContext}
  readLocalOps={readLocalOps}
  localOpsVersion={opsVer}
  onUndoOp={handleManualUndoOp}
  onNotify={msg}
  onToolMutated={()=>{bumpOps(v=>v+1);if(tablet){clearTimeout(timer);write(false)}}}
 />}
 {panel.type==='chat'&&<>
 <div className="scope"><small>本机 AI · 仅用这 {panel.ids.length} 张卡和这里的对话</small>
 <div>{panel.ids.map(i=>allnodes.find(n=>n.id===i)).filter(Boolean).map(n=><span key={n.id} style={{background:tint[n.data.color]}}>{clip(n.data.title,13)}</span>)}</div></div>
 <div className="scrollPad dialogue">
 {!(doc.chats[panel.session]||[]).length&&<div className="starters">{['这几段原话里，我真正想问的是什么？','哪里说不通？','给我一个具体的例子。'].map(q=><B key={q} onClick={()=>setChatInput(q)}>{q}</B>)}</div>}
 {(doc.chats[panel.session]||[]).map((m,i)=><div key={i} className={'turn '+m.role}><p>{m.text}</p>{m.role==='assistant'&&<B icon={Plus} className="soft" onClick={()=>pinAI(m.text,panel.ids)}>贴成分支</B>}</div>)}
 {busy&&<small>正在读选中的卡…</small>}{error&&<p>{error}</p>}</div>
 <form className="askLine" onSubmit={e=>{e.preventDefault();ask()}}>
 <textarea placeholder="接着问…" aria-label="问选中的卡片" value={chatInput} autoFocus onChange={e=>setChatInput(e.target.value)} onKeyDown={e=>{if(!e.nativeEvent.isComposing&&e.key==='Enter'&&!e.shiftKey){e.preventDefault();ask()}}}/>
 <B icon={Send} disabled={!chatInput.trim()||busy} className="mainBtn" tip="发送" onClick={ask}/></form></>}
 </aside>}
 </div>
 {pdf&&<PdfBoard key={pdf.id} info={pdf} close={()=>{window.PaperDevice?.releasePdf();openPDF(null)}} pen={pen} setPen={setPen}/>}
 </div></BoardMeta.Provider>
}
async function main(){
 if(!window.deskReady)await new Promise(r=>window.addEventListener('desk-ready',r,{once:true}))
 let initial,open,activeId='main',initialBoards=[]
 if(tablet){
  boardIndex=readIndex()
  if(!boardIndex){
   let state=readNative('shared')
   if(!state){
    const previous=readNative('board'),pendMain=readPending('main')
    const sheet=offline&&pendMain?.board&&pendMain.rev===previous?.rev?pendMain.board:previous?.board
    state={rev:-1,board:sheet||empty(),dirty:!!(sheet?.nodes?.length||sheet?.strokes?.length||sheet?.edges?.length)}
   }
   const now=Date.now()/1000
   boardIndex={activeId:'main',boards:[{id:'main',title:'默认画板',created:now,updated:now,rev:state.rev,nodes:state.board?.nodes?.length||0,strokes:state.board?.strokes?.length||0,dirty:!!state.dirty}],pendingDeletes:[]}
   saveIndex(boardIndex,true)
  }
  activeId=boardIndex.activeId
  if(!boardIndex.boards.some(b=>b.id===activeId)){activeId=boardIndex.boards[0].id;boardIndex.activeId=activeId;saveIndex(boardIndex,true)}
  let state=readNative(boardKey(activeId))
  if(!state&&activeId==='main'){
   const previous=readNative('board'),pendMain=readPending('main')
   const sheet=offline&&pendMain?.board&&pendMain.rev===previous?.rev?pendMain.board:previous?.board
   if(sheet)state={rev:-1,board:sheet,dirty:!!(sheet.nodes?.length||sheet.strokes?.length||sheet.edges?.length)}
  }
  if(!state)state={rev:0,board:empty(),dirty:false}
  live.id=activeId;live.rev=state.rev;live.base=state.dirty?state.base:state.board
  initial=state.board||empty()
  if(state.dirty)live.queue=initial
  const pend=readPending(activeId)
  if(paired&&pend?.board){
   initial=reconcile(pend.base||(pend.rev===live.rev&&live.base)||empty(),pend.board,initial)
   live.queue=initial
  }
  open={items:[]}
  if(paired){
   try{open=await request('canvas',{id:activeId})}catch{}
   if(!open._cached&&open.boards)mergeBoards(open.boards,open.deletedIds||[])
   if(!live.queue&&open.deleted&&!open._cached&&boardIndex.boards.length){
    window.PaperDevice.drop?.(boardKey(activeId))
    activeId=boardIndex.boards[0].id;boardIndex.activeId=activeId;saveIndex(boardIndex,true)
    let st2=readNative(boardKey(activeId))||{rev:0,board:empty(),dirty:false}
    live.id=activeId;live.rev=st2.rev;live.base=st2.dirty?st2.base:st2.board
    initial=st2.board||empty();live.queue=st2.dirty?initial:null
    try{
     open=await request('canvas',{id:activeId})
     if(!live.queue&&open.board&&(!open._cached||!live.rev)&&open.rev>=live.rev){live.rev=open.rev;initial=live.base=open.board}
    }catch{}
   }else if(!live.queue&&open.board&&(!open._cached||!live.rev)&&open.rev>=live.rev){
    live.rev=open.rev;initial=live.base=open.board
   }
  }
  checkpoint(true)
  localStorage.removeItem(pendingKey(activeId));if(activeId==='main')localStorage.removeItem('pendingMap')
  initialBoards=[...boardIndex.boards]
 }else{
  try{activeId=localStorage.getItem('activeBoardId')||'main'}catch{activeId='main'}
  open=openLocalDraft(await request('canvas',{id:activeId}))
  if((open.deleted||open.missing)&&open.boards?.length){
   activeId=open.boards[0].id
   try{localStorage.setItem('activeBoardId',activeId)}catch{}
   open=await request('canvas',{id:activeId})
  }
  live.id=open.id||activeId;live.rev=open.rev||0;live.base=open.board||empty()
 }
 seed=api.get().seed;lib=open.items||[];kb=Object.fromEntries(lib.map(b=>[b.k,b]))
 if(!tablet){
  initial=open.board||(live.id==='main'&&!offline?startBoard():empty())
  const pend=readPending(live.id)
  if(pend?.board){
   initial=pend.rev===open.rev?pend.board:reconcile(pend.base||empty(),pend.board,initial)
   saveBoard(initial)
  }
  const now=Date.now()/1000
  initialBoards=open.boards?desktopBoards(open.boards,open.deletedIds):[{id:live.id,title:open.title||'默认画板',created:now,updated:now,rev:live.rev,nodes:initial.nodes.length,strokes:initial.strokes.length}]
 }
 createRoot(document.getElementById('canvasRoot')).render(<ReactFlowProvider><Board initial={initial} initialBoardId={live.id} initialBoards={initialBoards}/></ReactFlowProvider>)
}
main().catch(e=>{console.error(e);document.body.classList.remove('boardOn');api.notify('画板未连接，五天全景仍可用。',true)})
