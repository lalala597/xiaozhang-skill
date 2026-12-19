import React,{useState,useEffect,useRef,useCallback} from 'react'
import {Plus,History,MoreHorizontal,X,Copy,Maximize2,Sparkles,RotateCcw,FilePlus} from 'lucide-react'
import './writer.css'

const stateKey=id=>'writerState:'+(id||'main')
export function readWriterState(boardId){
 try{return JSON.parse(localStorage.getItem(stateKey(boardId))||'null')}catch{return null}
}
export function saveWriterState(boardId,patch){
 try{
  const prev=readWriterState(boardId)||{}
  localStorage.setItem(stateKey(boardId),JSON.stringify({...prev,...patch}))
 }catch{}
}
const isNarrowViewport=()=>window.innerWidth<=1020||window.innerHeight>window.innerWidth*1.15
const readStoredSize=(k,def,min,max)=>{
 try{const v=Number(localStorage.getItem(k));return Number.isFinite(v)&&v>=min&&v<=max?v:def}catch{return def}
}
const clipText=(s,n)=>s&&s.length>n?s.slice(0,n-1)+'…':String(s||'')

export function WritePanel({boardId,boardTitle,draftsApi,chosen,onClose,onKeepCardVisible,onNotify,onLayoutSize}){
 const [narrow,setNarrow]=useState(isNarrowViewport)
 const [width,setWidth]=useState(()=>readStoredSize('writerWidth',440,320,760))
 const [height,setHeight]=useState(()=>readStoredSize('writerHeight',Math.round(window.innerHeight*0.44),180,Math.round(window.innerHeight*0.68)))
 const [imeMaxH,setImeMaxH]=useState(null)
 const [docs,setDocs]=useState(()=>draftsApi?.list?.()||[])
 const [status,setStatus]=useState(()=>draftsApi?.status?.()||{dirty:false,saving:false,blocked:false,offline:false})
 const [docId,setDocId]=useState(()=>{
  const saved=readWriterState(boardId)
  const list=draftsApi?.list?.()||[]
  if(saved?.docId&&list.some(d=>d.id===saved.docId))return saved.docId
  return ''
 })
 const [title,setTitle]=useState('')
 const [body,setBody]=useState('')
 const [showHist,setShowHist]=useState(false)
 const [showMenu,setShowMenu]=useState(false)
 const [aiBusy,setAiBusy]=useState(false)
 const bodyRef=useRef(null),heldRef=useRef(false),selRef=useRef({start:0,end:0,scrollTop:0}),baseHRef=useRef(window.innerHeight)
 const dragRef=useRef(null),closingRef=useRef(false)

 const syncDocFromStore=useCallback(id=>{
  const d=id?draftsApi?.get?.(id):null
  setTitle(d?.title||'')
  setBody(d?.body||'')
  heldRef.current=false
 },[draftsApi])

 useEffect(()=>{
  const saved=readWriterState(boardId)
  const list=draftsApi?.list?.()||[]
  setDocs([...list])
  const nextId=saved?.docId&&list.some(d=>d.id===saved.docId)?saved.docId:''
  setDocId(nextId)
  syncDocFromStore(nextId)
  selRef.current={start:saved?.selStart||0,end:saved?.selEnd||0,scrollTop:saved?.scrollTop||0}
  requestAnimationFrame(()=>{
   const el=bodyRef.current
   if(el){
    if(saved?.scrollTop)el.scrollTop=saved.scrollTop
    try{el.setSelectionRange(selRef.current.start,selRef.current.end)}catch{}
   }
  })
 },[boardId,draftsApi,syncDocFromStore])

 useEffect(()=>{
  if(!draftsApi?.subscribe)return
  return draftsApi.subscribe(st=>{
   setStatus(st)
   setDocs([...(draftsApi.list?.()||[])])
  })
 },[draftsApi])

 useEffect(()=>{
  const onResize=()=>{
   const vv=window.visualViewport
   const curH=vv?vv.height:window.innerHeight
   const imeOpen=curH<baseHRef.current-110
   if(!imeOpen){
    setNarrow(isNarrowViewport())
    if(window.innerHeight>baseHRef.current)baseHRef.current=window.innerHeight
   }
  }
  const onVV=()=>{
   const vv=window.visualViewport
   if(!vv)return
   const imeOpen=vv.height<baseHRef.current-110
   if(imeOpen){
    setNarrow(prev=>{
     if(prev){
      const maxAllowed=Math.max(180,Math.floor(vv.height*0.46))
      setImeMaxH(maxAllowed)
      requestAnimationFrame(()=>{
       onKeepCardVisible?.()
       if(document.activeElement===bodyRef.current)bodyRef.current?.scrollIntoView({block:'nearest'})
      })
     }
     return prev
    })
   }else{
    setImeMaxH(null)
    setNarrow(isNarrowViewport())
    if(vv.height>baseHRef.current)baseHRef.current=vv.height
   }
  }
  window.addEventListener('resize',onResize)
  window.visualViewport?.addEventListener('resize',onVV)
  return ()=>{
   window.removeEventListener('resize',onResize)
   window.visualViewport?.removeEventListener('resize',onVV)
  }
 },[onKeepCardVisible])

 const effectiveH=imeMaxH!=null?Math.min(height,imeMaxH):height
 useEffect(()=>{
  onLayoutSize?.({narrow,width,height:effectiveH})
 },[narrow,width,effectiveH,onLayoutSize])

 const persistCursor=useCallback((overrideId,keepOpen)=>{
  const el=bodyRef.current
  const curId=overrideId!==undefined?overrideId:(readWriterState(boardId)?.docId||'')
  if(el){
   selRef.current={start:el.selectionStart??0,end:el.selectionEnd??0,scrollTop:el.scrollTop??0}
  }
  const patch={docId:curId,selStart:selRef.current.start,selEnd:selRef.current.end,scrollTop:selRef.current.scrollTop}
  if(keepOpen!==undefined)patch.open=keepOpen
  saveWriterState(boardId,patch)
 },[boardId])

 useEffect(()=>{
  closingRef.current=false
  saveWriterState(boardId,{open:true})
  return ()=>{
   persistCursor(undefined,closingRef.current?false:undefined)
   draftsApi?.flush?.()
  }
 },[boardId,persistCursor,draftsApi])

 function ensureDoc(){
  if(docId&&draftsApi?.get?.(docId))return docId
  const created=draftsApi?.createBlank?.(boardId,'')
  if(!created)return ''
  setDocId(created.id)
  setDocs([...(draftsApi.list?.()||[])])
  saveWriterState(boardId,{open:true,docId:created.id})
  return created.id
 }

 function handleTitleChange(val){
  const id=ensureDoc();if(!id)return
  if(!heldRef.current){draftsApi?.snapshot?.(id,'上次修改前');heldRef.current=true}
  setTitle(val)
  draftsApi?.update?.(id,{title:val,boardId})
 }
 function handleBodyChange(val){
  const id=ensureDoc();if(!id)return
  if(!heldRef.current){draftsApi?.snapshot?.(id,'上次修改前');heldRef.current=true}
  setBody(val)
  draftsApi?.update?.(id,{body:val,boardId})
  if(bodyRef.current){
   selRef.current={start:bodyRef.current.selectionStart??val.length,end:bodyRef.current.selectionEnd??val.length,scrollTop:bodyRef.current.scrollTop??0}
  }
 }
 function handleSelectDoc(nextId){
  persistCursor(docId)
  draftsApi?.flush?.()
  setDocId(nextId)
  syncDocFromStore(nextId)
  setShowHist(false);setShowMenu(false)
  saveWriterState(boardId,{open:true,docId:nextId,selStart:0,selEnd:0,scrollTop:0})
 }
 function handleNewBlank(){
  persistCursor(docId)
  draftsApi?.flush?.()
  const d=draftsApi?.createBlank?.(boardId,'')
  if(!d)return
  setDocs([...(draftsApi.list?.()||[])])
  setDocId(d.id);setTitle('');setBody('');heldRef.current=false;setShowHist(false);setShowMenu(false)
  saveWriterState(boardId,{open:true,docId:d.id,selStart:0,selEnd:0,scrollTop:0})
  requestAnimationFrame(()=>bodyRef.current?.focus())
  onNotify?.('已新建空白稿件')
 }
 function buildQuoteText(){
  const parts=[]
  for(const n of chosen||[]){
   const d=n.data||{}
   if(d.refs?.length){
    for(const r of d.refs){
     const prefix=r.by&&r.by!=='我'?'【'+r.by+'】':''
     parts.push(prefix+String(r.text||'').trim())
    }
   }else{
    const txt=[d.title,d.note].filter(Boolean).join('\n').trim()
    if(txt)parts.push(txt)
   }
  }
  return parts.filter(Boolean).join('\n\n')
 }
 function handleInsertQuote(){
  const txt=buildQuoteText()
  if(!txt){onNotify?.('选中的卡里没有可引用的原话');return}
  const id=ensureDoc();if(!id)return
  draftsApi?.snapshot?.(id,'引用原话前')
  heldRef.current=true
  const el=bodyRef.current
  const cur=body
  const pos=Math.min(cur.length,Math.max(0,el?el.selectionStart:selRef.current.start))
  const end=Math.min(cur.length,Math.max(pos,el?el.selectionEnd:selRef.current.end))
  const before=cur.slice(0,pos)
  const after=cur.slice(end)
  const lead=before&&!/\n$/.test(before)?'\n\n':''
  const trail=after&&!/^\n/.test(after)?'\n\n':''
  const insert=lead+txt+trail
  const next=before+insert+after
  const caret=before.length+lead.length+txt.length
  setBody(next)
  draftsApi?.update?.(id,{body:next,boardId})
  requestAnimationFrame(()=>{
   if(bodyRef.current){
    bodyRef.current.focus()
    try{bodyRef.current.setSelectionRange(caret,caret)}catch{}
    selRef.current={start:caret,end:caret,scrollTop:bodyRef.current.scrollTop}
    saveWriterState(boardId,{open:true,docId:id,selStart:caret,selEnd:caret,scrollTop:bodyRef.current.scrollTop})
   }
  })
 }
 function handleRestore(idx){
  if(!docId)return
  const d=draftsApi?.restore?.(docId,idx)
  if(d){setTitle(d.title||'');setBody(d.body||'');heldRef.current=false;setShowHist(false);onNotify?.('已恢复旧版')}
 }
 async function handleCopy(){
  const t=[title,body].filter(Boolean).join('\n\n').trim()
  if(!t){onNotify?.('当前还没有内容');return}
  try{await navigator.clipboard.writeText(t);onNotify?.('已复制')}
  catch{bodyRef.current?.select();document.execCommand('copy');onNotify?.('已选中正文')}
 }
 function handleFork(){
  if(!docId)return
  const d=draftsApi?.fork?.(docId)
  if(d){setDocs([...(draftsApi.list?.()||[])]);setDocId(d.id);setTitle(d.title||'');setBody(d.body||'');setShowMenu(false);saveWriterState(boardId,{open:true,docId:d.id});onNotify?.('已另存副本')}
 }
 async function handleOptionalAi(){
  if(aiBusy)return
  const id=ensureDoc();if(!id)return
  const mats=(chosen||[]).flatMap(n=>(n.data?.refs?.length?n.data.refs:[{time:'',by:'画板',text:[n.data?.title,n.data?.note].filter(Boolean).join('\n')}]).map(r=>({time:r.time||'',by:r.by||'我',q:String(r.text||'').slice(0,1800)}))).filter(m=>m.q)
  if(!mats.length&&!body.trim()){onNotify?.('先写几句或在画板上选中卡片，再点 AI 试写');return}
  setAiBusy(true);setShowMenu(false)
  try{
   const res=await draftsApi?.aiDraft?.(id,'article',mats)
   if(res?.ok&&res.doc){
    setDocs([...(draftsApi.list?.()||[])])
    setDocId(res.doc.id)
    setTitle(res.doc.title||'')
    setBody(res.doc.body||'')
    saveWriterState(boardId,{open:true,docId:res.doc.id})
   }
  }finally{setAiBusy(false)}
 }
 function startDrag(e){
  e.preventDefault();e.stopPropagation()
  const sx=e.clientX,sy=e.clientY,sw=width,sh=effectiveH
  dragRef.current={sx,sy,sw,sh}
  const el=e.currentTarget;el.classList.add('dragging')
  el.setPointerCapture?.(e.pointerId)
  const onMove=ev=>{
   if(!dragRef.current)return
   if(narrow){
    const next=Math.max(180,Math.min(Math.round(window.innerHeight*0.68),sh+(sy-ev.clientY)))
    setHeight(next)
    try{localStorage.setItem('writerHeight',String(next))}catch{}
   }else{
    const next=Math.max(320,Math.min(Math.min(760,Math.round(window.innerWidth*0.62)),sw+(sx-ev.clientX)))
    setWidth(next)
    try{localStorage.setItem('writerWidth',String(next))}catch{}
   }
  }
  const onUp=()=>{
   dragRef.current=null;el.classList.remove('dragging')
   window.removeEventListener('pointermove',onMove)
   window.removeEventListener('pointerup',onUp)
   window.removeEventListener('pointercancel',onUp)
  }
  window.addEventListener('pointermove',onMove)
  window.addEventListener('pointerup',onUp)
  window.addEventListener('pointercancel',onUp)
 }
 function handleClose(){
  closingRef.current=true
  persistCursor(undefined,false)
  draftsApi?.flush?.()
  onClose?.()
 }

 const activeDoc=docId?draftsApi?.get?.(docId):null
 const snapshots=activeDoc?.snapshots||[]
 const statusLabel=status.blocked?'未同步':status.saving||status.dirty?'保存中':status.offline?'已存本机':'已同步'
 const wordCount=body.replace(/\s/g,'').length
 const quoteLabel=(chosen||[]).length===1?'已选：'+clipText(chosen[0].data?.title||'未命名卡',14):'已选 '+chosen.length+' 张卡'

 return <aside className="rightPanel writePane" onPointerDown={e=>e.stopPropagation()} style={narrow?{'--writer-h':effectiveH+'px'}:{'--writer-w':width+'px'}}>
  <div className="writeHandle" onPointerDown={startDrag} title={narrow?'拖动调整写作区高度':'拖动调整写作栏宽度'}/>
  <div className="wrHead">
   <select className="wrDocSel" aria-label="选择稿件" value={docId} onChange={e=>handleSelectDoc(e.target.value)}>
    <option value="">新建空白 / 选一篇旧稿</option>
    {docs.map(d=><option key={d.id} value={d.id}>{clipText(d.title||d.headline||'未命名稿件',22)}{d.stamp?' · '+String(d.stamp).slice(5):''}</option>)}
   </select>
   <span className={'wrState'+(status.blocked?' warn':'')}>{statusLabel}</span>
   <button type="button" className="bx" title="新建空白稿" aria-label="新建空白稿" onClick={handleNewBlank}><FilePlus size={16}/></button>
   <button type="button" className={'bx'+(showHist?' on':'')} title="版本历史" aria-label="版本历史" onClick={()=>{setShowHist(!showHist);setShowMenu(false)}}><History size={16}/></button>
   <button type="button" className={'bx'+(showMenu?' on':'')} title="更多" aria-label="更多" onClick={()=>{setShowMenu(!showMenu);setShowHist(false)}}><MoreHorizontal size={16}/></button>
   <button type="button" className="bx" title="收起写作栏" aria-label="收起写作栏" onClick={handleClose}><X size={17}/></button>
  </div>
  {status.offline&&<div className="wrBanner">离线：稿件已暂存本机，连回电脑后自动同步。</div>}
  {status.blocked&&<div className="wrBanner">另一页更新了稿件，当前页未覆盖，请先保存备份再刷新。</div>}
  {(chosen||[]).length>0&&<div className="wrQuoteBar">
   <span>{quoteLabel}</span>
   <button type="button" className="wrQuoteBtn" onMouseDown={e=>e.preventDefault()} onClick={handleInsertQuote}>引用原话</button>
  </div>}
  {showMenu&&<div className="wrMenu">
   <button type="button" onClick={handleCopy}><Copy size={13}/> 复制全文</button>
   <button type="button" disabled={!docId} onClick={handleFork}><Plus size={13}/> 另存副本</button>
   <button type="button" disabled={!docId} onClick={()=>{persistCursor();draftsApi?.flush?.();draftsApi?.openFull?.(docId)}}><Maximize2 size={13}/> 全屏编辑</button>
  </div>}
  {showHist?<div className="wrHistory">
   {snapshots.map((s,i)=><div className="wrSnap" key={i}>
    <div className="wrSnapHead"><strong>{clipText(s.title||s.hook||'未命名',20)}</strong><small>{s.at} · {s.why}</small></div>
    <p>{clipText(s.body||s.voice||'',160)}</p>
    <div><button type="button" className="bx" onClick={()=>handleRestore(i)}><RotateCcw size={13}/> 恢复这版</button></div>
   </div>)}
   {!snapshots.length&&<p className="wrEmptyHint">修改稿件后，旧版本会自动留在这里。</p>}
  </div>:<div className="wrBody">
   <input className="wrTitle" aria-label="稿件标题" placeholder="写个标题（可留空）" value={title} onChange={e=>handleTitleChange(e.target.value)} onBlur={()=>persistCursor()}/>
   <textarea ref={bodyRef} className="wrTextarea" aria-label="稿件正文" placeholder="看着左边的画板直接写；需要哪句原话，点选卡片后点上方「引用原话」。" value={body}
    onChange={e=>handleBodyChange(e.target.value)}
    onSelect={()=>{if(bodyRef.current)selRef.current={start:bodyRef.current.selectionStart??0,end:bodyRef.current.selectionEnd??0,scrollTop:bodyRef.current.scrollTop??0}}}
    onScroll={()=>{if(bodyRef.current)selRef.current.scrollTop=bodyRef.current.scrollTop}}
    onFocus={()=>{if(narrow)requestAnimationFrame(()=>onKeepCardVisible?.())}}
    onBlur={()=>persistCursor()}/>
  </div>}
  <div className="wrFoot">
   <span>{wordCount} 字{boardTitle?' · '+clipText(boardTitle,12):''}</span>
   <span>{activeDoc?(activeDoc.source||'编辑稿'):'直接打字即新建空白稿'}</span>
  </div>
 </aside>
}
