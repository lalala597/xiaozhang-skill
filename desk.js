'use strict'
;(()=>{
const isTabletDesk=!!(window.DeskLink&&window.PaperDevice)
const $=s=>s==='#notice'?notice:document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s))
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const names=['留想法','拍视频','想明白','用 AI'], tones=['#dc8259','#3a9e8f','#d6a239','#8c82c3']
let overview=true,showLines=false,showSuggestions=false,returnDraft='',returnToBoardFlag=false
const subjects={}
const notice=document.getElementById('notice')
const paths={talk:'M4 4h16v12H9l-5 4V4Z M8 9h8 M8 12h5',
 left:'M15 5l-7 7 7 7',right:'M9 5l7 7-7 7',down:'M6 9l6 6 6-6',up:'M6 15l6-6 6 6',search:'M17 10a7 7 0 1 0-14 0a7 7 0 1 0 14 0m-2 5 6 6',refresh:'M20 10a8 8 0 1 0-1 7m1-13v6h-6',folder:'M3 6q0-2 2-2h5l3 3h6q2 0 2 2v9q0 2-2 2H5q-2 0-2-2ZM3 10h18',x:'M6 6l12 12M6 18 18 6',plus:'M12 5v14M5 12h14',check:'M4 12l5 5L20 6',paper:'M5 3h10l4 4v14H5ZM9 11h6M9 15h4M14 3v5h5',movie:'M3 6h12v12H3ZM15 10l6-3v10l-6-3Z',voice:'M3 10v4h4l5 5V5L7 10ZM16 9q3 3 0 6m3-9q6 6 0 12',pause:'M8 5v14m8-14v14',arrow:'M3 12h18m-7-7 7 7-7 7',history:'M3 10A9 9 0 1 1 5 18M3 4v6h6M12 7v6l4 2',copy:'M9 9h11v12H9ZM15 5V3H4v12h2',save:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',edit:'M3 21l5-1L21 7l-4-4L4 16ZM14 6l4 4',play:'M6 4l13 8-13 8Z',more:'M4 11h1v1H4Zm7 0h1v1h-1Zm7 0h1v1h-1Z',locate:'M3 12h5m8 0h5m-9-9v5m0 8v5m8-9a8 8 0 1 0-16 0a8 8 0 1 0 16 0',star:'M10 3q0 9-8 10 8 1 8 9 1-8 8-9-7-1-8-10Zm8-2v7m-3-3h6'
}
const ico=i=>'<svg class="ic" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+(paths[i]||paths.paper)+'"/></svg>'
const btn=(a,t,i='',cl='',val='',title='')=>'<button type="button" data-a="'+a+'" class="'+cl+(t?' labeled':'')+'" data-v="'+esc(val)+'" '+(title?'title="'+esc(title)+'" aria-label="'+esc(title)+'"':'')+'>'+(i?ico(i):'')+esc(t)+'</button>'
$$('[data-i]').forEach(b=>b.insertAdjacentHTML('afterbegin',ico(b.dataset.i)))

let seed,grid,today,start,rev,data,all={},fresh=[],threadMeta={},missCount=0,missingThreads=[],mainGrid
let focused='corn',dayFilter='',drawerTab='topics',query='',searchScope='window',searchIncludeAi=false
let lastSearchAll=[],searchTruncated=false,searchMiss=0,searchShown=60,searchTimer=null,searchSeq=0
let modalView=null,deskReturn=null
let multiMode=false,targetBoardId=null,pasting=false,lastPasted=null,threadIncludeAiForPaste=false
let draft,mode='article',activeKey,held='',laneFocus=-1,dragIndex,loading=0,dirty=false,saving=false,blocked=false,task=null,voice=null,showTimer,writeTimer
const boardSel=new Map()
const draftListeners=new Set()
const modal=$('#modal'),detail=$('#detail'),edit=$('#edit'),aux=$('#aux')
const selBar=document.createElement('div');selBar.id='selBar';selBar.setAttribute('role','region');selBar.setAttribute('aria-label','已选画板材料')
const mapBar=document.createElement('div');mapBar.id='mapBar'
$('#map')?.parentElement?.insertBefore(mapBar,$('#map'))

const id=()=>crypto.randomUUID()
const show=t=>{if(!t.open)t.showModal();const b=t.querySelector('.inside');if(b)b.scrollTop=0;else t.scrollTop=0;renderSelBar()}
const top=(label,more='')=>'<div class="top"><h2>'+esc(label)+'</h2><div class="tools">'+more+btn('close','','x','','','关闭')+'</div></div>'
const shift=(day,n)=>{let d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)}
const shortDate=d=>d&&d.length>=10?+d.slice(5,7)+'月'+(+d.slice(8,10))+'日':String(d||'')
const clipt=(s,n)=>s&&s.length>n?s.slice(0,n-1)+'…':String(s||'')

function topDialog(){return aux.open?aux:detail.open?detail:edit.open?edit:modal.open?modal:null}
function notify(t,err=false,action=null){
 clearTimeout(showTimer)
 const el=$('#notice'),host=topDialog()||document.body
 host.append(el)
 el.innerHTML='<span>'+esc(t)+'</span>'+(action?'<button type="button" class="noticeAct" data-a="'+esc(action.a)+'" data-v="'+esc(action.v||'')+'">'+esc(action.label)+'</button>':'')
 el.className=err?'show err':'show'
 showTimer=setTimeout(()=>el.className='',err?6800:action?6000:2400)
}

function sourceKey(c){
 if(c&&c.tid&&c.line!=null){
  const role=c.role||(c.by&&c.by!=='我'&&c.by!=='AI'?'assistant':c.by==='AI'||c.by==='AI 原答'?'assistant':'user')
  const fullLen=(c.full||'').length
  const sl=Array.isArray(c.slice)&&c.slice.length===2&&(c.slice[0]!==0||c.slice[1]!==fullLen)?'slice:'+c.slice[0]+':'+c.slice[1]:'full'
  return 'chat:'+c.tid+':'+c.line+':'+role+':'+sl
 }
 return 'k:'+(c?.k||c?.id||'')
}
function unique(list){
 const s=new Set()
 return list.filter(c=>{const k=sourceKey(c);if(!k||s.has(k))return false;s.add(k);return true})
}
function toSelItem(c){
 const full=String(c.full??c.q??'')
 const role=c.role||(c.by==='我'?'user':c.by==='AI 原答'||c.by==='AI'?'assistant':'user')
 const sl=Array.isArray(c.slice)&&c.slice.length===2?c.slice:null
 const q=sl?full.slice(sl[0],sl[1]):String(c.q||full)
 const item={
  id:c.id||c.k||id(),k:c.k||c.id,tid:c.tid||undefined,line:c.line??undefined,
  role,by:c.by||(role==='assistant'?'AI 原答':'我'),time:c.time||'',
  src:c.src||(role==='assistant'?'Codex 原答':'Codex 对话'),
  q,full,slice:sl,seq:c.seq??null,totalUser:c.totalUser??null,
  art:c.art||'talk',lane:c.lane??0,label:c.label||clipt(q,14),
  threadTitle:c.threadTitle||''
 }
 item._selKey=sourceKey(item)
 return item
}
function loadBoardSel(){
 try{
  const arr=JSON.parse(localStorage.getItem('boardSel')||'[]')
  if(Array.isArray(arr))for(const x of arr){if(x&&x._selKey)boardSel.set(x._selKey,x)}
 }catch{}
}
function persistBoardSel(){
 try{localStorage.setItem('boardSel',JSON.stringify([...boardSel.values()]))}catch{}
}
loadBoardSel()

function getTargetInfo(){
 const b=window.canvasBridge
 const list=b?.listBoards?.()||[]
 const active=b?.getActiveBoard?.()||{id:'main',title:'默认画板'}
 if(targetBoardId){
  const found=list.find(x=>x.id===targetBoardId)
  if(found)return {id:found.id,title:found.title}
  targetBoardId=null
 }
 return {id:active.id||'main',title:active.title||'默认画板'}
}
function toggleBoardSel(c){
 const item=toSelItem(c)
 if(boardSel.has(item._selKey))boardSel.delete(item._selKey)
 else boardSel.set(item._selKey,item)
 persistBoardSel()
 renderSelBar()
 refreshSelMarks()
}
function refreshSelMarks(){
 $$('[data-selk]').forEach(el=>{
  const on=boardSel.has(el.dataset.selk)
  el.classList.toggle('selOn',on)
  el.setAttribute('aria-pressed',on?'true':'false')
  if(el.classList.contains('take')){
   el.innerHTML=multiMode?(on?ico('check'):''):ico('plus')
   el.title=multiMode?(on?'取消选中':'加入多选'):'贴到画板'
   el.setAttribute('aria-label',el.title)
  }
 })
 $$('.threadCard,.msgItem').forEach(el=>{
  const on=!!el.dataset.selk&&boardSel.has(el.dataset.selk)
  el.classList.toggle('multiPicked',on)
 })
}
function renderSelBar(){
 const dlg=topDialog()
 const showBar=(multiMode||boardSel.size>0)&&(!dlg||dlg!==edit)
 if(!showBar){
  selBar.classList.remove('show')
  selBar.innerHTML=''
  if(selBar.parentElement)selBar.remove()
  return
 }
 const t=getTargetInfo(),n=boardSel.size
 selBar.className='show'+(dlg?' inDialog':' inPage')
 selBar.innerHTML=
  '<span class="selCount">已选 <b>'+n+'</b> 段</span>'+
  (n?btn('manageSel','管理','','selLink'):'')+
  (n?btn('clearSel','清空','','selLink'):'')+
  btn('toggleMulti',multiMode?'退出多选':'多选','','selLink')+
  '<span class="spacer"></span>'+
  '<div class="selPasteGrp">'+
   '<button type="button" class="strong selGo" data-a="pasteSel"'+(n?'':' disabled')+'>贴到</button>'+
   '<button type="button" class="selTarget" data-a="pickBoard" title="切换或新建目标画板">'+esc(clipt(t.title,14))+' '+ico('down')+'</button>'+
  '</div>'
 if(dlg)dlg.append(selBar)
 else $('#tray')?.after(selBar)
}

async function api(route,obj={},signal){
 if(isTabletDesk)return window.fromDesk(route,obj,signal)
 let r
 try{r=await fetch('/'+route,{method:'POST',headers:{'X-Studio':'1','Content-Type':'application/json'},body:JSON.stringify(obj),signal})}
 catch(e){if(e.name==='AbortError')throw e;throw Error('本机创作台未连接，请从应用重新打开。')}
 const d=await r.json();if(!r.ok)throw Error(d.error||'请重试');return d
}
const exitBtn=document.getElementById('deskExit')
if(exitBtn)exitBtn.onclick=()=>{if(dirty||saving){flush();notify('请等待同步完成');return}window.PaperDevice.desk(false)}

function notifyDrafts(){draftListeners.forEach(fn=>{try{fn(draftStatus())}catch{}})}
function draftStatus(){return {dirty,saving,blocked,rev,offline:!!window.deskOffline}}
function stamp(){const e=$('#saveState');if(e)e.textContent=blocked?'未同步':dirty||saving?'保存中':'已存到本机';notifyDrafts()}
function save(){
 dirty=true;stamp();clearTimeout(writeTimer)
 try{localStorage.setItem('pending',JSON.stringify({rev,data}))}catch{}
 writeTimer=setTimeout(flush,300)
}
let flushWaiters=[]
async function flush(){
 if(saving){
  return new Promise(res=>flushWaiters.push(res))
 }
 if(!dirty||blocked){
  return {ok:!blocked,rev,conflict:blocked}
 }
 clearTimeout(writeTimer)
 saving=true;dirty=false;stamp()
 let out={ok:true,rev}
 try{
  const r=await api('save',{rev,data})
  if(r.conflict){blocked=true;out={ok:false,conflict:true,error:'另一页更新了稿子。此页未覆盖它，先下载当前稿件再刷新。'};throw Error(out.error)}
  rev=r.rev;out={ok:true,rev}
  try{if(!dirty)localStorage.removeItem('pending');else localStorage.setItem('pending',JSON.stringify({rev,data}))}catch{}
 }catch(e){
  dirty=true;out={ok:false,conflict:blocked,error:e.message}
  notify(e.message,true)
  if(!blocked)setTimeout(flush,3500)
 }finally{
  saving=false;stamp()
  const ws=flushWaiters;flushWaiters=[];ws.forEach(fn=>fn(out))
 }
 if(dirty&&!blocked)return flush()
 return out
}
window.addEventListener('beforeunload',e=>{if(saving||dirty){e.preventDefault();e.returnValue=true}})
document.addEventListener('visibilitychange',()=>{if(document.hidden)flush()})

const rules=[['读书|阅读|书上|读不','book',2],['开头|录制|重拍','stop',1],['剪辑|旁白|做视频|短剧','clap',1],['口播|对着|拍摄|镜头|视频','camera',1],['文章|写作|公众号|文案|表达','pen',0],['知识库|检索|复利|知识|回忆|记住|整理','box',0],['信息流|推送|输入','filter',0],['造物|组装|画布|建一个','blocks',0],['人生|幸福|虚无|未来','planet',2],['模型|gpt|GPT|验证|测评','scale',3],['设置|软件|本地|账号|系统|电脑|登录|部署|手机','computer',3],['思考|理论|意识|理解','bulb',2],['对话|解释|人话|聊','talk',2],['AI|智能|工具','computer',3]]
function previewOf(t){
 const s=String(t||'').trim()
 const parts=s.split(/(?<=[。？！!?])|\n/).map(v=>v.trim()).filter(v=>v.length>1)
 if(!parts.length)return s.slice(0,140)
 let out=parts[0]
 if(out.length<28&&parts[1])out=out+(out.endsWith('。')||out.endsWith('？')||out.endsWith('！')||out.endsWith('!')||out.endsWith('?')?'':' ')+parts[1]
 return out.length>140?out.slice(0,139)+'…':out
}
function auto(c){
 const t=String(c.full??c.q??'')
 const phrase=previewOf(t)
 const role=c.role||(c.by==='AI 原答'||c.by==='AI'?'assistant':'user')
 const pair=role==='assistant'?['','talk',3]:(rules.find(a=>new RegExp(a[0]).test(t))||['','note',0])
 const label=clipt(phrase.replace(/^(好|其实|就是|我觉得|是这样子的|然后|那个)[，, ]?/g,''),14)
 return {...c,role,by:c.by||(role==='assistant'?'AI 原答':'我'),q:phrase,lane:pair[2],art:c.art||pair[1],label}
}
function dayInfo(c){return threadMeta[c?.tid]?.days?.[c?.time?.slice(0,10)]}
function theme(c){
 const d=dayInfo(c)
 const code=(c?.tid||'').slice(0,8)
 if(subjects[code]&&!d?.draft)return subjects[code]
 if(d?.title)return [d.title,c?.art||'talk',c?.lane??0]
 const mt=threadMeta[c?.tid]?.title||c?.threadTitle
 if(mt)return [clipt(mt,18),c?.art||'talk',c?.lane??0]
 return [c?.label||'对话',c?.art||'note',c?.lane??0]
}
function memo(k){if(!seed[k]&&all[k])data.extra[k]=all[k]}
function icon(k){const c=all[k];return ink(c?.art||'note',c?.lane??0)}
function pinIndex(k){return data.picks.indexOf(k)}

async function fetchRecent(move=false){
 let seq=++loading
 try{
  const r=await api('recent',{start})
  if(seq!==loading)return
  threadMeta=r.threads||{}
  missCount=Number(r.miss||0)
  missingThreads=Array.isArray(r.missingThreads)?r.missingThreads:[]
  fresh=(r.utterances||[]).map(auto).sort((a,b)=>b.time.localeCompare(a.time)||(b.turnSeq||b.line||0)-(a.turnSeq||a.line||0))
  for(const c of fresh)all[c.id]=c
  if(r.miss)notify(r.miss+' 个历史文件暂时无法读取',true)
 }catch(e){fresh=[];notify(e.message,true)}
 if(seq===loading)draw(move)
}
function days(){return Array.from({length:5},(_,j)=>shift(start,j))}
function inputs(day){return fresh.filter(x=>x.time.startsWith(day))}
function grouped(date){
 const g=new Map()
 for(const c of inputs(date)){
  if(!g.has(c.tid))g.set(c.tid,[])
  g.get(c.tid).push(c)
 }
 return [...g.values()].map(rows=>{
  const ordered=[...rows].sort((a,b)=>a.time.localeCompare(b.time)||(a.turnSeq||a.line||0)-(b.turnSeq||b.line||0))
  const first=ordered[0],last=ordered.at(-1)
  const day=dayInfo(first)
  const pick=ordered.find(v=>v.line===day?.line)||ordered.find(v=>v.q.includes('？')||v.q.includes('?'))||ordered.find(v=>v.full.length>=10)||first
  const [label,art,lane]=theme(day?.title?pick:first)
  const meta=threadMeta[first.tid]||{}
  const k='grp'+pick.id
  all[k]={...pick,id:k,label,art,lane,dayQuote:day?.quote||'',process:day?.process===true,hasDraft:day?.draft,dayCount:rows.length,outsideWindow:!!meta.outsideWindow,firstHm:(first.time||'').slice(11),lastHm:(last.time||'').slice(11),totalUser:meta.totalUser||rows.length,totalAi:meta.totalAi||0}
  return k
 })
}
function renderMapBar(){
 let h=''
 if(missCount>0)h+='<div class="missBanner">有 '+missCount+' 个历史文件缺失或无法读取 '+btn('showMiss','查看缺失','','selLink')+'</div>'
 if(!overview)h+='<div class="mapToggles"><span class="quiet">分类视图 · 已有关系已保留</span><label><input type="checkbox" id="togLines" '+(showLines?'checked':'')+'>推测连线</label><label><input type="checkbox" id="togSug" '+(showSuggestions?'checked':'')+'>写作建议</label></div>'
 mapBar.innerHTML=h
 mapBar.className=h?'show':''
}
function mosaic(){
 const dates=days(),col=dates.map(grouped)
 const expanded=new Set($$('.processList[open]').map(e=>e.dataset.day))
 const ht=dates.map((d,j)=>'<button type="button" class="colHead" data-a="day" data-v="'+d+'">'+(d===today?'今天':shortDate(d))+'<small>'+col[j].length+' 场</small>'+ico('down')+'</button>').join('')
 const card=k=>{
  const c=all[k]
  const timeRange=c.firstHm&&c.lastHm&&c.firstHm!==c.lastHm?c.firstHm+'–'+c.lastHm:(c.firstHm||'')
  const sub=c.dayCount+' 段'+(c.outsideWindow?' · 跨天':'')+(timeRange?' · '+timeRange:'')
  const quote=c.dayQuote&&c.dayQuote!==c.label?'<small class="dayQuote">'+esc(c.dayQuote)+'</small>':''
  return '<button type="button" class="mini threadCard" data-key="'+k+'" data-tid="'+esc(c.tid)+'" data-a="openThreadCard" data-v="'+k+'">'+icon(k)+'<div class="miniText"><span>'+esc(c.label)+'</span>'+quote+'<em>'+esc(sub)+'</em></div><b></b></button>'
 }
 $('#plane').innerHTML=ht+col.map((ks,j)=>{
  const d=dates[j],main=ks.filter(k=>!all[k].process).sort((a,b)=>Number(!!all[b].hasDraft)-Number(!!all[a].hasDraft)),steps=ks.filter(k=>all[k].process)
  const fold=steps.length?'<details class="processList" data-day="'+d+'"'+(expanded.has(d)?' open':'')+'><summary>操作过程 · '+steps.length+' 场</summary>'+steps.map(card).join('')+'</details>':''
  return '<div class="fullcol '+(d===today?'now':'')+'">'+main.map(card).join('')+fold+'</div>'
 }).join('')
 const visible=col.slice().reverse().flat().filter(k=>!all[k].process||expanded.has(all[k].time.slice(0,10)))
 selectNode(visible.includes(focused)?focused:visible.find(k=>!all[k].process)||visible[0])
 tray()
}
function defaultGrid(){
 const result=names.map(()=>Array(5).fill(null)),ds=days()
 for(let j=0;j<5;j++){
  const date=ds[j],input=inputs(date),used=new Set()
  names.forEach((_,i)=>{
   const assigned=data.links[date+'_'+i]
   const original=grid[i].find(k=>seed[k].time.startsWith(date))
   const c=input.filter(x=>x.lane===i&&!used.has(x.tid)).sort((a,b)=>Number(b.q.includes('？'))-Number(a.q.includes('？'))||b.full.length-a.full.length)[0]
   const k=assigned||original||c?.id
   if(k){result[i][j]=k;used.add(all[k].tid)}
  })
 }
 return result
}
const slots=[[-3,5,-6,4,-4],[5,-3,4,-5,5],[-4,5,-3,5,-5],[3,-5,4,-3,4]]
function draw(move=false){
 mainGrid=defaultGrid()
 const cells=mainGrid.flat().filter(Boolean)
 if(move||!cells.includes(focused))focused=cells.includes('corn')?'corn':cells.find(k=>all[k].time.startsWith(today))||cells[0]||fresh[0]?.id
 const ds=days()
 $('#dates').textContent=shortDate(ds[0])+'  –  '+shortDate(ds[4])
 $('[data-a=forward]').disabled=ds[4]>=today
 $('#plane').className=overview?'fullview':(showSuggestions?'':'hideSug')
 $('#switch').textContent=overview?'按分类':'按对话'
 $('#switch').classList.toggle('on',!overview)
 laneFocus=-1
 renderMapBar()
 if(overview){mosaic();return}
 let out='<svg id="tracks" aria-hidden="true"></svg>'+btn('find','旧问题','','colHead')
 ds.forEach((day,j)=>{
  const now=day===today,count=inputs(day).length
  out+='<div class="dayShade '+(now?'now':'')+'" style="grid-column:'+(j+2)+'"></div><button type="button" class="colHead '+(now?'now':'')+'" data-a="day" data-v="'+day+'" style="grid-row:1;grid-column:'+(j+2)+'" title="展开'+shortDate(day)+'的对话，'+count+'段">'+(now?'今天':+day.slice(8)+'日')+'<small>'+('周'+'日一二三四五六'[new Date(day+'T12:00').getDay()])+'</small>'+ico('down')+'</button>'
 })
 if(showSuggestions)out+='<button type="button" data-a="plan" class="colHead" style="grid-column:7;grid-row:1">接下来'+ico('edit')+'</button>'
 mainGrid.forEach((row,i)=>{
  const css=' style="grid-row:'+(i+2)+';--tone:'+tones[i]+';grid-column:'
  out+='<button type="button" class="rowName" data-a="lane" data-v="'+i+'"'+css+'1">'+names[i]+'</button>'
  row.forEach((k,j)=>{
   const style=css+(j+2)+';--off:'+slots[i][j]+'%"'
   if(!k){out+='<div class="mapnode blank"'+style+'>'+btn('day','·','','',ds[j],'查看当日对话')+'</div>';return}
   const c=all[k],sk=sourceKey(c)
   out+='<div class="mapnode" data-lane="'+i+'" data-key="'+k+'" id="slot'+i+j+'"'+style+'><button type="button" class="nodebtn" data-a="node" data-v="'+k+'">'+ink(c.art,i)+'<span>'+esc(clipt(c.label,10))+'</span></button><button type="button" class="take" data-a="takeBoard" data-v="'+esc(k)+'" data-selk="'+esc(sk)+'" title="贴到画板" aria-label="贴到画板">'+ico('plus')+'</button></div>'
  })
  if(showSuggestions){
   const plan=data.plans[i],d=data.docs.find(d=>d.id===(plan?.doc||'s'+i))
   out+='<div class="target" data-lane="'+i+'" id="target'+i+'"'+css+'7"><button type="button" data-a="'+(plan?.idea?'idea':'doc')+'" data-v="'+(plan?.idea?i:d.id)+'"><small>'+ico(plan?.idea?'bulb':'paper')+(plan?.idea?'待想':d.body?'文章':'草稿')+ico('right')+'</small>'+esc(clipt(plan?.idea||d.headline||d.title||'未命名',19))+'</button></div>'
  }
 })
 $('#plane').innerHTML=out
 selectNode(focused);tray()
}
function selectNode(k){
 focused=k
 $$('.mapnode,.mini').forEach(e=>e.classList.toggle('chosen',!!k&&e.dataset.key===k))
 const c=all[k]
 const sk=c?sourceKey(c):''
 $('#player').innerHTML=c?'<div class="large">“</div><div class="quoteText"><div class="quoteMeta">'+esc(c.by)+' · '+esc(shortDate(c.time))+' '+esc((c.time||'').slice(11))+(c.tid?btn('thread','进这场对话','','',k):'')+btn('source','看全文','','',k)+'</div><blockquote data-a="source" data-v="'+k+'">'+esc(c.q)+'</blockquote></div>'+btn('listen','','voice','voiceBtn',k,'朗读这句')+'<button type="button" class="strong pick" data-a="takeBoard" data-v="'+esc(k)+'" data-selk="'+esc(sk)+'">'+ico(multiMode&&boardSel.has(sk)?'check':'plus')+(multiMode?(boardSel.has(sk)?'已选':'选择'):'贴到画板')+'</button>':'<div class="empty">'+(fresh.length?'展开当天的操作过程，查看原话。':'这几天没有读到对话。用下方加号贴一句原话。')+'</div>'+btn('find','查别的日子','search')
 selected()
}
function connections(){
 const svg=$('#tracks'),b=$('#plane')?.getBoundingClientRect();if(!svg||!b)return
 let marks='',pos={}
 function center(el){
  if(!el)return null
  const r=el.getBoundingClientRect()
  return {x:r.left-b.left+r.width/2,y:r.top-b.top+r.height/2,w:r.width,h:r.height}
 }
 function line(a,z,color,width,alpha,dash='',pad=0){
  if(!a||!z)return ''
  const s=a.x+a.w*.51,t=z.x-z.w*.51-pad,m=(s+t)/2
  if(t-s<5)return ''
  const d='M'+s+','+a.y+' C'+m+','+a.y+' '+m+','+z.y+' '+t+','+z.y
  return '<path d="'+d+'" stroke="'+color+'" fill="none" stroke-width="'+width+'" opacity="'+alpha+'" stroke-linecap="round" stroke-dasharray="'+dash+'"/>'
 }
 if(showLines){
  mainGrid.forEach((row,i)=>{
   let last,alpha=laneFocus<0||laneFocus===i?1:.14
   row.forEach((k,j)=>{
    if(!k)return
    const el=$('#slot'+i+j+' .art'),a=center(el);if(!a)return;pos[k]=a
    if(last)marks+=line(last,a,tones[i],laneFocus===i?2.9:1.9,alpha*.62)
    last=a
   })
   if(last&&showSuggestions)marks+=line(last,center($('#target'+i+' button')),tones[i],2,alpha*.77,'4 6',1)
  })
 }
 svg.innerHTML=marks
}
new ResizeObserver(()=>{if(mainGrid)connections()}).observe($('#plane'))
function selected(){
 $$('.mini').forEach(e=>{const n=pinIndex(e.dataset.key);e.querySelector('b').textContent=n<0?'':n+1})
 $$('.pickDoc').forEach(b=>{
  const n=pinIndex(b.dataset.v)
  b.classList.toggle('added',n>=0);b.setAttribute('aria-pressed',n>=0?'true':'false')
  b.innerHTML=n>=0?ico('check')+'已进稿子 '+(n+1):ico('plus')+'选进稿子'
 })
 refreshSelMarks()
 requestAnimationFrame(connections)
}
function tray(){
 const arr=data.picks,t=getTargetInfo()
 const items=arr.map((k,i)=>'<div class="chip" draggable="true" data-idx="'+i+'"><b>'+(i+1)+'</b><button type="button" data-a="source" data-v="'+k+'" title="'+esc(all[k]?.label||'')+'">'+icon(k)+'</button>'+btn('add','','x','',k,'移出稿子')+'</div>').join('')
 $('#tray').innerHTML=
  '<button type="button" class="outline targetChip" data-a="pickBoard" title="切换或新建目标画板">画板：<b>'+esc(clipt(t.title,12))+'</b> '+ico('down')+'</button>'+
  btn('toggleMulti',multiMode?'多选中':'多选','check',multiMode?'pale':'outline')+
  btn('manual','','plus','outline','','补一句')+
  '<div class="line">'+(items||'<span class="empty">点一场对话按顺序回看；看见哪句点「＋」直接贴到画板</span>')+'</div>'+
  (arr.length?btn('clear','清空稿选')+btn('sendCanvas','稿选贴板','','pale'):'')+
  (returnDraft?btn('backDoc',arr.length?'加回这篇':'返回稿子','arrow','strong'):(arr.length?btn('compose','拼文章 · '+arr.length,'edit','strong'):''))
 selected()
 renderSelBar()
}
function pick(k){
 const n=pinIndex(k)
 if(n>=0)data.picks.splice(n,1);else {memo(k);data.picks.push(k)}
 tray();save();if(n<0){const l=$('#tray .line');if(l)l.scrollLeft=10000}
}

function getModalScroll(){return modal.querySelector('.inside')?.scrollTop||modal.scrollTop||0}
function setModalScroll(v){const box=modal.querySelector('.inside');if(box)box.scrollTop=v||0;else modal.scrollTop=v||0}
function saveDeskSnapshot(){
 deskReturn={
  overview,start,dayFilter,drawerTab,searchScope,searchIncludeAi,query,
  modalOpen:modal.open,
  modalView:modalView?{...modalView,messages:undefined}:null,
  scrollTop:getModalScroll(),
  detailOpen:detail.open,
  detailKey:detail.open?activeKey:null
 }
}
function highlightSlice(full,q,slice){
 if(Array.isArray(slice)&&slice.length===2&&slice[0]>=0&&slice[1]<=full.length&&slice[1]>slice[0]){
  return esc(full.slice(0,slice[0]))+'<mark>'+esc(full.slice(slice[0],slice[1]))+'</mark>'+esc(full.slice(slice[1]))
 }
 const p=full.indexOf(q)
 return p>=0?esc(full.slice(0,p))+'<mark>'+esc(q)+'</mark>'+esc(full.slice(p+q.length)):esc(full)
}
// Search highlighting is view-only. Keep the original quote and its source offsets intact.
function searchHit(c){
 if(modalView?.type==='thread'&&modalView.tid===c.tid&&modalView.anchorLine===c.line&&(modalView.anchorRole||'user')===c.role&&c.full)return modalView.anchorSlice
 if(modalView?.type!=='drawer'||!query.trim())return null
 const full=(c.full||'').toLowerCase()
 for(const term of query.trim().toLowerCase().split(/\s+/).sort((a,b)=>b.length-a.length)){
  const i=full.indexOf(term)
  if(i!==-1)return [i,i+term.length]
 }
 return null
}
function hitPreview(c){
 const hit=searchHit(c)
 if(!hit)return esc(c.q)
 const [i,j]=hit,s=c.full
 const from=i?Math.max(0,i-12,s.lastIndexOf('。',i-1)+1,s.lastIndexOf('\n',i-1)+1):0
 const end=s.slice(j).search(/[。？！!?\n]/)
 const to=Math.min(s.length,j+65,end<0?s.length:j+end+1)
 return (from&&s[from-1]!=='。'&&s[from-1]!=='\n'?'…':'')+esc(s.slice(from,i))+'<mark>'+esc(s.slice(i,j))+'</mark>'+esc(s.slice(j,to))+(to<s.length?'…':'')
}
function openSource(k){
 stopVoice();activeKey=k
 let c=all[k]
 if(!c)return
 const matchFresh=fresh.find(x=>x.tid&&x.tid===c.tid&&x.line===c.line&&x.role===(c.role||'user'))
 if(matchFresh)c={...c,full:matchFresh.full}
 const full=c.full||c.q||''
 const match=searchHit(c)
 const hl=highlightSlice(full,c.q,match||c.slice)
 const origin=c.src+' · '+c.time+(c.seq?' · 第 '+c.seq+' 段':'')+(c.line?' · 行 '+(c.sourceLine||c.line):'')
 const isAi=c.role==='assistant'||c.by==='AI 原答'
 detail.innerHTML=top((isAi?'AI 已归档原答':c.by)+' · '+c.label,btn('listen','','voice','voiceBtn',k,'朗读原话'))+
  '<div class="inside">'+
   '<div class="quiet">'+(isAi?'<span class="aiBadge">AI 已归档原答</span>':'')+esc(origin)+'</div>'+
   '<p class="quote">'+hitPreview(c)+'</p>'+
   (full.trim()!==c.q.trim()||full.length>40?'<div class="context" data-full="1">'+hl+'</div><p class="clipnote">提示：可在上方原文里拖选其中几句，点「只贴选中句」。</p>':'')+
   '<div class="bar">'+
    (c.tid?btn('thread','这场对话','talk','',k):'<span></span>')+
    '<div class="tools">'+
     (days().includes((c.time||'').slice(0,10))&&!isAi?btn('place','放到图上','locate','',k):'')+
     btn('cutPaste','只贴选中句','','',k)+
     btn('add','选进稿子','plus','outline pickDoc',k)+
     btn('takeBoard',multiMode?'加入多选':'贴到画板','plus','strong',k)+
    '</div>'+
   '</div>'+
  '</div>'
 detail.querySelector('[data-a=cutPaste]')?.addEventListener('mousedown',e=>e.preventDefault())
 show(detail);selected()
 const mark=detail.querySelector('.context mark');if(mark)mark.parentElement.scrollTop=Math.max(0,mark.offsetTop-mark.parentElement.offsetTop-45)
}
function selectionOffsetsIn(container){
 const sel=window.getSelection()
 if(!sel||sel.isCollapsed||!sel.rangeCount)return null
 const r=sel.getRangeAt(0)
 if(!container.contains(r.startContainer)||!container.contains(r.endContainer))return null
 const pre=document.createRange()
 pre.selectNodeContents(container)
 pre.setEnd(r.startContainer,r.startOffset)
 let start=pre.toString().length
 const raw=r.toString()
 let end=start+raw.length
 const trimmed=raw.trim()
 if(!trimmed)return null
 const lead=raw.length-raw.trimStart().length
 const trail=raw.length-raw.trimEnd().length
 start+=lead;end-=trail
 return {start,end,text:trimmed}
}
function stopVoice(){
 if(voice&&window.speechSynthesis)speechSynthesis.cancel()
 voice=null
 $$('.voiceBtn').forEach(b=>b.innerHTML=ico('voice'))
}
async function listen(k,b){
 if(voice){stopVoice();return}
 const v=window.speechSynthesis?.getVoices().find(v=>v.localService&&/^zh/i.test(v.lang))
 if(!v){notify('请先在设备中安装本地中文朗读音色。');return}
 const a=voice=new SpeechSynthesisUtterance(all[k].q)
 a.voice=v;b.innerHTML=ico('pause');a.onend=a.onerror=()=>{if(voice===a)stopVoice()}
 speechSynthesis.speak(a)
}
function place(k){
 const c=all[k],dt=(c.time||'').slice(0,10)
 aux.innerHTML=top('放到 '+shortDate(dt))+'<div class="inside"><div class="quiet">只换图上的画面，旧材料还在当天的对话里。</div><div class="bar">'+names.map((t,i)=>btn('toLane',t,'','pale',i)).join('')+'</div><input id="myLabel" maxlength="16" value="'+esc(c.label)+'" aria-label="图上的短标题"></div>'
 show(aux)
}
function listItems(items){
 return items.map(c=>{
  const sk=sourceKey(c),isAi=c.role==='assistant'||c.by==='AI 原答'
  const meta=esc(c.time)+(c.seq?' · #'+c.seq:'')+'　'+(isAi?'<span class="aiBadge">AI 已归档原答</span>':esc(c.by))+(c.threadTitle?' · '+esc(clipt(c.threadTitle,14)):'')
  return '<div class="result'+(isAi?' aiReply':'')+(boardSel.has(sk)?' multiPicked':'')+'" data-selk="'+esc(sk)+'"><button type="button" class="open" data-a="source" data-v="'+esc(c.id)+'">'+icon(c.id)+'<div><small>'+meta+'</small><span>'+hitPreview(c)+'</span></div></button><button type="button" class="take" data-a="takeBoard" data-v="'+esc(c.id)+'" data-selk="'+esc(sk)+'" title="'+(multiMode?'加入多选':'贴到画板')+'" aria-label="'+(multiMode?'加入多选':'贴到画板')+'">'+ico(multiMode&&boardSel.has(sk)?'check':'plus')+'</button></div>'
 }).join('')||'<p class="quiet">没找到相应的原话</p>'
}
function browse(day='',listmode='topics',term='',opts={}){
 dayFilter=day;drawerTab=listmode;query=term
 if(opts.scope)searchScope=opts.scope
 if(opts.includeAi!==undefined)searchIncludeAi=!!opts.includeAi
 returnToBoardFlag=false
 modalView={type:'drawer',dayFilter,drawerTab,query,searchScope,searchIncludeAi}
 modal.innerHTML=top(day?shortDate(day)+' 的对话':'找回原话',btn('toggleMulti',multiMode?'多选中':'多选','check',multiMode?'pale':'outline')+btn('manual','补一句','plus'))+
  '<div class="inside">'+
   '<input id="search" type="search" placeholder="搜原话、标题或问题" value="'+esc(query)+'">'+
   '<div class="searchOpts">'+
    '<div class="seg scopeSeg">'+btn('setScope',day?'当天':'当前五天','',searchScope==='window'?'active':'','window')+btn('setScope','全部历史','',searchScope==='all'?'active':'','all')+'</div>'+
    '<label class="chkInline"><input type="checkbox" id="searchAi" '+(searchIncludeAi?'checked':'')+'>含 AI 原答</label>'+
    '<button type="button" class="strong pasteAllBtn" data-a="pasteSearchAll" id="pasteSearchBtn">全部贴上画板</button>'+
   '</div>'+
   '<div class="bar"><div id="tabs" class="seg"></div><span id="amount" class="quiet"></span></div>'+
   '<div id="results"></div>'+
  '</div>'
 drawer()
 show(modal)
 if(opts.scrollTop)setModalScroll(opts.scrollTop)
 if(!day&&!opts.noFocus)$('#search')?.focus()
}
function updatePasteSearchBtn(){
 const b=$('#pasteSearchBtn');if(!b)return
 const n=lastSearchAll.length
 b.disabled=!n
 b.textContent=n?('全部贴上画板 · '+n+(searchTruncated?'+':'')+' 段'):'全部贴上画板'
}
function renderSearchRows(list){
 const sub=$('#results');if(!sub)return
 const shown=list.slice(0,searchShown)
 const more=list.length>shown.length?'<div class="moreWrap">'+btn('showMore','显示更多（还有 '+(list.length-shown.length)+' 段）','','outline')+'</div>':''
 sub.innerHTML=listItems(shown)+more
 updatePasteSearchBtn()
 refreshSelMarks()
}
async function runFullSearch(){
 const seq=++searchSeq
 const sub=$('#results');if(!sub)return
 const terms=query.trim()
 if(!terms&&searchScope==='all'){
  lastSearchAll=[];searchTruncated=false;searchMiss=0
  $('#amount').textContent='输入关键词搜全部历史'
  sub.innerHTML='<p class="quiet">输入关键词，搜索全部历史对话。</p>'
  updatePasteSearchBtn();return
 }
 if(window.deskOffline){
  notify('搜索全部历史需连接电脑，当前仅搜已缓存的五天内容',true)
  browse(dayFilter,'all',query,{scope:'window',includeAi:false,noFocus:true});return
 }
 $('#amount').textContent='正在搜索…'
 try{
  const r=await api('chat-search',{query:terms,scope:searchScope,start:searchScope==='window'?(dayFilter||start):'',end:searchScope==='window'?(dayFilter||shift(start,4)):'',includeAi:searchIncludeAi,limit:500})
  if(seq!==searchSeq||modalView?.type!=='drawer')return
  const items=(r.items||[]).map(auto)
  for(const c of items)all[c.id]=c
  lastSearchAll=items;searchTruncated=!!r.truncated;searchMiss=Number(r.miss||0);searchShown=60
  $('#amount').textContent=items.length+(searchTruncated?'+':'')+' 段'+(searchMiss?'（'+searchMiss+' 个文件缺失）':'')
  renderSearchRows(lastSearchAll)
 }catch(e){
  if(seq!==searchSeq)return
  $('#amount').textContent='搜索失败'
  sub.innerHTML='<p class="quiet">'+esc(e.message||'暂时无法搜索全部历史')+'</p>'
  lastSearchAll=[];updatePasteSearchBtn()
 }
}
function drawer(){
 const sub=$('#results');if(!sub)return
 if(modalView)Object.assign(modalView,{dayFilter,drawerTab,query,searchScope,searchIncludeAi})
 const terms=query.trim().toLowerCase().split(/\s+/).filter(Boolean)
 const firstDay=dayFilter||start,lastDay=dayFilter||shift(start,4)
 const matches=x=>{
  const date=(x.time||'').slice(0,10)
  if(date<firstDay||date>lastDay||x.role==='assistant'||x.by==='AI 原答')return false
  if(!terms.length)return true
  const d=dayInfo(x)
  // A matching daily title points to its lead line, never to every unrelated step.
  const title=d?.line!=null&&d.line!==x.line?'':[x.threadTitle,d?.title].join(' ')
  const hay=[x.full,x.label,title].join(' ').toLowerCase()
  return terms.every(t=>hay.includes(t))
 }
 $('#tabs').innerHTML=[['topics','按对话'],['questions','我问过'],['all','全部原话']].map(([k,t])=>btn('tab',t,'',drawerTab===k?'active':'',k)).join('')
 clearTimeout(searchTimer)
 searchSeq++
 if(searchScope==='all'||searchIncludeAi){
  lastSearchAll=[];updatePasteSearchBtn()
  searchTimer=setTimeout(()=>runFullSearch(),terms.length?180:20)
  return
 }
 const full=fresh.filter(matches)
 const chosen=Object.values({...seed,...data.extra}).filter(matches).sort((a,b)=>(b.time||'').localeCompare(a.time||''))
 let result=unique([...chosen,...full].sort((a,b)=>(b.time||'').localeCompare(a.time||'')))
 searchTruncated=false;searchShown=60
 if(drawerTab==='topics'&&!terms.length){
  const groups=new Map()
  for(const c of full){const g=groups.get(c.tid)||[];g.push(c);groups.set(c.tid,g)}
  let o=''
  for(const [tid,rows] of groups){
   const ordered=[...rows].sort((a,b)=>a.time.localeCompare(b.time)||(a.turnSeq||a.line||0)-(b.turnSeq||b.line||0))
   const first=ordered[0],[subject,art,lane]=theme(first),meta=threadMeta[tid]||{}
   const lead=ordered.find(m=>m.line===dayInfo(first)?.line)||first
   o+='<button type="button" class="thumb" data-a="thread" data-v="'+esc(lead.id)+'">'+ink(art,lane)+'<span>'+esc(subject)+'</span><small>'+esc(shortDate(first.time))+' · '+rows.length+' 段'+(meta.outsideWindow?' · 跨天':'')+'</small></button>'
  }
  $('#amount').textContent=groups.size+' 场'
  lastSearchAll=unique(full)
  sub.innerHTML=o?'<div class="list">'+o+'</div>':listItems(result)
  updatePasteSearchBtn()
  refreshSelMarks()
 }else{
  if(drawerTab==='questions'){
   result=[]
   const got=new Set()
   for(const x of unique([...full,...chosen])){
    if(x.by!=='我')continue
    const parts=(x.full||'').match(/[^\n。？！!?]{4,}[?？]/g)||[]
    for(const t of parts){
     const q=t.trim();if(q.length>280||!terms.every(tm=>q.toLowerCase().includes(tm)))continue
     const idx=x.full.indexOf(q)
     const k=x.id+'Q'+idx+'-'+q.length
     if(got.has(k))continue;got.add(k)
     all[k]={...x,q,id:k,slice:[idx,idx+q.length],label:clipt(q,14)}
     result.push(all[k])
    }
   }
  }
  lastSearchAll=result
  $('#amount').textContent=result.length+' 段'
  renderSearchRows(lastSearchAll)
 }
}

function renderThreadModal(){
 const mv=modalView;if(!mv||mv.type!=='thread')return
 const title=mv.title||'这场对话'
 const meta=threadMeta[mv.tid]||{}
 const totalUser=mv.totalUser||meta.totalUser||mv.messages.filter(m=>m.role==='user').length
 const totalAi=mv.totalAi||meta.totalAi||0
 const outside=Math.max(0,totalUser-(meta.inWindowUser||mv.messages.filter(m=>m.role==='user').length))
 const pasteCount=threadIncludeAiForPaste?(totalUser+totalAi):totalUser
 const backBtn=returnToBoardFlag?btn('returnToBoard','返回画板','left','pale'):btn('return','返回','left')
 const headTools=backBtn+btn('toggleMulti',multiMode?'多选中':'多选','check',multiMode?'pale':'outline')
 const candidates=mv.messages.filter(m=>mv.includeAi||m.role==='user')
 const stepCount=candidates.filter(m=>m.process).length
 const canFold=stepCount>0&&stepCount<candidates.length&&!mv.includeAi
 const msgs=canFold&&!mv.showSteps?candidates.filter(m=>!m.process||m.line===mv.anchorLine):candidates
 let lastDay='',body=''
 if(mv.missingError){
  body+='<div class="missBanner">'+esc(mv.missingError)+'</div>'
 }
 if(mv.offlinePartial){
  body+='<div class="missBanner">离线：当前仅显示已缓存的 '+msgs.length+' 段，完整对话需连接电脑。</div>'
 }else if(mv.cached){
  body+='<div class="missBanner soft">当前显示离线缓存的对话记录。</div>'
 }
 if(mv.filteredOut>0){
  body+='<div class="clipnote">已按隐私规则隐藏 '+mv.filteredOut+' 条可能含敏感信息的记录。</div>'
 }
 if(mv.partial)body+='<div class="missBanner">部分对话文件未能读取，下面保留能读到的原话。</div>'
 body+='<div class="threadTools">'+
  (canFold?btn('toggleSteps',mv.showSteps?'收起操作过程':'操作过程 · '+stepCount+' 段','','pale'):'')+
  ((!mv.fullLoaded&&outside>0)?btn('loadFullThread','查看完整对话（窗口外还有 '+outside+' 段）','history','pale'):'')+
  (totalAi>0?btn('toggleThreadAi',mv.includeAi?'收起 AI 原答':'展开 AI 原答 ('+totalAi+')','talk',mv.includeAi?'active':''):'')+
  '<span class="spacer"></span>'+
  (totalAi>0?'<label class="chkInline"><input type="checkbox" id="threadPasteAi" '+(threadIncludeAiForPaste?'checked':'')+'>含 AI 原答</label>':'')+
  btn('pasteThread','整场贴上画板 · '+pasteCount+' 段','plus','strong')+
 '</div>'
 if(mv.loading)body+='<p class="quiet">正在读取完整对话…</p>'
 body+='<div class="threadList">'
 for(const m of msgs){
  const day=(m.time||'').slice(0,10)
  if(day&&day!==lastDay){body+='<div class="dayDivider">'+esc(shortDate(day))+'</div>';lastDay=day}
  const sk=sourceKey(m),isAi=m.role==='assistant',hit=mv.anchorLine!=null&&Number(m.line)===Number(mv.anchorLine)&&(mv.anchorRole||'user')===m.role
  const textHtml=hit&&mv.anchorSlice?highlightSlice(m.full,m.q,mv.anchorSlice):esc(m.q)
  body+='<div class="msgItem'+(isAi?' aiReply':'')+(hit?' jumpHit':'')+(boardSel.has(sk)?' multiPicked':'')+'" data-msg-line="'+esc(m.line)+'" data-selk="'+esc(sk)+'">'+
   '<div class="turnMeta"><span class="seqBadge'+(isAi?' ai':'')+'">'+(isAi?'原答':'#'+(m.seq||'?'))+'</span><small>'+esc((m.time||'').slice(11))+'</small></div>'+
   '<button type="button" class="msgBody" data-a="source" data-v="'+esc(m.id)+'">'+
    (isAi?'<span class="aiBadge">AI 已归档原答</span>':'')+
    '<div class="msgText">'+textHtml+'</div>'+
    (!(hit&&mv.anchorSlice)&&(m.full||'').length>(m.q||'').length+4?'<small class="moreHint">点开看全文 · 约 '+m.full.length+' 字</small>':'')+
   '</button>'+
   '<button type="button" class="take" data-a="takeBoard" data-v="'+esc(m.id)+'" data-selk="'+esc(sk)+'" title="'+(multiMode?'加入多选':'贴到画板')+'" aria-label="'+(multiMode?'加入多选':'贴到画板')+'">'+ico(multiMode&&boardSel.has(sk)?'check':'plus')+'</button>'+
  '</div>'
 }
 if(!msgs.length&&!mv.loading)body+='<p class="quiet">这场对话暂时没有可显示的内容。</p>'
 body+='</div>'
 modal.innerHTML=top(clipt(title,20),headTools)+'<div class="inside">'+body+'</div>'
 if(!modal.open)modal.showModal()
 renderSelBar();refreshSelMarks()
 if(mv.anchorLine!=null&&!mv._scrolled&&!mv.loading){
  mv._scrolled=true
  requestAnimationFrame(()=>{
   if(modalView!==mv)return
   const el=modal.querySelector('.msgItem.jumpHit')
   if(el)(el.querySelector('mark')||el).scrollIntoView({block:'center',behavior:'auto'})
  })
 }else if(mv.scrollTop){
  setModalScroll(mv.scrollTop)
 }
}
async function followMessage(k){
 const c=all[k]
 if(!c?.tid)return openSource(k)
 const day=dayInfo(c)
 const quote=day&&day.line===c.line?(day.quote||day.title||''):''
 const startAt=quote?(c.full||'').indexOf(quote):-1
 const slice=searchHit(c)||c.slice||(startAt<0?null:[startAt,startAt+quote.length])
 const includeAi=c.role==='assistant'||c.by==='AI 原答'
 await openThread(k,{line:c.line,role:includeAi?'assistant':'user',slice,includeAi,
  loadFull:!fresh.some(m=>m.tid===c.tid&&m.line===c.line&&m.role===(c.role||"user")),returnToBoard:false})
}
async function openThread(input,opts={}){
 const c=typeof input==='string'?all[input]:input
 const tid=c?.tid||opts.tid
 if(!tid){if(c)openSource(c.id);return}
 if(detail.open)detail.close()
 const localMsgs=unique([...fresh,...Object.values(seed||{}),...Object.values(data?.extra||{}),...Object.values(all||{})].filter(a=>a&&a.tid===tid&&a.line!=null&&!String(a.id||'').startsWith('grp')&&!a.slice)).sort((a,b)=>(a.time||'').localeCompare(b.time||'')||(a.turnSeq||a.line||0)-(b.turnSeq||b.line||0))
 const meta=threadMeta[tid]||{}
 const fallbackTitle=c?theme(c)[0]:(meta.title||tid.slice(0,8))
 const mv={
  type:'thread',tid,title:fallbackTitle,dayTitle:dayInfo(c)?.title?theme(c)[0]:undefined,messages:localMsgs,
  totalUser:meta.totalUser||localMsgs.filter(m=>m.role!=='assistant').length,
  totalAi:meta.totalAi||0,fullLoaded:!!opts.fullLoaded,offlinePartial:false,cached:false,
  includeAi:!!opts.includeAi,partial:!!meta.partial,filteredOut:meta.filteredOut||0,missingError:'',
  anchorLine:opts.line??null,anchorRole:opts.role||'user',anchorSlice:opts.slice||null,
  loading:false,scrollTop:opts.scrollTop||0,_scrolled:false
 }
 modalView=mv
 if(opts.returnToBoard!==undefined)returnToBoardFlag=!!opts.returnToBoard
 renderThreadModal()
 if(opts.loadFull||opts.returnToBoard||opts.includeAi||!localMsgs.length){
  await fetchFullThread(mv,!!opts.includeAi)
 }
}
async function fetchFullThread(mv,includeAi){
 if(!mv||mv.type!=='thread')return false
 mv.loading=true;mv.includeAi=includeAi;mv._scrolled=false;renderThreadModal()
 try{
  const r=await api('thread',{tid:mv.tid,includeAi})
  if(modalView!==mv)return false
  mv.loading=false
  if(r.missing||r.ok===false){
   mv.missingError=r.error||'该场对话的原始文件缺失或无法读取'
   mv.offlinePartial=false;mv.fullLoaded=false
   renderThreadModal();return false
  }
  const msgs=(r.messages||[]).map(auto).sort((a,b)=>(a.time||'').localeCompare(b.time||'')||(a.turnSeq||a.line||0)-(b.turnSeq||b.line||0))
  for(const m of msgs)all[m.id]=m
  mv.messages=msgs
  mv.title=mv.dayTitle||threadMeta[mv.tid]?.title||r.title||mv.title
  mv.totalUser=Number(r.totalUser||msgs.filter(m=>m.role==='user').length)
  mv.totalAi=Number(r.totalAi||0)
  mv.filteredOut=Number(r.filteredOut||0)
  mv.partial=!!r.partial;mv.cached=!!r._cached
  mv.offlinePartial=false
  mv.fullLoaded=true
  mv.missingError=''
  renderThreadModal()
  return true
 }catch(e){
  if(modalView!==mv)return false
  mv.loading=false
  mv.offlinePartial=true
  mv.missingError=''
  renderThreadModal()
  return false
 }
}

async function pasteItems(items,opts={}){
 if(pasting)return {ok:false,error:'正在贴到画板，请稍候'}
 const clean=unique((items||[]).filter(Boolean).map(toSelItem))
 if(!clean.length){notify('没有可贴的原话');return {ok:false}}
 const bridge=window.canvasBridge
 if(!bridge?.importFromDesk){notify('画板尚未就绪，已保留选材',true);return {ok:false}}
 pasting=true
 try{
  if(opts.jump)saveDeskSnapshot()
  const t=getTargetInfo()
  const res=await bridge.importFromDesk(clean,{boardId:t.id,jump:!!opts.jump})
  if(!res||res.ok!==true){
   notify(res?.error||'未能保存到画板，已保留选材',true)
   return res||{ok:false}
  }
  const okKeys=new Set(res.succeededKeys||[])
  let removed=0
  for(const k of okKeys){if(boardSel.delete(k))removed++}
  if(removed){persistBoardSel();renderSelBar();refreshSelMarks()}
  const syncText=res.synced?'已同步':(res.conflict?'已存本机 · 正在合并':'已存本机 · 待同步')
  lastPasted={boardId:res.boardId,ids:res.allIds||[]}
  if(opts.jump){
   if(detail.open)detail.close()
   if(aux.open)aux.close()
   leave()
   toBoard({saveDesk:false})
   notify('已贴到〈'+res.boardTitle+'〉：共 '+res.total+' 段，新增 '+res.added+'，已有 '+res.existing+'（'+syncText+'）')
  }else{
   const head=res.added>0?('已贴到〈'+res.boardTitle+'〉（'+syncText+'）'):('已在〈'+res.boardTitle+'〉（保留原位置与修改）')
   notify(head,false,{a:'goPasted',label:'去看'})
  }
  return res
 }catch(e){
  notify(e.message||'贴到画板失败，已保留选材',true)
  return {ok:false,error:e.message}
 }finally{pasting=false}
}
function openPickBoard(){
 const b=window.canvasBridge
 const list=b?.listBoards?.()||[]
 const cur=getTargetInfo()
 aux.innerHTML=top('选择目标画板')+
  '<div class="inside">'+
   '<div class="boardPickList">'+
    list.map(x=>'<button type="button" class="shelfItem'+(x.id===cur.id?' curBoard':'')+'" data-a="chooseTarget" data-v="'+esc(x.id)+'"><span>'+esc(x.title)+'<small>'+(x.nodes||0)+' 张卡'+(x.localOnly?' · 仅本机草稿':'')+'</small></span>'+(x.id===cur.id?ico('check'):'')+'</button>').join('')+
   '</div>'+
   '<div class="bar newBoardRow"><input id="newBoardName" maxlength="40" placeholder="新建画板名称（如：下周选题）">'+btn('createTarget','新建并选用','plus','strong')+'</div>'+
  '</div>'
 show(aux)
}
function openManageSel(){
 const list=[...boardSel.values()]
 aux.innerHTML=top('已选 '+list.length+' 段画板材料',list.length?btn('clearSel','清空'):'')+
  '<div class="inside">'+(list.map(c=>'<div class="result"><div class="open"><div><small>'+esc(c.time)+' · '+esc(c.by)+'</small><span>'+esc(c.q)+'</span></div></div>'+btn('unSel','','x','',c._selKey,'取消这项')+'</div>').join('')||'<p class="quiet">暂无已选材料。</p>')+'</div>'
 show(aux)
}
function openMissingModal(){
 aux.innerHTML=top('缺失或无法读取的历史文件')+
  '<div class="inside">'+(missingThreads.map(m=>'<div class="result"><div class="open"><div><small>'+esc(m.tid.slice(0,12))+'</small><span>'+esc(m.title)+' — '+esc(m.reason)+'</span></div></div></div>').join('')||'<p class="quiet">共 '+missCount+' 个文件暂时无法读取。</p>')+'</div>'
 show(aux)
}

function manual(){
 aux.innerHTML=top('补一句')+'<div class="inside"><input id="tag" placeholder="图上显示的几个字" maxlength="16"><div class="bar"><textarea id="mine" class="big" placeholder="写下或粘贴原话"></textarea></div><div class="tools">'+btn('note','贴到画板','plus','strong')+btn('noteDoc','选进稿子','plus','outline')+'</div></div>'
 show(aux)
}
function shelf(){
 modalView={type:'shelf'}
 modal.innerHTML=top('我的稿子',btn('composeBlank','新建空白稿','plus','pale'))+'<div class="inside">'+data.docs.map(d=>'<button type="button" class="shelfItem" data-a="doc" data-v="'+d.id+'">'+(d.ids[0]&&all[d.ids[0]]?icon(d.ids[0]):ink('pen'))+'<span>'+esc(d.title||d.headline||'未命名文章')+'<small>'+esc(d.stamp)+'　'+(d.body?'文章':'草稿')+'　'+d.ids.length+' 段素材</small></span>'+ico('right')+'</button>').join('')+'</div>'
 show(modal)
}
function plans(){
 modal.innerHTML=top('接下来',btn('resetplan','还原默认'))+'<div class="inside">'+names.map((s,i)=>'<div class="bar"><b>'+s+'</b><select id="want'+i+'"><option value="">自己写一句</option>'+data.docs.map(d=>'<option value="'+d.id+'" '+((data.plans[i]?.doc||(!data.plans[i]?.idea?'s'+i:''))===d.id?'selected':'')+'>'+esc(clipt(d.title||d.headline||'未命名文章',24))+'</option>').join('')+'</select><input maxlength="52" placeholder="接下来想问什么？" id="idea'+i+'" value="'+esc(data.plans[i]?.idea||'')+'"></div>').join('')+'<div class="tools">'+btn('saveplan','放到图上','check','strong')+'</div></div>'
 show(modal)
}
function snapshot(d,why){
 if(!d||(!d.body&&!d.voice))return
 const {body,voice,hook,title,ids}=d
 if(d.snapshots[0]?.body===body&&d.snapshots[0]?.voice===voice&&d.snapshots[0]?.title===title&&d.snapshots[0]?.hook===hook&&d.snapshots[0].ids.join()==ids.join())return
 d.snapshots.unshift({body,voice,hook,title,ids:[...ids],why,at:new Date().toLocaleString('zh-CN',{hour12:false})})
 d.snapshots=d.snapshots.slice(0,24)
}
function createDraft(title='',withPicks=true){
 const ids=withPicks?[...data.picks]:[]
 const d={id:id(),ids,headline:'',title,body:'',hook:'',voice:'',stamp:today,source:'新稿',snapshots:[]}
 data.docs.unshift(d);if(withPicks)data.picks=[];save();tray();return d
}
function writeView(d,which='article'){
 if(!d)return
 stopVoice();returnDraft='';draft=d;mode=which;held=''
 if(modal.open)modal.close()
 const video=mode==='video'
 edit.innerHTML='<div class="writer"><div class="top"><div class="line"><h2>我的稿子</h2><span class="quiet" id="saveState"></span></div><div class="modes">'+btn('mode','文章','paper',video?'':'active','article')+(video?btn('mode','旧口播','movie','active','video'):'')+'</div><div class="tools">'+btn('history','','history','','','看旧版')+btn('more','','more','','','更多')+btn('close','','x','','','关闭')+'</div></div><aside><div class="line"><b>取材顺序</b><span class="spacer"></span>'+btn('goMap','回图选材','plus','pale')+'</div><div class="rail"></div><div class="tools" id="capture"></div></aside><article><textarea aria-label="标题" rows="1" placeholder="'+(video?'观众会问的问题':'写个标题')+'" id="title"></textarea><textarea aria-label="正文" id="body" placeholder="'+(video?'从别人也遇到过的难题说起，给他看具体怎么做。':'看着左边的素材，从一句话开始。')+'"></textarea></article><footer><div class="quiet" id="info"></div><div class="tools" id="actions"></div></footer></div>'
 $('#title').value=video?d.hook:d.title;$('#body').value=video?d.voice:d.body
 show(edit);rail();adapt();footer();stamp()
}
function adapt(){
 const t=$('#title');if(!t)return
 t.style.height='auto';t.style.height=Math.min(125,t.scrollHeight+2)+'px';t.style.overflowY=t.scrollHeight>125?'auto':'hidden'
}
function rail(){
 $('.rail').innerHTML=draft.ids.map((k,i)=>{
  const c=all[k];if(!c)return ''
  return '<div class="source" draggable="true" data-idx="'+i+'"><button type="button" data-a="source" data-v="'+k+'" class="open">'+icon(k)+'<div><small>'+(i+1)+' · '+esc(shortDate(c.time))+'</small>'+esc(clipt(c.label,14))+'</div></button><div class="stack">'+(i>0?btn('up','','up','',i,'上移'):'')+(i<draft.ids.length-1?btn('down','','down','',i,'下移'):'')+'</div>'+btn('drop','','x','',i,'移出稿件')+'</div>'
 }).join('')||'<div class="quiet">还没有选素材</div>'
 $('#capture').innerHTML=(data.picks.length?btn('append','加入已选 '+data.picks.length+' 段','plus','pale'):'')+(draft.ids.length?btn('paste','插入原话','copy'):'')
}
function footer(){
 const d=draft,v=mode==='video',b=v?d.voice:d.body
 $('#info').innerHTML=esc((d.source==='试写'?'AI 试写':d.source)+' · '+b.replace(/\s/g,'').length+' 字')+(v?btn('method','开头依据'):'')
 $('#actions').innerHTML=(b?btn('copy','复制','copy'):'')+(v&&b?btn('prompt','提词','play','outline'):'')
 if(task&&d===task.d)$('#info').textContent='本机 AI 正在起草…'
}
function versions(){
 aux.innerHTML=top('旧版')+'<div class="inside">'+(draft.snapshots.map((s,i)=>'<button type="button" class="shelfItem" data-a="version" data-v="'+i+'"><span>'+esc(s.title||s.hook||'未命名')+'<small>'+esc(s.at)+'　'+esc(s.why)+'　'+s.body.length+' 字</small></span>'+ico('right')+'</button>').join('')||'改稿前的版本会留在这里。')+'</div>'
 show(aux)
}
function version(i){
 const s=draft.snapshots[i]
 aux.innerHTML=top('旧版 · '+s.at,btn('restore','恢复这版','history','pale',i))+'<div class="inside"><div class="context">'+esc([s.title,s.body].join('\n\n'))+'</div></div>'
}
function textOf(d){return [d.title,d.body].filter(Boolean).join('\n\n')}
function download(s,filename){
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([s],{type:'text/plain;charset=utf-8'}))
 a.download=filename.replace(/[\\/:*?"<>|]/g,'_');a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
function prompter(){
 aux.className='reading'
 aux.innerHTML=top('口播提词',btn('scroll','开始','play')+btn('slow','慢')+btn('fast','快'))+'<div class="script">'+esc(draft.voice)+'</div>';show(aux)
}
let speed=45,scrolling=false,raf
function scrollText(){
 scrolling=!scrolling;const b=$('[data-a=scroll]');b.innerHTML=scrolling?ico('pause')+'暂停':ico('play')+'继续'
 cancelAnimationFrame(raf);if(!scrolling)return
 let last=performance.now(),p=aux.scrollTop
 function loop(t){p+=Math.min(80,t-last)*speed/1000;last=t;aux.scrollTop=p;if(p<aux.scrollHeight-aux.offsetHeight)raf=requestAnimationFrame(loop);else scrollText()}
 raf=requestAnimationFrame(loop)
}
function updateDraft(){
 if(!held){snapshot(draft,'上次修改前');held='typing'}
 const v=mode==='video'
 draft[v?'hook':'title']=$('#title').value;draft[v?'voice':'body']=$('#body').value
 draft.source='编辑稿';draft.stamp=today;save();adapt();footer()
}
async function generate(targetDoc=draft,targetMode=mode,overrideMaterials=null){
 if(task)return {ok:false,error:'AI 正在起草'}
 const d=targetDoc,v=targetMode==='video',base=d.body.trim()?[d.title,d.body].join('\n'):'',prov=JSON.stringify([d.body,d.title,d.hook,d.voice,d.ids])
 const tc={d,mode:targetMode,ids:[...d.ids],controller:new AbortController()};task=tc;if(edit.open)footer()
 try{
  const mats=overrideMaterials||(v&&base?[]:d.ids).map(k=>all[k]).filter(Boolean).map(c=>({time:c.time,by:c.by,q:c.q}))
  const payload={mode:targetMode,title:d.title,base,materials:mats}
  const result=await api('write',payload,tc.controller.signal);if(task!==tc)return {ok:false}
  task=null
  const changed=JSON.stringify([d.body,d.title,d.hook,d.voice,d.ids])!==prov
  let target=d
  if(changed){
   target={...d,id:id(),snapshots:[],ids:tc.ids||[...d.ids],headline:''};data.docs.unshift(target)
  }else snapshot(d,v?'改口播前':'改文章前')
  target[v?'hook':'title']=result.title;target[v?'voice':'body']=result.body
  target.source='本机 AI 试写';target.stamp=today
  save()
  if(edit.open&&draft===d&&mode===tc.mode&&!changed)writeView(d,mode)
  else notify(changed?'保留了手改的内容，新稿另存到「我的稿子」。':'新稿已放入「我的稿子」。')
  return {ok:true,doc:target,branched:changed}
 }catch(e){if(e.name!=='AbortError')notify(e.message,true);return {ok:false,error:e.message}}
 finally{if(task===tc)task=null;if(edit.open)footer();notifyDrafts()}
}
function move(arr,n,j){
 if(n===j||j<0||n<0||j>=arr.length)return
 if(edit.open)snapshot(draft,'调换顺序前')
 arr.splice(j,0,arr.splice(n,1)[0]);save()
 if(edit.open)rail();else tray()
}
function closer(e){e.closest('dialog')?.close()}
function leave(){[aux,detail,edit,modal].forEach(d=>{if(d.open)d.close()});renderSelBar()}
function enterOrder(d){writeView(d);if(data.picks.length)notify('选中的材料可在取材顺序下加入')}
function manualAdd(q,label,original){
 const k=id(),c=original?{...original,id:k,q,label:label||clipt(q,14)}:auto({id:k,full:q,by:'我',src:'手动加入',time:today+' '+new Date().toTimeString().slice(0,5)})
 if(!original){c.q=q;c.label=label||clipt(q,14)}
 all[k]=c;data.extra[k]=c;return c
}

const draftsApi={
 list:()=>data?.docs||[],
 get:docId=>data?.docs?.find(d=>d.id===docId)||null,
 createBlank:(boardId='',title='')=>{
  const d={id:id(),ids:[],headline:'',title,body:'',hook:'',voice:'',stamp:today,source:'新稿',boardId:boardId||undefined,snapshots:[]}
  data.docs.unshift(d);save();tray();notifyDrafts();return d
 },
 update:(docId,patch)=>{
  const d=data.docs.find(x=>x.id===docId);if(!d)return null
  if(patch.title!==undefined)d.title=patch.title
  if(patch.body!==undefined)d.body=patch.body
  if(patch.source!==undefined)d.source=patch.source
  if(patch.boardId!==undefined)d.boardId=patch.boardId
  d.stamp=today;save();return d
 },
 snapshot:(docId,why='上次修改前')=>{
  const d=data.docs.find(x=>x.id===docId);if(!d)return
  snapshot(d,why);save();notifyDrafts()
 },
 restore:(docId,idx)=>{
  const d=data.docs.find(x=>x.id===docId);if(!d||!d.snapshots[idx])return null
  const s=d.snapshots[idx];snapshot(d,'恢复旧版前')
  for(const k of ['title','body','hook','voice','ids'])d[k]=Array.isArray(s[k])?[...s[k]]:s[k]
  d.stamp=today;save();notifyDrafts();return d
 },
 fork:docId=>{
  const d=data.docs.find(x=>x.id===docId);if(!d)return null
  const c={...d,id:id(),ids:[...d.ids],snapshots:[],stamp:today,headline:'',title:(d.title||'未命名')+' · 副本'}
  data.docs.unshift(c);save();notifyDrafts();return c
 },
 flush,
 status:draftStatus,
 subscribe:fn=>{draftListeners.add(fn);return ()=>draftListeners.delete(fn)},
 openFull:docId=>{const d=data.docs.find(x=>x.id===docId);if(d){toDays();writeView(d)}},
 aiDraft:(docId,which='article',materials=null)=>{
  const d=data.docs.find(x=>x.id===docId);if(!d)return Promise.resolve({ok:false,error:'未找到稿件'})
  return generate(d,which,materials)
 }
}

async function act(a,v,b){
 switch(a){
 case 'close':closer(b);break
 case 'board':toBoard({saveDesk:true});break
 case 'goPasted':
  if(lastPasted){
   saveDeskSnapshot();leave()
   toBoard({saveDesk:false})
   if(lastPasted.boardId&&window.canvasBridge?.getActiveBoard?.()?.id!==lastPasted.boardId){
    await window.canvasBridge?.switchBoard?.(lastPasted.boardId)
   }
   window.canvasBridge?.setFromDesk?.(true)
   window.canvasBridge?.focusNodes?.(lastPasted.ids)
  }
  break
 case 'sendCanvas':{
  const list=data.picks.map(k=>all[k]).filter(Boolean)
  if(!list.length)break
  const res=await pasteItems(list,{jump:true})
  if(res?.ok){data.picks=[];save();tray()}
  break}
 case 'takeBoard':{
  const c=all[v];if(!c)break
  if(multiMode)toggleBoardSel(c)
  else await pasteItems([c],{jump:false})
  break}
 case 'toggleMulti':
  multiMode=!multiMode
  renderSelBar();refreshSelMarks()
  if(modalView?.type==='thread')renderThreadModal()
  else if(modalView?.type==='drawer'){
   const mb=modal.querySelector('[data-a=toggleMulti]');if(mb){mb.textContent=multiMode?'多选中':'多选';mb.className='labeled '+(multiMode?'pale':'outline');mb.insertAdjacentHTML('afterbegin',ico('check'))}
  }else tray()
  break
 case 'manageSel':openManageSel();break
 case 'unSel':
  boardSel.delete(v);persistBoardSel();renderSelBar();refreshSelMarks()
  if(aux.open)openManageSel()
  break
 case 'clearSel':
  boardSel.clear();persistBoardSel();renderSelBar();refreshSelMarks()
  if(aux.open)aux.close()
  break
 case 'pasteSel':
  await pasteItems([...boardSel.values()],{jump:true})
  break
 case 'pickBoard':openPickBoard();break
 case 'chooseTarget':
  targetBoardId=v;aux.close();renderSelBar();tray()
  notify('目标画板已设为〈'+getTargetInfo().title+'〉')
  break
 case 'createTarget':{
  const name=$('#newBoardName')?.value?.trim()
  if(!name){notify('先输入画板名称');break}
  const r=await window.canvasBridge?.createBoard?.(name)
  if(!r?.ok){notify(r?.error||'新建画板失败',true);break}
  targetBoardId=r.id;aux.close();renderSelBar();tray()
  notify('已新建并选用〈'+r.title+'〉')
  break}
 case 'pasteThread':{
  const mv=modalView;if(!mv||mv.type!=='thread')break
  if(!mv.fullLoaded||(threadIncludeAiForPaste&&!mv.includeAi)){
   const ok=await fetchFullThread(mv,threadIncludeAiForPaste)
   if(!ok||modalView!==mv){
    if(modalView===mv)notify('整场对话还没读全，可以多选已显示的原话贴到画板。',true)
    break
   }
  }
  if(mv.partial){notify('部分文件暂时读不到，可以多选已显示的原话贴到画板。',true);break}
  const chosen=mv.messages.filter(m=>threadIncludeAiForPaste||m.role==='user')
  if(!chosen.length){notify('没有可贴的原话');break}
  await pasteItems(chosen,{jump:true})
  break}
 case 'loadFullThread':
  if(modalView?.type==='thread')await fetchFullThread(modalView,modalView.includeAi)
  break
 case 'toggleThreadAi':
  if(modalView?.type==='thread'){
   modalView.scrollTop=getModalScroll()
   if(!modalView.includeAi)await fetchFullThread(modalView,true)
   else{modalView.includeAi=false;modalView._scrolled=false;renderThreadModal()}
  }
  break
 case 'pasteSearchAll':
  if(!lastSearchAll.length){notify('没有可贴的搜索结果');break}
  await pasteItems(lastSearchAll,{jump:true})
  break
 case 'showMore':searchShown+=60;renderSearchRows(lastSearchAll);break
 case 'setScope':
  searchScope=v
  modal.querySelectorAll('.scopeSeg button').forEach(x=>x.classList.toggle('active',x.dataset.v===v))
  drawer();break
 case 'showMiss':openMissingModal();break
 case 'toggleSteps':
  if(modalView?.type==='thread'){modalView.scrollTop=getModalScroll();modalView.showSteps=!modalView.showSteps;renderThreadModal()}
  break
 case 'openThreadCard':
  stopVoice();selectNode(v);await followMessage(v);break
 case 'returnToBoard':
  returnToBoardFlag=false;leave();toBoard({saveDesk:false,restoreBoardViewport:true});break
 case 'back':start=shift(start,-5);await fetchRecent(true);break
 case 'forward':start=[shift(start,5),shift(today,-4)].sort()[0];await fetchRecent(true);break
 case 'date':modalView={type:'date'};modal.innerHTML=top('看哪几天')+'<div class="inside"><div class="bar">选最后一天<input id="when" type="date" value="'+shift(start,4)+'" max="'+today+'"></div><div class="tools">'+btn('goto','最近五天','','',today)+btn('goto','查看','check','strong')+'</div></div>';show(modal);break
 case 'goto':{const t=v||$('#when').value;if(!t||t>today)return;start=shift(t,-4);modal.close();await fetchRecent(true);break}
 case 'refresh':{b.disabled=true;try{const d=new Date(),t=shift(new Date(d-d.getTimezoneOffset()*60000).toISOString().slice(0,10),0);if(shift(start,4)===today)start=shift(t,-4);today=t;await fetchRecent();if(fresh.length)notify('已读到 '+fresh[0].time.slice(5))}finally{b.disabled=false}break}
 case 'node':stopVoice();if(focused===v)openSource(v);else selectNode(v);break
 case 'lane':laneFocus=laneFocus===+v?-1:+v;$('#plane').classList.toggle('hasfocus',laneFocus>=0);$$('[data-lane]').forEach(x=>x.classList.toggle('blur',Number(x.dataset.lane)!==laneFocus));connections();break
 case 'overview':overview=!overview;draw();break
 case 'find':browse('','all','',{scope:'window',includeAi:false});break
 case 'day':browse(v,'topics','',{scope:'window',includeAi:false});break
 case 'return':browse(dayFilter,drawerTab,query,{scope:searchScope,includeAi:searchIncludeAi,noFocus:true});break
 case 'tab':drawerTab=v;drawer();break
 case 'thread':await followMessage(v);break
 case 'source':openSource(v);break
 case 'add':pick(v);if(detail.open){detail.close();if(edit.open)rail()}break
 case 'clear':data.picks=[];save();tray();break
 case 'listen':await listen(v,b);break
 case 'place':place(v);break
 case 'toLane':{
  const src=all[activeKey],k=id()
  data.extra[k]=all[k]={...src,id:k,label:$('#myLabel').value.trim()||src.label,lane:+v}
  data.links[src.time.slice(0,10)+'_'+v]=k;focused=k;overview=false;save();leave();draw();break}
 case 'cutPaste':{
  const box=detail.querySelector('.context')
  const picked=box?selectionOffsetsIn(box):null
  if(!picked){notify('先在上方原文里拖选几句。');break}
  const src=all[v];if(!src)break
  const fullText=src.full||box.textContent||''
  let st=picked.start,ed=picked.end
  if(fullText.slice(st,ed)!==picked.text){
   const ix=fullText.indexOf(picked.text)
   if(ix<0){notify('未定位到选中句子，请重选。');break}
   st=ix;ed=ix+picked.text.length
  }
  const item=auto({...src,id:src.id+'S'+st+'-'+ed,k:src.id+'S'+st+'-'+ed,q:picked.text,full:fullText,slice:[st,ed],label:clipt(picked.text,14)})
  all[item.id]=item
  if(multiMode){toggleBoardSel(item);detail.close();notify('已加入多选')}
  else{detail.close();await pasteItems([item],{jump:false})}
  break}
 case 'manual':manual();break
 case 'note':{
  const txt=$('#mine')?.value?.trim()
  if(!txt)break
  const c=manualAdd(txt,$('#tag')?.value?.trim())
  aux.close()
  if(multiMode)toggleBoardSel(c)
  else await pasteItems([c],{jump:false})
  break}
 case 'noteDoc':{
  const txt=$('#mine')?.value?.trim()
  if(!txt)break
  const c=manualAdd(txt,$('#tag')?.value?.trim())
  pick(c.id);aux.close();if(modal.open)modal.close()
  break}
 case 'plan':plans();break
 case 'saveplan':data.plans=names.map((_,i)=>{const t=$('#idea'+i).value.trim();return t?{idea:t}:{doc:$('#want'+i).value||'s'+i}});save();modal.close();draw();break
 case 'resetplan':data.plans=[];save();modal.close();draw();break
 case 'idea':{const i=+v,d=createDraft(data.plans[i].idea);d.headline=d.title;data.plans[i]={doc:d.id};save();draw();writeView(d);break}
 case 'shelf':shelf();break
 case 'doc':enterOrder(data.docs.find(d=>d.id===v));break
 case 'compose':{const d=createDraft('',true);writeView(d);if(d.ids.length)generate();break}
 case 'composeBlank':{const d=createDraft('',false);writeView(d);break}
 case 'mode':{if(aux.open)aux.close();const startVoice=v==='video'&&!draft.voice&&draft.body&&!task;writeView(draft,v);if(startVoice)generate();break}
 case 'history':versions();break
 case 'version':version(+v);break
 case 'restore':{const s=draft.snapshots[v];snapshot(draft,'恢复旧版前');for(const k of ['title','body','hook','voice','ids'])draft[k]=Array.isArray(s[k])?[...s[k]]:s[k];save();aux.close();writeView(draft,mode);break}
 case 'drop':snapshot(draft,'移出素材前');draft.ids.splice(+v,1);save();rail();footer();break
 case 'up':case 'down':move(draft.ids,+v,+v+(a==='up'?-1:1));break
 case 'goMap':returnDraft=draft.id;edit.close();toDays();tray();break
 case 'backDoc':{const d=data.docs.find(d=>d.id===returnDraft);returnDraft='';writeView(d);if(data.picks.length)act('append');tray();break}
 case 'append':snapshot(draft,'加入新材料前');draft.ids=[...new Set([...draft.ids,...data.picks])];data.picks=[];save();rail();tray();footer();break
 case 'paste':{
  const box=$('#body'),txt=draft.ids.map(k=>{const c=all[k];return c?(c.by==='我'?'':'【'+c.by+'】')+c.q:''}).filter(Boolean).join('\n\n')
  box.setRangeText((box.value?'\n\n':'')+txt,box.selectionEnd,box.selectionEnd,'end');updateDraft();box.focus();break}
 case 'generate':await generate();break
 case 'cancel':task?.controller.abort();task=null;footer();break
 case 'prompt':prompter();break
 case 'scroll':scrollText();break
 case 'slow':speed=Math.max(10,speed-12);break
 case 'fast':speed=Math.min(160,speed+12);break
 case 'copy':{const t=[$('#title').value,$('#body').value].join('\n\n').trim();try{await navigator.clipboard.writeText(t);notify('已复制')}catch{$('#body').select();document.execCommand('copy');notify('已选中正文')}break}
 case 'more':aux.innerHTML=top('稿件')+'<div class="inside"><div class="tools">'+(draft.voice?btn('mode','查看旧口播','','','video'):'')+btn('fork','另存一版','copy','outline')+btn('download','导出文章','save','pale')+'</div></div>';show(aux);break
 case 'fork':{const d={...draft,id:id(),ids:[...draft.ids],snapshots:[],stamp:today,headline:'',title:(draft.title||'未命名')+' · 副本'};data.docs.unshift(d);save();aux.close();writeView(d,mode);break}
 case 'download':download(textOf(draft),(draft.title||'我的稿子')+'.txt');aux.close();break
 case 'method':aux.innerHTML=top('口播开头')+'<div class="inside"><div class="quiet">洞哥（dontbesilent） · 6 月 14 日线下课 · 〔00:00〕</div><div class="quote">“我觉得你可以把这个模糊的问题分解成三个具体的问题，然后把三个具体问题解决掉，提供一些解决方案给我们的观众。”</div><p>这版从一个大家会问的问题讲起，落到一个能当场试的办法。稿子是试写，传播效果还要看观众反馈。</p></div>';show(aux);break
 }}

document.addEventListener('click',e=>{
 const b=e.target.closest('[data-a]')
 if(b&&!b.disabled){act(b.dataset.a,b.dataset.v,b).catch(err=>{console.error(err);notify(err.message,true)})}
 else if(e.target.tagName==='DIALOG'){
  const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close()
 }
})
document.addEventListener('change',e=>{
 if(e.target.id==='togLines'){showLines=e.target.checked;connections()}
 if(e.target.id==='togSug'){showSuggestions=e.target.checked;draw()}
 if(e.target.id==='searchAi'){searchIncludeAi=e.target.checked;drawer()}
 if(e.target.id==='threadPasteAi'){threadIncludeAiForPaste=e.target.checked;if(modalView?.type==='thread'){modalView.scrollTop=getModalScroll();renderThreadModal()}}
})
document.addEventListener('input',e=>{
 if(e.target.id==='search'){query=e.target.value;if(query&&drawerTab==='topics')drawerTab='all';drawer()}
 if(e.target.id==='body'||e.target.id==='title')updateDraft()
 if(e.target.id.startsWith('want'))$('#idea'+e.target.id.slice(-1)).value=''
})
document.addEventListener('dragstart',e=>{const b=e.target.closest('[data-idx]');if(b){dragIndex=Number(b.dataset.idx);e.dataTransfer.setData('text/plain',b.dataset.idx);e.dataTransfer.effectAllowed='move'}})
document.addEventListener('dragover',e=>{const b=e.target.closest('[data-idx]');if(b&&dragIndex!=null){e.preventDefault();b.classList.add('drag')}})
document.addEventListener('dragleave',e=>e.target.closest('[data-idx]')?.classList.remove('drag'))
document.addEventListener('drop',e=>{const b=e.target.closest('[data-idx]');if(b&&dragIndex!=null){e.preventDefault();move(edit.open?draft.ids:data.picks,dragIndex,Number(b.dataset.idx))}})
document.addEventListener('dragend',()=>{dragIndex=null;$$('.drag').forEach(e=>e.classList.remove('drag'))})
for(const el of $$('dialog'))el.addEventListener('close',()=>{
 stopVoice()
 if(el===edit&&!el.open){flush();draw();window.paintChanged?.()}
 if(el===aux){scrolling=false;cancelAnimationFrame(raf);aux.className=''}
 if(el===modal&&!el.open){dayFilter='';modalView=null;returnToBoardFlag=false}
 if(el.contains(notice))document.body.append(notice)
 if(el.contains(selBar))renderSelBar()
 if(!el.open)el.replaceChildren()
 renderSelBar()
})

function toDays(opts={}){
 if(isTabletDesk)window.PaperDevice.penZone('')
 document.body.classList.remove('boardOn')
 if(opts.restore&&deskReturn){
  const r=deskReturn;deskReturn=null
  overview=r.overview
  const needRefetch=r.start&&r.start!==start
  if(r.start)start=r.start
  dayFilter=r.dayFilter||'';drawerTab=r.drawerTab||'topics';searchScope=r.searchScope||'window';searchIncludeAi=!!r.searchIncludeAi;query=r.query||''
  draw()
  const reopen=()=>{
   if(r.modalOpen&&r.modalView){
    if(r.modalView.type==='thread'){
     openThread({tid:r.modalView.tid},{loadFull:false,fullLoaded:!!r.modalView.fullLoaded,includeAi:!!r.modalView.includeAi,scrollTop:r.scrollTop||0,returnToBoard:false})
    }else if(r.modalView.type==='drawer'){
     browse(dayFilter,drawerTab,query,{scope:searchScope,includeAi:searchIncludeAi,scrollTop:r.scrollTop||0,noFocus:true})
    }
   }
   if(r.detailOpen&&r.detailKey&&all[r.detailKey])openSource(r.detailKey)
  }
  if(needRefetch)fetchRecent().then(()=>requestAnimationFrame(reopen))
  else requestAnimationFrame(reopen)
  return
 }
 if(isTabletDesk&&!modal.open)fetchRecent().then(()=>window.paintChanged?.())
 requestAnimationFrame(()=>{draw();connections();renderSelBar()})
}
function toBoard(opts={}){
 if(opts.saveDesk!==false&&(modal.open||detail.open))saveDeskSnapshot()
 leave()
 document.body.classList.add('boardOn')
 if(isTabletDesk)requestAnimationFrame(()=>window.refreshPen?.())
 if(opts.restoreBoardViewport)window.canvasBridge?.restoreReturnViewport?.()
 window.paintChanged?.()
}
function openThreadAt(payload){
 if(!payload?.tid)return
 if(isTabletDesk)window.PaperDevice.penZone('')
 leave()
 document.body.classList.remove('boardOn')
 returnToBoardFlag=true
 openThread({tid:payload.tid},{line:payload.line??null,role:payload.role||'user',slice:payload.slice||null,loadFull:true,returnToBoard:true})
}
window.workspace={
 api,ink,toDays,toBoard,notify,openSource,openThreadAt,shelf,listen,stopVoice,sourceKey,
 drafts:draftsApi,
 hasOpenDialog:()=>!!topDialog(),
 closeTopDialog:()=>{const d=topDialog();if(d){d.close();return true}if(returnToBoardFlag){returnToBoardFlag=false;toBoard({saveDesk:false,restoreBoardViewport:true});return true}return false},
 refresh:async()=>{await fetchRecent();window.paintChanged?.()},
 get:()=>({seed,fresh,all,data,today,start,theme,threadMeta}),
 formArticle:(materials,title='')=>{
  if(!materials.length)return
  const ids=materials.map(m=>{
   let k=m.id;if(!all[k]||m.dynamic){
    k=id();data.extra[k]=all[k]={id:k,by:m.by||'画板',time:m.time||today,src:'无限画板',q:m.q,full:m.q,art:m.art||'note',label:m.label}
   }return k
  })
  const d={id:id(),title,ids,stamp:today,body:'',voice:'',hook:'',headline:'',snapshots:[],source:'画板'}
  data.docs.unshift(d);save();writeView(d);generate()
 }
}
async function init(){
 const d=await api('open');({grid,today,rev,data}=d);seed=d.cards
 try{const p=JSON.parse(localStorage.getItem('pending'));if(p&&p.rev===rev){data=p.data;save()}}catch{}
 all={...seed,...data.extra};start=shift(today,-4)
 draw()
 window.deskReady=true;window.dispatchEvent(new Event('desk-ready'))
 await fetchRecent();window.paintChanged?.()
}
if(isTabletDesk){
 window.deskWorking=()=>!!(dirty||saving)
 setInterval(async()=>{
  if(!window.deskReady||document.hidden||scrolling||dirty||saving||document.querySelector('input:focus,textarea:focus,dialog[open],.sketch,.writePane textarea:focus,.writePane input:focus'))return
  try{
   const current=await api('open')
   if(current._cached||dirty||saving||document.querySelector('dialog[open]'))return
   if(current.rev>rev){rev=current.rev;data=current.data;Object.assign(all,data.extra);notifyDrafts()}
   if(today!==current.today){
    if(start===shift(today,-4))start=shift(current.today,-4)
    today=current.today
   }
   await fetchRecent();window.paintChanged?.()
  }catch{}
 },120000)
}
init().catch(e=>{console.error(e);$('#player').textContent=e.message})
})();
