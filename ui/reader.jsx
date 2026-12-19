import React,{useEffect,useRef,useState,useMemo} from 'react'
import {BookOpen,ChevronLeft,ChevronRight,RefreshCw,Plus,Check,ArrowUpRight,Search,Link2,Highlighter,Expand,Shrink,X} from 'lucide-react'
import './reader.css'

const MAIN_GROUPS=[
 ['world','世界发生了什么'],
 ['authors','我关注的'],

]
const SECTION_LABEL={
 world:'世界发生了什么',
 authors:'我关注的',
 needs:'大家在问什么',
 column:'专栏'
}
const VALID_TABS=new Set(['world','authors','needs','column','recent'])
const PAGE_INIT=20
const PAGE_STEP=20

const stored=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}}
const save=(key,v)=>{try{localStorage.setItem(key,JSON.stringify(v))}catch{}}
const cleanTitle=s=>(s||'').replace(/\*\*/g,'').trim()
const isHuzige=s=>/问答/.test(s||'')

function fmtUpdated(s){
 if(!s)return ''
 const m=String(s).match(/(\d{2}-\d{2})[T\s](\d{2}:\d{2})/)
 if(m)return m[1]+' '+m[2]
 return String(s).slice(0,16)
}

function hasEnglishText(s){
 if(!s)return false
 const latin=(s.match(/[A-Za-z]/g)||[]).length
 const cjk=(s.match(/[\u4e00-\u9fff]/g)||[]).length
 return latin>=16&&latin>cjk*1.5
}

function isEnglishDoc(doc){
 if(!doc||!doc.blocks?.length)return false
 if(doc.original&&doc.original.trim())return true
 if(/^en\b/i.test(doc.lang||''))return true
 const sample=doc.blocks.slice(0,3).map(b=>b.text||'').join('\n').slice(0,800)
 return hasEnglishText(sample)
}

function isCollapsibleAnswer(doc,block,i){
 if(!doc||!block||i===0)return false
 const by=(block.by||'').trim()
 if(isHuzige(by))return true
 if((isHuzige(doc.author)||doc.id?.startsWith('z'))&&!/提问|问题|追问/.test(by))return true
 return false
}

function endpoint(el,offset){
 const row=(el.nodeType===3?el.parentNode:el)?.closest?.('.readText')
 if(!row)return
 const r=document.createRange()
 r.setStart(row,0);r.setEnd(el,offset)
 return [+row.dataset.part,+row.dataset.start+r.toString().length]
}

function extract(doc,i,begin,end){
 const {by,text}=doc.blocks[i],raw=text.slice(begin,end)
 begin+=raw.length-raw.trimStart().length
 const value=raw.trim()
 if(!value)return null
 const at={id:doc.id,version:doc.version,part:i,start:begin,end:begin+value.length}
 return {k:['read',at.id,at.version,i,begin,at.end].join(':'),by,text:value,time:doc.day,art:'book',
  source:[doc.day,doc.kind,doc.title||doc.original].filter(Boolean).join(' · '),at}
}

function paint(text,offset,marks,focus,locate){
 if(!marks.length)return text
 const pts=new Set([0,text.length])
 for(const {at} of marks){
  pts.add(Math.max(0,at.start-offset));pts.add(Math.min(text.length,at.end-offset))
 }
 const sorted=[...pts].sort((a,b)=>a-b)
 return sorted.slice(1).map((b,i)=>{
  const a=sorted[i],hits=marks.filter(m=>m.at.start<=offset+a&&m.at.end>=offset+b)
  const m=hits.find(m=>m.k===focus)||hits[0]
  const value=text.slice(a,b)
  return m?<mark key={i} data-mark={m.k} onClick={e=>{
   e.stopPropagation();if(getSelection()?.isCollapsed)locate(m)
  }}>{value}</mark>:value
 })
}

function matchesSearch(item,q){
 if(!q)return true
 const hay=[item.title,item.original,item.author,item.aliases,item.kind].filter(Boolean).join(' ').toLowerCase()
 return q.toLowerCase().split(/\s+/).filter(Boolean).every(w=>hay.includes(w))
}

function itemAuthor(t){
 return t.author||(t.id?.startsWith('z')?'问答':'')
}

export function Reader({request,entry,allnodes,owner,place,find,close}){
 const [shelf,setShelf]=useState(null)
 const [doc,setDoc]=useState(null)
 const [group,tab]=useState(()=>{
  const g=stored('rdTab','authors')
  return VALID_TABS.has(g)?g:'world'
 })
 const [search,query]=useState('')
 const [author,filter]=useState('')
 const [archive,setArchive]=useState(false)
 const [needsMode,setNeedsMode]=useState('pick')
 const [topic,setTopic]=useState(null)
 const [showAllTopics,setShowAllTopics]=useState(false)
 const [showAllChips,setShowAllChips]=useState(false)
 const [count,limit]=useState(PAGE_INIT)
 const [wide,toggle]=useState(false)
 const [choice,choose]=useState(null)
 const [focus,setFocus]=useState('')
 const [busy,setBusy]=useState(false)
 const [writingColumn,setWritingColumn]=useState(false)
 const [translating,setTranslating]=useState(false)
 const [toggling,setToggling]=useState('')
 const [hint,setHint]=useState({text:'',err:false})
 const [expandedAnswers,setExpandedAnswers]=useState({})
 const [translations,setTranslations]=useState({})

 const scroll=useRef(null)
 const serial=useRef(0)
 const savedTop=useRef(0)
 const scrollTimer=useRef(0)
 const needRefresh=useRef(false)
 const docSigRef=useRef('')

 const tell=(text,err=false)=>setHint({text:text||'',err:Boolean(err)})

 useEffect(()=>()=>clearTimeout(scrollTimer.current),[])

 const matches=useMemo(()=>allnodes.flatMap(n=>n.data.refs.filter(r=>r.at).map(r=>({...r,node:n.id}))),[allnodes])
 const marks=useMemo(()=>matches.filter(r=>r.at.id===doc?.id&&r.at.version===doc?.version),[matches,doc])
 const rows=useMemo(()=>doc?.blocks?.map((block,i)=>Array.from((block.text||'').matchAll(/[^\n]+/g)).filter(m=>m[0].trim()).map(m=>({
  i,start:m.index,end:m.index+m[0].length,value:m[0]
 })))||[],[doc])

 const allItems=useMemo(()=>shelf?.items||[],[shelf])
 const needsItems=useMemo(()=>allItems.filter(t=>t.group==='needs'),[allItems])

 const needsAuthors=useMemo(()=>{
  const set=new Set()
  for(const k of Object.keys(shelf?.topics||{}))if(k)set.add(k)
  for(const t of needsItems){const a=itemAuthor(t);if(a)set.add(a)}
  const arr=[...set]
  const hz=arr.find(isHuzige)
  return hz?[hz,...arr.filter(a=>a!==hz)]:arr
 },[shelf,needsItems])

 const huzigeKey=useMemo(()=>needsAuthors.find(isHuzige)||'',[needsAuthors])

 const activeNeedsAuthor=useMemo(()=>{
  if(group!=='needs')return ''
  if(author==='__all__')return '__all__'
  if(author&&needsAuthors.includes(author))return author
  return huzigeKey||needsAuthors[0]||'__all__'
 },[group,author,needsAuthors,huzigeKey])

 const baseList=useMemo(()=>{
  if(group==='recent')return shelf?.recent||[]
  if(group==='sources')return []
  return allItems.filter(t=>t.group===group)
 },[shelf,allItems,group])

 const groupAuthors=useMemo(()=>{
  if(group==='needs')return needsAuthors
  const set=new Set()
  for(const t of baseList){const a=itemAuthor(t);if(a)set.add(a)}
  if(group==='authors'&&huzigeKey&&!set.has(huzigeKey)){
   const src=shelf?.sources?.find(s=>isHuzige(s.name))
   if(!src||src.enabled!==false)set.add(huzigeKey)
  }
  const arr=[...set]
  if(group==='authors'){
   const hz=arr.find(isHuzige)
   if(hz)return [hz,...arr.filter(a=>a!==hz)]
  }
  return arr
 },[group,needsAuthors,baseList,huzigeKey,shelf])

 const activeTopics=useMemo(()=>{
  if(group!=='needs'||!activeNeedsAuthor||activeNeedsAuthor==='__all__')return []
  const map=shelf?.topics||{}
  const list=map[activeNeedsAuthor]
  return Array.isArray(list)?list:[]
 },[group,activeNeedsAuthor,shelf])

 const needsPool=useMemo(()=>{
  if(group!=='needs')return []
  if(activeNeedsAuthor==='__all__')return needsItems
  return needsItems.filter(t=>itemAuthor(t)===activeNeedsAuthor)
 },[group,needsItems,activeNeedsAuthor])

 const needsPickCount=useMemo(()=>needsPool.filter(t=>t.pick).length,[needsPool])

 const shown=useMemo(()=>{
  const q=search.trim()
  if(group==='needs'){
   if(topic){
    const idSet=new Set(topic.ids||[])
    let hit=needsPool.filter(t=>idSet.has(t.id))
    if(!hit.length&&idSet.size)hit=needsItems.filter(t=>idSet.has(t.id))
    if(!hit.length&&idSet.size)hit=allItems.filter(t=>idSet.has(t.id))
    return q?hit.filter(t=>matchesSearch(t,q)):hit
   }
   if(q)return needsPool.filter(t=>matchesSearch(t,q))
   if(needsMode==='pick'&&needsPickCount>0)return needsPool.filter(t=>t.pick)
   return needsPool
  }
  if((group==='authors'||group==='world')&&!author&&!q){
   const seen=new Set(),front=[],rest=[]
   for(const t of baseList){
    const a=itemAuthor(t)
    if(seen.has(a))rest.push(t)
    else front.push(t)
    seen.add(a)
   }
   return [...front,...rest]
  }
  return baseList.filter(t=>(!author||itemAuthor(t)===author)&&matchesSearch(t,q))
 },[group,topic,needsPool,needsItems,allItems,search,needsMode,needsPickCount,baseList,author])

 const sourceSections=useMemo(()=>{
  const list=shelf?.sources||[]
  const map=new Map()
  for(const s of list){
   const key=!s.enabled?'已暂停':s.section==='本地'?'本地存档与提问':'手动刷新'
   if(!map.has(key))map.set(key,[])
   map.get(key).push(s)
  }
  const order=['手动刷新','本地存档与提问','已暂停']
  const keys=[...order.filter(k=>map.has(k)),...[...map.keys()].filter(k=>!order.includes(k))]
  return keys.map(k=>({key:k,label:SECTION_LABEL[k]||(k==='other'?'其他来源':k),items:map.get(k)}))
 },[shelf])

 function openDocPayload(v,ref,id){
  docSigRef.current=v.id+':'+(v.version||'')
  setDoc(v)
  setTranslations({})
  setTranslating(false)
  setExpandedAnswers(ref?.at&&typeof ref.at.part==='number'?{[ref.at.part]:true}:{})
  setFocus(ref?.k||'')
  if(v._cached)tell('离线副本')
  else if(!v.blocks?.length)tell('目前只有标题，可以试试载入正文。')
  else tell('')
  setShelf(prev=>{
   if(!prev)return prev
   const {blocks,url,...meta}=v
   meta.opened=new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString()
   return {...prev,recent:[meta,...(prev.recent||[]).filter(t=>t.id!==v.id||t.version!==v.version)]}
  })
  save('rdLast',{id:v.id,version:v.version,title:v.title,original:v.original,author:v.author,group:v.group})
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
   if(serial.current!==id||!scroll.current)return
   const m=ref&&[...scroll.current.querySelectorAll('mark')].find(el=>el.dataset.mark===ref.k)
   if(m)m.scrollIntoView({block:'center'})
   else scroll.current.scrollTop=stored('rdpos:'+v.id+(v.version||''),0)
  }))
 }

 async function go(params={},ref=null){
  const id=++serial.current
  setBusy(true);tell('');choose(null)
  try{
   const v=await request('reading',{archive,...params})
   if(id!==serial.current)return
   if(v?.items){
    setArchive(params.archive??archive);setShelf(v);setDoc(null);docSigRef.current='';setTranslations({});setExpandedAnswers({})
    tell(v._cached?'离线目录':v.note||'')
    requestAnimationFrame(()=>{if(scroll.current)scroll.current.scrollTop=savedTop.current})
   }else if(v){
    openDocPayload(v,ref,id)
   }
  }catch(e){
   if(id===serial.current)tell(e?.message||'载入失败，请稍后重试。',true)
  }finally{
   if(id===serial.current)setBusy(false)
  }
 }

 useEffect(()=>{
  const a=entry?.at
  if(a)go({id:a.id,version:a.version},entry)
  else go()
  return ()=>{serial.current++}
 },[entry])

 useEffect(()=>{
  if(!doc)return
  function select(){
   const s=getSelection()
   if(!s||s.isCollapsed||!s.rangeCount)return
   const r=s.getRangeAt(0)
   if(!scroll.current?.contains(r.commonAncestorContainer))return
   const a=endpoint(r.startContainer,r.startOffset),b=endpoint(r.endContainer,r.endOffset)
   if(!a||!b||a[0]!==b[0]){choose(null);tell('请分别摘取不同人的原话。');return}
   choose(extract(doc,a[0],a[1],b[1]));tell('')
  }
  document.addEventListener('selectionchange',select)
  return ()=>document.removeEventListener('selectionchange',select)
 },[doc])

 function scrollTopNow(){
  savedTop.current=0
  if(scroll.current)scroll.current.scrollTop=0
 }

 function reset(g){
  tab(g)
  filter('')
  query('')
  setTopic(null)
  setNeedsMode('pick')
  setShowAllTopics(false)
  setShowAllChips(false)
  limit(PAGE_INIT)
  if(VALID_TABS.has(g))save('rdTab',g)
  scrollTopNow()
  tell('')
 }

 function jumpAuthor(name,fromGroup,toggleable=false){
  if(!name)return
  const leavingDoc=Boolean(doc)
  if(leavingDoc){
   ++serial.current
   setBusy(false);setWritingColumn(false);setDoc(null);docSigRef.current='';choose(null);setFocus('')
   setTranslations({});setExpandedAnswers({})
  }
  if(isHuzige(name)){
   const target=huzigeKey||name
   tab('needs')
   save('rdTab','needs')
   filter(target)
   setNeedsMode('pick')
   setTopic(null)
   setShowAllTopics(false)
   query('')
   limit(PAGE_INIT)
   scrollTopNow()
   tell('')
  }else{
   let targetGroup=fromGroup
   if(!['world','authors','needs','column'].includes(targetGroup)){
    const found=allItems.find(t=>itemAuthor(t)===name&&['world','authors','needs','column'].includes(t.group))
    targetGroup=found?.group||'world'
   }
   const sameSpot=toggleable&&!leavingDoc&&group===targetGroup&&author===name&&targetGroup!=='needs'
   tab(targetGroup)
   save('rdTab',targetGroup)
   filter(sameSpot?'':name)
   setTopic(null)
   setNeedsMode('pick')
   setShowAllTopics(false)
   query('')
   limit(PAGE_INIT)
   scrollTopNow()
   tell('')
  }
  if(leavingDoc&&(!shelf||needRefresh.current)){
   needRefresh.current=false
   go()
  }
 }

 function open(t){
  savedTop.current=scroll.current?.scrollTop||0
  go({id:t.id,version:t.version})
 }

 function back(){
  ++serial.current
  setBusy(false);setWritingColumn(false);setTranslating(false)
  setDoc(null);docSigRef.current='';choose(null);tell('');setFocus('')
  setTranslations({});setExpandedAnswers({})
  if(!shelf||needRefresh.current){
   needRefresh.current=false
   go()
  }else{
   requestAnimationFrame(()=>{if(scroll.current)scroll.current.scrollTop=savedTop.current})
  }
 }

 async function writeColumn(){
  if(busy||writingColumn)return
  const id=++serial.current
  setWritingColumn(true);setBusy(true);tell('');choose(null)
  try{
   const v=await request('reading',{op:'column'})
   if(id!==serial.current)return
   if(v?.items){
    setShelf(v);setDoc(null);docSigRef.current='';tell(v.note||'已更新专栏目录')
   }else if(v?.id){
    needRefresh.current=true
    openDocPayload(v,null,id)
   }else{
    tell('未返回新专栏内容，请稍后再试。',true)
   }
  }catch(e){
   if(id===serial.current)tell(e?.message||'生成专栏失败，请稍后重试。',true)
  }finally{
   if(id===serial.current){setWritingColumn(false);setBusy(false)}
  }
 }

 async function toggleSource(s){
  if(toggling)return
  setToggling(s.name);tell('')
  try{
   const v=await request('reading',{op:'toggle',archive,name:s.name,enabled:!s.enabled})
   if(v?.items){
    setShelf(v)
    tell(v._cached?'离线目录':v.note||'')
   }
  }catch(e){
   tell(e?.message||'修改订阅失败，请稍后重试。',true)
  }finally{
   setToggling('')
  }
 }

 async function translateChoice(){
  if(!choice||!doc||translating)return
  const {part,start,end}=choice.at
  const docSig=doc.id+':'+(doc.version||'')
  const ps=rows[part]||[]
  const anchor=ps.find(p=>p.start<=start&&p.end>=end)||ps.filter(p=>p.start<end&&p.end>start).slice(-1)[0]
  const anchorKey=part+':'+(anchor?anchor.start:start)
  const partial=Boolean(anchor&&(start>anchor.start||end<anchor.end))
  setTranslating(true);tell('')
  try{
   const res=await request('reading',{op:'translate',id:doc.id,version:doc.version,part,start,end})
   if(docSigRef.current!==docSig)return
   const text=(res?.translation||'').trim()
   if(!text){tell('未返回译文，请稍后再试。',true);return}
   setTranslations(prev=>({...prev,[anchorKey]:{text,partial,hidden:false}}))
  }catch(e){
   if(docSigRef.current===docSig)tell(e?.message||'翻译失败，请稍后重试。',true)
  }finally{
   if(docSigRef.current===docSig)setTranslating(false)
  }
 }

 function locate(r){if(innerWidth<=760)close();choose(null);setFocus(r.k);find(r.node);if(wide)toggle(false);tell('')}

 function pin(r,link=false){
  if(!r)return
  getSelection()?.removeAllRanges();choose(null)
  if(r.text.length>6000){tell('这段超过 6000 字，请分开摘取。');return}
  const old=marks.find(m=>m.k===r.k)
  if(old&&!link){locate(old);return}
  if(wide)toggle(false)
  setFocus(r.k);place(r,link?owner?.id:null);tell('')
 }

 const last=stored('rdLast',null)
 const here=marks.find(m=>m.k===focus)
 const current=choice&&marks.find(m=>m.k===choice.k)
 const more=doc?.id?.startsWith('w')&&/摘要|标题|简介/.test(doc.kind||'')
 const canRefresh=!doc&&(group==='world'||group==='authors')
 const englishDoc=useMemo(()=>isEnglishDoc(doc),[doc])
 const canTranslate=false&&Boolean(doc&&/^[wd]/.test(doc.id)&&choice&&(englishDoc||hasEnglishText(choice.text)))

 const maxTopicCount=useMemo(()=>activeTopics.reduce((m,t)=>Math.max(m,t.count||0),0)||1,[activeTopics])
 const visibleTopics=showAllTopics?activeTopics:activeTopics.slice(0,5)
 const visibleChips=showAllChips?groupAuthors:groupAuthors.slice(0,6)

 const showContinue=Boolean(
  !doc&&last&&group!=='recent'&&group!=='sources'&&!search&&!topic&&
  (!last.group||last.group===group)&&
  (group==='needs'?(activeNeedsAuthor==='__all__'||last.author===activeNeedsAuthor):(!author||last.author===author))
 )

 const docTitle=cleanTitle(doc?.title||doc?.original||'')
 const docOriginal=(doc?.original||'').trim()
 const hideDocHead=Boolean(doc&&(doc.id?.startsWith('z')||(doc.group==='needs'&&doc.blocks?.[0]?.text&&docTitle&&doc.blocks[0].text.trim().startsWith(docTitle.slice(0,18)))))
 const showBlockBy=Boolean(doc&&(doc.id?.startsWith('z')||doc.group==='needs'))
 const remaining=shown.length-count

 return <aside className={'rightPanel readingPane'+(wide?' expanded':'')} onPointerDown={e=>e.stopPropagation()}>
  <div className="rdTop">
   {doc
    ?<button type="button" className="rdTopBtn" onClick={back}><ChevronLeft size={18}/>目录</button>
    :<b><BookOpen size={18}/>阅读</b>}
   <div className="fill"/>
   {canRefresh&&<button type="button" className="rdTopBtn" disabled={busy} onClick={()=>go({op:'refresh',group})} title="手动刷新公开订阅"><RefreshCw size={15}/>刷新</button>}
   <button type="button" className="rdIconBtn" title={wide?'并排看画板':'全屏阅读'} onClick={()=>toggle(!wide)}>{wide?<Shrink size={17}/>:<Expand size={17}/>}</button>
   <button type="button" className="rdIconBtn" aria-label="收起阅读" onClick={close}><X size={18}/></button>
  </div>

  {!doc&&<div className="rdHead">
   <nav className="rdTabs" aria-label="阅读分区">
    {MAIN_GROUPS.map(([g,name])=><button type="button" className={group===g?'cur':''} key={g} onClick={()=>reset(g)}>{name}</button>)}
   </nav>
   <div className="rdSubBar">
    <button type="button" className={'rdSubBtn'+(group==='recent'?' cur':'')} onClick={()=>reset('recent')}>最近打开</button>
    <button type="button" className={'rdSubBtn'+(group==='sources'?' cur':'')} onClick={()=>reset('sources')}>订阅设置</button>
    <div className="fill"/>
    {shelf?.updated&&<span className="rdUpdated">更新 {fmtUpdated(shelf.updated)}</span>}
   </div>
   {group!=='sources'&&<div className="rdFilters">
    <label>
     <Search size={15}/>
     <input value={search} placeholder="搜中文译名、原题、作者或别名" onChange={e=>{query(e.target.value);limit(PAGE_INIT);scrollTopNow()}}/>
     {search&&<button type="button" className="rdClearInput" aria-label="清空搜索" onClick={()=>{query('');limit(PAGE_INIT);scrollTopNow()}}><X size={14}/></button>}
    </label>
   </div>}
  </div>}

  {(busy||hint.text)&&<div role="status" className={'rdMsg'+(hint.err?' err':'')}>
   {writingColumn?'正在撰写本期专栏…':busy?'载入中…':hint.text}
  </div>}

  <div className="rdScroll" ref={scroll} onScroll={e=>{
   if(!doc||busy)return
   const top=e.currentTarget.scrollTop,k='rdpos:'+doc.id+(doc.version||'')
   clearTimeout(scrollTimer.current)
   scrollTimer.current=setTimeout(()=>save(k,top),250)
  }}>
   {!doc&&group==='sources'&&<div className="rdSources">
    <div className="rdSrcIntro">手动刷新 {shelf?.sources?.filter(s=>s.enabled&&s.section!=='本地').length||0} 个公开来源。停用后保留读过的文章和画板摘录。</div>
    {sourceSections.map(sec=><div className="rdSrcGroup" key={sec.key}>
     <div className="rdSrcTitle">{sec.label}</div>
     {sec.items.map(s=>{
      const pending=toggling===s.name
      return <button type="button" key={s.section+':'+s.name} disabled={Boolean(toggling)} className={'rdSrcRow'+(s.enabled?' on':'')} onClick={()=>toggleSource(s)}>
       <span className={'rdCheck'+(s.enabled?' on':'')}>{s.enabled&&<Check size={13}/>}</span>
       <span className="rdSrcName">{s.name}</span>
       <span className="rdSrcState">{pending?'保存中…':s.enabled?'已开启':'已停用'}</span>
      </button>
     })}
    </div>)}
    {!busy&&sourceSections.length===0&&<div className="rdEmpty">暂无可配置的订阅来源。</div>}
   </div>}

   {!doc&&group!=='sources'&&<div className="rdListBody">
    {(group==='needs'||(group==='authors'&&(author==='Dan Koe'||search)))&&<button className="rdTextBtn" disabled={busy} onClick={()=>{setNeedsMode('all');setTopic(null);limit(PAGE_INIT);go({archive:!archive})}}>{archive?'收起历史':group==='needs'?'查看更早提问':'查看往期存档'}</button>}
    {group==='column'&&<div className="rdActionBar">
     <span>选一篇关注的长文，写成中文故事</span>
     <button type="button" className="rdAiBtn" disabled={busy||writingColumn} onClick={writeColumn}>{writingColumn?'正在写作…':'写一期 · 使用 AI'}</button>
    </div>}

    {group!=='recent'&&groupAuthors.length>0&&<div className="rdChips">
     {group!=='needs'&&<button type="button" className={'rdChip'+(!author?' cur':'')} onClick={()=>{filter('');limit(PAGE_INIT);scrollTopNow()}}>全部</button>}
     {visibleChips.map(a=>{
      const active=group==='needs'?activeNeedsAuthor===a:author===a
      return <button type="button" key={a} className={'rdChip'+(active?' cur':'')} onClick={()=>jumpAuthor(a,group,true)}>{a}</button>
     })}
     {group==='needs'&&needsAuthors.length>1&&<button type="button" className={'rdChip'+(activeNeedsAuthor==='__all__'?' cur':'')} onClick={()=>{filter('__all__');setTopic(null);setShowAllTopics(false);limit(PAGE_INIT);scrollTopNow()}}>全部</button>}
     {groupAuthors.length>6&&<button type="button" className="rdChipMore" onClick={()=>setShowAllChips(!showAllChips)}>{showAllChips?'收起':'更多 ('+(groupAuthors.length-6)+')'}</button>}
    </div>}

    {group==='needs'&&activeTopics.length>0&&<div className="rdTopics">
     <div className="rdTopicHead">
      <b>提问方向</b>
      <span>近 7 日收录提问 · 可重叠</span>
     </div>
     <div className="rdTopicList">
      {visibleTopics.map(tp=>{
       const active=topic&&topic.label===tp.label
       const pct=Math.max(8,Math.round(((tp.count||0)/maxTopicCount)*100))
       return <button type="button" key={tp.label} className={'rdTopicRow'+(active?' cur':'')} onClick={()=>{
        setTopic(active?null:tp)
        if(!active)setNeedsMode('all')
        limit(PAGE_INIT)
        scrollTopNow()
       }}>
        <div className="rdTopicLine">
         <span className="rdTopicLabel">{tp.label}</span>
         <span className="rdTopicCount">{tp.count}</span>
        </div>
        <div className="rdTopicTrack"><span style={{width:pct+'%'}}/></div>
       </button>
      })}
     </div>
     {activeTopics.length>5&&<button type="button" className="rdTextBtn" onClick={()=>setShowAllTopics(!showAllTopics)}>{showAllTopics?'收起方向':'展开全部 '+activeTopics.length+' 项'}</button>}
    </div>}

    {group==='needs'&&<div className="rdModeBar">
     {topic
      ?<>
        <span className="rdFilterTag">话题：{topic.label}（{shown.length} 条）</span>
        <button type="button" className="rdTextBtn" onClick={()=>{setTopic(null);limit(PAGE_INIT)}}>看全部</button>
       </>
      :search.trim()
       ?<span className="rdFilterTag">在全部提问中匹配到 {shown.length} 条</span>
       :needsPickCount>0
        ?<>
          <div className="rdSeg">
           <button type="button" className={needsMode==='pick'?'cur':''} onClick={()=>{setNeedsMode('pick');limit(PAGE_INIT)}}>精选 ({needsPickCount})</button>
           <button type="button" className={needsMode==='all'?'cur':''} onClick={()=>{setNeedsMode('all');limit(PAGE_INIT)}}>全部 ({needsPool.length})</button>
          </div>
         </>
        :<span className="rdFilterTag">全部提问 ({needsPool.length})</span>}
    </div>}

    {showContinue&&<button type="button" className="rdContinue" onClick={()=>open(last)}>
     <BookOpen size={17}/>
     <span>接着读 · {last.author}<b>{cleanTitle(last.title||last.original)}</b></span>
     <ChevronRight size={16}/>
    </button>}

    {shown.slice(0,count).map(t=>{
     const n=matches.filter(m=>m.at.id===t.id&&(!t.version||t.version===m.at.version)).length
     const auth=itemAuthor(t)
     const title=cleanTitle(t.title||t.original)
     return <article key={t.id+(t.version||'')} className="rdRow">
      <div className="rdRowMeta">
       {auth&&<button type="button" className="rdAuthorLink" onClick={()=>jumpAuthor(auth,t.group||group)}>{auth}</button>}
       <span className="rdRowDate">{group==='recent'&&t.opened?'打开于 '+t.opened.slice(0,10):t.day}</span>
       {t.pick&&group==='needs'&&needsMode==='all'&&<span className="rdPickBadge">精选</span>}
       {n>0&&<em className="rdPinCount">贴了 {n} 处</em>}
      </div>
      <button type="button" disabled={busy} className="rdTitleBtn" onClick={()=>open(t)}>
       <b>{title}</b>
      </button>
     </article>
    })}

    {!busy&&shown.length===0&&<div className="rdEmpty">
     {!shelf
      ?<button type="button" className="rdNext" onClick={()=>go()}>重新载入目录</button>
      :topic
       ?<>该话题下暂无收录原问题。<button type="button" className="rdTextBtn" onClick={()=>setTopic(null)}>返回全部</button></>
       :search.trim()
        ?'没找到匹配的内容，换个词试试。'
        :group==='recent'
         ?'打开过的文章会留在这里。'
         :group==='column'
          ?'还没有专栏文章，可以点上方按钮写一期。'
          :'这里暂时还没有内容。'}
    </div>}

    {remaining>0&&<button type="button" className="rdNext" onClick={()=>limit(count+PAGE_STEP)}>展开更多（余 {remaining} 条）</button>}
   </div>}

   {doc&&<div className="rdSheet">
    <div className="rdMeta">{[doc.kind,doc.day].filter(Boolean).join(' · ')}</div>
    {!hideDocHead&&<>
     <h2>{docTitle}</h2>
     {docOriginal&&docOriginal!==docTitle&&<div className="rdOriginal">{docOriginal}</div>}
     {doc.author&&<button type="button" className="rdByLink" onClick={()=>jumpAuthor(doc.author,doc.group)}>{doc.author}</button>}
    </>}
    {hideDocHead&&docOriginal&&<div className="rdOriginal">{docOriginal}</div>}

    {rows.map((ps,i)=>{
     const block=doc.blocks[i]
     const collapsible=isCollapsibleAnswer(doc,block,i)
     const isOpen=!collapsible||Boolean(expandedAnswers[i])
     const blockMarksCount=marks.filter(m=>m.at.part===i).length
     const charCount=(block?.text||'').replace(/\s+/g,'').length

     if(!isOpen){
      return <div key={i} className="rdBlock rdBlockFolded">
       <button type="button" className="rdAnswerFold" onClick={()=>setExpandedAnswers(prev=>({...prev,[i]:true}))}>
        <span>
         <b>{block.by||'回答'}</b>
         <small>约 {charCount} 字{blockMarksCount>0?' · 已贴 '+blockMarksCount+' 处':''}</small>
        </span>
        <span className="rdFoldAct">展开回答 <ChevronRight size={15}/></span>
       </button>
      </div>
     }

     return <div key={i} className="rdBlock">
      {(showBlockBy||collapsible)&&<div className="rdBlockHead">
       <div className="rdBy">{block?.by||''}</div>
       {collapsible&&<button type="button" className="rdTextBtn" onClick={()=>setExpandedAnswers(prev=>{const next={...prev};delete next[i];return next})}>收起回答</button>}
      </div>}
      {ps.map(p=>{
       const lit=marks.filter(m=>m.at.part===i&&m.at.start<p.end&&m.at.end>p.start)
       const selected=choice&&choice.at.part===i&&choice.at.start<p.end&&choice.at.end>p.start
       const ref=extract(doc,i,p.start,p.end)
       const exists=lit.find(m=>m.k===ref?.k)
       const tKey=i+':'+p.start
       const trans=translations[tKey]
       return <div key={p.start} className="rdLineWrap">
        <div className={'rdLine'+(selected?' choosing':'')}>
         <div className="readText" data-part={i} data-start={p.start} onClick={()=>{if(getSelection()?.isCollapsed){choose(ref);tell('')}}}>{paint(p.value,p.start,lit,focus,locate)}</div>
         <button type="button" className="rdPinBtn" title={exists?'定位摘句':'整段贴上画板'} onClick={()=>pin(ref)}>{exists?<Check size={15}/>:<Plus size={16}/>}</button>
        </div>
        {trans&&!trans.hidden&&<div className="rdTrans">
         <div className="rdTransHead">
          <span>{trans.partial?'选段 · AI 译文':'AI 译文'}</span>
          <button type="button" className="rdTextBtn" onClick={()=>setTranslations(prev=>({...prev,[tKey]:{...prev[tKey],hidden:true}}))}>收起</button>
         </div>
         <div className="rdTransBody">{trans.text}</div>
        </div>}
        {trans&&trans.hidden&&<button type="button" className="rdTransShow" onClick={()=>setTranslations(prev=>({...prev,[tKey]:{...prev[tKey],hidden:false}}))}>显示 AI 译文</button>}
       </div>
      })}
     </div>
    })}

    {more&&<button type="button" className="rdNext" disabled={busy} onClick={()=>go({id:doc.id,op:'more'})}>载入正文</button>}
    {/^https?:\/\//.test(doc.url||'')&&(!window.DeskLink
     ?<a className="rdOrigin" target="_blank" rel="noopener noreferrer" href={doc.url}>前往原站 <ArrowUpRight size={15}/></a>
     :<div className="rdOrigin">{doc.url}</div>)}
   </div>}
  </div>

  {doc&&<div className="rdFoot">
   {choice
    ?<>
      <small>{choice.text.length} 字</small>
      <div className="fill"/>
      {canTranslate&&<button type="button" className="rdFootBtn" disabled={translating} onClick={translateChoice}>{translating?'翻译中…':'翻译本段 · 使用 AI'}</button>}
      {owner&&owner.id!==current?.node&&<button type="button" className="rdFootBtn" title={'连到 '+owner.data.title} onClick={()=>pin(choice,true)}><Link2 size={15}/>连到选中卡</button>}
      <button type="button" className="rdFootBtn rdPrimary" onClick={()=>pin(choice)}>{current?'看摘句':'贴上画板'}</button>
     </>
    :here
     ?<>
       <Check size={16}/><span>已贴上画板</span>
       <div className="fill"/>
       <button type="button" className="rdFootBtn" onClick={()=>locate(here)}>定位卡片</button>
       <button type="button" className="rdFootBtn rdPrimary" onClick={()=>{find(here.node);close()}}>看画板</button>
      </>
     :<span className="rdFootHint"><Highlighter size={16}/>{englishDoc?'点一段可翻译，划一句或点 ＋ 贴整段':'划一句，或点段旁的 ＋ 贴整段'}</span>}
  </div>}
 </aside>
}
