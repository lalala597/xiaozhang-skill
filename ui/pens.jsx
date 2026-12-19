import {Graphite,Texture,contact,primePaper} from './graphite.jsx'
import {snapStroke} from './shapes.js'
import {flushSync} from 'react-dom'
import React,{memo,useRef,useState,useLayoutEffect,useEffect} from 'react'
import {Undo2,Redo2,ArrowUpRight,Eraser,Lasso,Circle,Square,Type,Check,Plus,Minus,Slash,PenTool,StickyNote,SlidersHorizontal,Hand,Grid2x2,BookOpen,ChevronLeft,ChevronRight,Copy,Trash2,X} from 'lucide-react'

export const palette=[['石墨','#252729'],['朱红','#d43f34'],['橘黄','#e88619'],['嫩黄','#f1cb35'],['松绿','#168665'],['海蓝','#2266c1'],['紫藤','#8154b8'],['玫红','#d53d7d']]
const widths={hard:1.9,pencil:3.1,graphite:5.2,soft:9.3,coal:15,mono:3.2,steel:4.8,ink:7.5,color:5,chisel:8.5,dashed:3.6,high:21,line:3.2,arrow:4,eraser:20,select:2,lasso:2,circle:3.2,box:3.2}
const defaultFlex={mono:.08,steel:.38,ink:.62,color:.5,chisel:.35,dashed:0,high:0,hard:.5,pencil:.5,graphite:.5,soft:.5,coal:.5}
export const defaultPen={style:'color',shade:palette[0][1],size:1,flex:.5,autoShape:true,prefs:{}}
const round=v=>Math.round(v*10)/10
const round2=v=>Math.round(v*100)/100
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])

const leads={hard:['2H','硬铅'],pencil:['HB','铅笔'],graphite:['2B','素描'],soft:['6B','软铅'],coal:['炭笔','铺调子']}
const inks={mono:['单线','中性笔'],steel:['硬笔','钢笔'],ink:['软笔','墨笔']}
const marks={color:['圆头','彩笔'],chisel:['扁头','扁头'],dashed:['虚线','虚线']}
const inkTags={mono:'中性',steel:'钢笔',ink:'墨笔'}
const markTags={color:'彩笔',chisel:'扁头',dashed:'虚线'}
const isLead=k=>Object.hasOwn(leads,k)
const isInk=k=>Object.hasOwn(inks,k)
const isMark=k=>Object.hasOwn(marks,k)
const hasFlex=k=>isLead(k)||['mono','steel','ink','color','chisel'].includes(k)
const erases=k=>k==='lasso'||k==='eraser'||k==='tail'
const isTool=k=>erases(k)||k==='select'
const shapes=['line','circle','box']

function applyStyle(pen,nextStyle,extra={}){
 const curPrefs={...(pen.prefs||{})}
 if(pen.style&&Object.hasOwn(widths,pen.style)&&pen.style!=='select'){
  curPrefs[pen.style]={size:pen.size??1,flex:pen.flex??defaultFlex[pen.style]??.5}
 }
 const saved=curPrefs[nextStyle]
 const nextSize=saved?.size??1
 const nextFlex=saved?.flex??defaultFlex[nextStyle]??.5
 return {
  ...pen,
  ...extra,
  style:nextStyle,
  size:nextSize,
  flex:nextFlex,
  prefs:curPrefs,
  ...(isLead(nextStyle)?{lastLead:nextStyle}:{}),
  ...(isInk(nextStyle)?{lastInk:nextStyle}:{}),
  ...(isMark(nextStyle)?{lastMark:nextStyle}:{}),
  ...(!isTool(nextStyle)&&!shapes.includes(nextStyle)?{lastDraw:nextStyle}:{}),
 }
}
export function resetTool(pen){
 if(!isTool(pen.style))return pen
 const target=pen.lastDraw&&!isTool(pen.lastDraw)?pen.lastDraw:'color'
 return applyStyle(pen,target)
}

// A broad pressure range is compressed at the high end by the Wacom driver.
const tone=(p,flex=.5)=>{
 const q0=.18*p+.82*p**6
 return flex===.5?q0:Math.pow(Math.max(0,Math.min(1,q0)),1.45-.9*flex)
}
function flexWidth(base,span,q,flex=.5,minW=.14,maxW=2.6){
 const s=.2+1.6*flex,mid=base+span*.42
 return Math.max(minW,Math.min(maxW,mid+(base+span*q-mid)*s))
}
function diameter(k,p){
 if(k==='hard')return .32+1.1*p
 if(k==='coal')return .12+1.14*p
 if(k==='soft')return .14+1.49*p
 if(k==='ink')return .08+2.28*p
 if(k==='color')return .24+1.32*p
 if(k==='high')return 1
 return .18+1.62*p
}
function density(k,p){
 if(k==='hard')return .24+.49*p
 if(k==='coal')return .24+.74*p
 if(k==='soft')return .19+.79*p
 return .20+.73*p
}
// A small reproducible tile of graphite grains. SVG scales it with the drawing.
function granules(){
 let seed=7919,d=''
 const next=()=>((seed=Math.imul(seed,16807)>>>0)%10009)/10009
 for(let i=0;i<106;i++)d+='M'+round(12*next())+' '+round(12*next())+'l'+round(.23+.8*next())+' '+round(.1-next()*.62)
 return d
}
const graphiteTile=granules()
const LeadMark=memo(function LeadMark({t}){
 const id='grain'+React.useId().replace(/[^a-z0-9]/ig,''),pts=t.points,paths=Array(10).fill('')
 let start=0
 const size=t.width??4,grain=t.kind==='coal'?1.65:t.kind==='hard'?.6:1,flex=t.flex??.5
 function part(from,to){
  const u=pts[from];let d='M'+u[0]+' '+u[1]
  for(let j=from+1;j<=to;j++)d+='L'+pts[j][0]+' '+pts[j][1]
  if(from===to)d+='l0.01 0'
  return d
 }
 let last=0
 for(let i=0;i<pts.length;i++){
  const band=Math.min(9,Math.max(0,Math.floor(10*tone(pts[i][2]??.5,flex))))
  if(i&&last!==band){paths[last]+=part(start,i);start=i}
  last=band
 }
 paths[last]+=part(start,pts.length-1)
 return <g data-drawing={t.kind} strokeLinecap="round" strokeLinejoin="round" fill="none">
 <defs><pattern id={id} patternUnits="userSpaceOnUse" width="12" height="12" patternTransform={'scale('+grain+')'}>
 <path d={graphiteTile} stroke={t.color} strokeWidth={t.kind==='coal'?1.1:.82}/></pattern></defs>
 {paths.map((d,i)=>{
  if(!d)return null
  let p=(i+.45)/10,w=Math.max(.56,size*diameter(t.kind,p)),alpha=density(t.kind,p)
  return <g key={i}><path d={d} stroke={t.color} opacity={alpha*(t.kind==='coal'?.55:.74)} strokeWidth={w*.88}/>
   <path d={d} stroke={'url(#'+id+')'} strokeWidth={w*1.12} opacity={Math.min(1,.22+alpha*.88)}/></g>
 })}
 </g>
})

function nib(t,p,i,slant=.6){
 const width=t.width||3.7
 if(t.kind==='high'||t.kind==='arrow'||t.kind==='line'||t.kind==='dashed'||t.kind==='circle'||t.kind==='box'||!t.kind)return width
 const w=p[2]??.5,flex=t.flex??.5
 if(t.v>=4&&isLead(t.kind))return width*contact(t.kind,w,p[3]||0,slant,flex)
 if(t.v>=3){
  const q=tone(w,flex)
  if(t.kind==='mono')return width*flexWidth(.72,.48,q,flex,.55,1.45)
  if(t.kind==='steel'){
   const seg=i&&t.points.length>1?Math.min(14,dist(t.points[i-1],p)):0
   const speed=seg/14
   const edge=t.poly?1:Math.min(1,.52+i*.18,.38+(t.points.length-1-i)*.18)
   return width*flexWidth(.32,1.18,q,flex,.2,1.95)*(1-.18*speed)*edge
  }
  if(t.kind==='ink'){
   const base=width*flexWidth(.08,2.28,q,flex,.08,2.8)
   const edge=t.flex!==undefined&&!t.poly?Math.min(1,.48+i*.18,.34+(t.points.length-1-i)*.17):1
   return base*edge
  }
  if(t.kind==='color')return width*flexWidth(.24,1.32,q,flex,.18,2.2)
  if(t.kind==='chisel')return width*(.30+.92*slant)*flexWidth(.68,.56,q,flex,.45,1.45)
  return width*diameter(t.kind,q)
 }
 if(t.kind==='ink'){
  const motion=i&&t.points.length>2?Math.min(10,dist(t.points[i-1],p)):0
  const edge=Math.min(1,.46+i*.18,.32+(t.points.length-i-1)*.17)
  return width*(.25+1.46*w)*(1-motion*.026)*edge
 }
 if(t.v===2&&t.kind==='pencil')return width*(.15+2.10*w)
 if(t.v===2&&t.kind==='color')return width*(.22+1.8*w)
 if(t.kind==='pencil')return width*(.49+w*.96)
 return width*(.76+w*.47)
}
function inkPath(t){
 let pts=t.points
 if(pts.length<2||dist(pts[0],pts.at(-1))<.35&&pts.length===2){
  const [x,y]=pts[0],r=Math.max(.4,(t.width||3.7)/2)
  return {d:'M'+(x-r)+' '+y+'a'+r+' '+r+' 0 1 0 '+(r*2)+' 0a'+r+' '+r+' 0 1 0 '+(-r*2)+' 0',fill:true}
 }
 if(t.kind==='line'){
  const [x,y]=pts[0],[a,b]=pts.at(-1)
  return {d:'M'+round(x)+' '+round(y)+'L'+round(a)+' '+round(b)}
 }
 if(t.kind==='box'||t.kind==='circle'){
  const [x,y]=pts[0],[a,b]=pts.at(-1)
  if(t.kind==='box')return {d:'M'+x+' '+y+'H'+a+'V'+b+'H'+x+'Z'}
  const r=round(dist(pts[0],pts.at(-1)))
  return {d:'M'+round(x-r)+' '+y+'a'+r+' '+r+' 0 1 0 '+(2*r)+' 0a'+r+' '+r+' 0 1 0 '+(-2*r)+' 0Z'}
 }
 if(t.kind==='arrow'){
  let [x,y]=pts.at(-1),[a,b]=pts[0],ang=Math.atan2(y-b,x-a),size=Math.min((t.width||3)*3+8,dist(pts[0],pts.at(-1))*.44)
  const tip=o=>round(x-size*Math.cos(ang+o))+' '+round(y-size*Math.sin(ang+o))
  return {d:'M'+a+' '+b+'L'+x+' '+y+'M'+tip(-.52)+'L'+x+' '+y+' '+tip(.52)}
 }
 if(t.poly){
  return {d:'M'+pts.map(p=>round(p[0])+' '+round(p[1])).join('L')}
 }
 if(['ink','steel','chisel','mono'].includes(t.kind)||((t.kind==='color'||t.kind==='pencil')&&pts.some(a=>a[2]!==.5))){
  const a=[],b=[]
  let prevR=null
  for(let i=0;i<pts.length;i++){
   const p=pts[i],u=pts[Math.max(0,i-1)],v=pts[Math.min(pts.length-1,i+1)]
   let angle=Math.atan2(v[1]-u[1],v[0]-u[0])
   const slant=Math.abs(Math.cos(angle-Math.PI/4))
   const rawR=nib(t,p,i,slant)*.5
   const r=(t.kind==='chisel'||t.kind==='steel')&&prevR!==null?prevR*.35+rawR*.65:rawR
   prevR=r
   const dx=-Math.sin(angle)*r,dy=Math.cos(angle)*r
   a.push([p[0]+dx,p[1]+dy]);b.push([p[0]-dx,p[1]-dy])
  }
  return {d:curve([...a,...b.reverse(),a[0]])+'Z',fill:true}
 }
 return {d:curve(pts)}
}
function curve(ps){
 let d='M'+round(ps[0][0])+' '+round(ps[0][1])
 for(let i=1;i<ps.length-1;i++){
  let [x,y]=ps[i],b=ps[i+1]
  d+='Q'+round(x)+' '+round(y)+' '+round((x+b[0])/2)+' '+round((y+b[1])/2)
 }
 return d+'L'+round(ps.at(-1)[0])+' '+round(ps.at(-1)[1])
}
function appearance(t){
 let {d,fill}=inkPath(t),w=t.width||3.7
 const isDashed=t.kind==='dashed'||t.dash
 const flat=t.poly&&!['high','arrow','line','dashed','circle','box'].includes(t.kind)
 return {
  d,
  stroke:fill?'none':t.color,
  strokeWidth:flat?round(w*.78):w,
  fill:fill?t.color:'none',
  opacity:t.kind==='high'?.39:t.kind==='pencil'?.78:1,
  strokeLinecap:t.kind==='high'?'square':'round',
  strokeLinejoin:'round',
  ...(isDashed?{strokeDasharray:round(w*2.6)+' '+round(w*2.1)}:{})
 }
}
const Mark=memo(function Mark({line,paperId}){
 if(!line.points?.length)return null
 if(line.v>=4&&isLead(line.kind))return <Graphite t={line} id={paperId}/>
 if(line.v>=3&&isLead(line.kind))return <LeadMark t={line}/>
 const shape=appearance(line)
 if(line.kind==='pencil'&&line.points.length>1){
  const w=line.width||3
  return <g data-drawing="pencil">{[-1,0,1].map(i=><path key={i} {...shape} transform={'translate('+i*w*.13+','+i*w*.23+')'} strokeWidth={w*(i===0?.62:.33)} opacity={i===0?.72:.3} strokeDasharray={i===0?undefined:'2.7 0.6 0.8 1.15 4.3 0.75'}/>)}</g>
 }
 return <path data-drawing={line.kind||'old'} {...shape}/>
})
export const Marks=memo(function Marks({items,nodes,hidden}){
 const paper=React.useId().replace(/[^A-Za-z0-9]/g,'')
 const paperId=c=>'tooth'+paper+c.slice(1)
 const colors=new Set(items.filter(t=>t.v>=4&&isLead(t.kind)).map(t=>t.color))
 const book=new Map(nodes.map(n=>[n.id,n.position]))
 return <svg className="marks" width="1" height="1">{Array.from(colors,c=><Texture key={c} id={paperId(c)} color={c}/>)}{items.map(t=>{
  const p=t.owner&&book.get(t.owner)
  if(t.owner&&(!p||hidden.has(t.owner)))return null
  return <g key={t.k} data-line={t.k} transform={p?'translate('+p.x+' '+p.y+')':undefined}><Mark line={t} paperId={t.v>=4&&isLead(t.kind)?paperId(t.color):undefined}/></g>
 })}</svg>
})

function BrushMenu({items,pen,select,left=0}){
 const id='menu'+React.useId().replace(/[^a-z0-9]/ig,'')
 const pts=Array.from({length:25},(_,i)=>[6+i*2.3,15-3*Math.sin(i*.31),.38+.62*i/24])
 return <div className="gradeMenu rack" style={{left}}>
  {Object.entries(items).map(([k,[code,name]])=>{
   const stroke={v:isLead(k)?4:3,kind:k,color:pen.shade,width:Math.min(7.5,widths[k]*(pen.size||1)),flex:pen.style===k?pen.flex:(pen.prefs?.[k]?.flex??defaultFlex[k]??.5),points:pts}
   return <button key={k} type="button" className={pen.style===k?'selectedLead':''} title={code+' '+name} onClick={()=>select(k)}>
    <b>{code}</b>
    <svg width="68" height="29" viewBox="0 0 68 29">
     {isLead(k)?<><Texture id={id+k} color={pen.shade}/><Graphite id={id+k} t={stroke}/></>:<Mark line={stroke}/>}
    </svg>
    <span>{name}</span>
   </button>
  })}
 </div>
}

function ToolArt({kind,shade}){
 const id=React.useId().replace(/:/g,'')
 return <svg className="toolArt" width="30" height="54" viewBox="0 0 32 58" fill="none" aria-hidden="true">
 <defs><linearGradient id={id}><stop stopColor="#bcc2bd"/><stop offset=".31" stopColor="#fff"/><stop offset=".6" stopColor="#f7f7ef"/><stop offset="1" stopColor="#babeb7"/></linearGradient></defs>
 <g stroke="#424e48" strokeWidth=".8" strokeLinejoin="round">
 {kind==='pencil'?<>
  <path d="M8 23L16 1 24 23V62H8Z" fill="#ecc392"/><path d="M13 9L16 1L19 9Z" fill={shade}/><path d="M8 23l4-4 4 4 4-4 4 4v40H8Z" fill={shade}/><path d="M12 20v40h5V23" fill="white" stroke="none" opacity=".32"/>
 </>:kind==='mono'?<>
  <path d="M13 11L16 1L19 11L21 25H11Z" fill={'url(#'+id+')'}/><path d="M15 2v7" stroke={shade} strokeWidth="1.5"/><path d="M10 24H22L24 60H8Z" fill="#eef1eb"/><path d="M9 28H23V35H9Z" fill={shade}/><path d="M13 36v20" stroke={shade} opacity=".45" strokeWidth="1.2"/>
 </>:kind==='steel'||kind==='ink'?<>
  <path d="M16 1L25 18 21 28H11L7 18Z" fill={'url(#'+id+')'}/><path d="M16 2v12" strokeWidth="1.4"/><circle cx="16" cy="15" r="1.7" fill="#243535"/><path fill={kind==='steel'?'#3e4c46':'#26322d'} d="M6 27H26V60H6Z"/><path d="M6 29h20v6H6Z" fill={shade}/><path d="M10 36v21" stroke="white" opacity=".4"/>
 </>:kind==='chisel'?<>
  <path d="M10 13V6L22 1V13Z" fill={shade}/><path d="M8 12H24L27 25V60H5V25Z" fill={'url(#'+id+')'}/><path d="M5 25H27V36H5Z" fill={shade}/>
 </>:kind==='high'?<>
  <path fill={shade} d="M9 18V8L23 2V18Z"/><path d="M7 15H25L28 23V60H4V23Z" fill={'url(#'+id+')'}/><path d="M4 25H28V38H4Z" fill={shade}/>
 </>:<>
  <path d="M12 14V6Q16 -2 20 6V14Z" fill={shade}/><path d="M11 11H21L25 24V60H7V24Z" fill={'url(#'+id+')'}/><path d="M7 23H25V31H7Z" fill={shade}/>
  {kind==='dashed'&&<path d="M9 41h4M15 41h4M21 41h3" stroke="#fff" strokeWidth="1.8" strokeLinecap="round"/>}
 </>}
 </g></svg>
}

export function DrawExtras({pen,setPen,text,sticky}){
 const toggleShape=k=>{
  if(pen.style===k){
   const back=pen.previous&&!shapes.includes(pen.previous)&&!isTool(pen.previous)?pen.previous:(pen.lastDraw||'color')
   setPen(applyStyle(pen,back))
  }else{
   const prev=!shapes.includes(pen.style)&&!isTool(pen.style)?pen.style:(pen.previous||pen.lastDraw||'color')
   setPen({...pen,style:k,previous:prev})
  }
 }
 return <div className="drawExtra rack">
  {[[Slash,'line','直线'],[Circle,'circle','画圆'],[Square,'box','画框']].map(([I,k,label])=><button key={k} type="button" title={label} aria-label={label} className={pen.style===k?'pressed':''} onClick={()=>toggleShape(k)}><I size={19}/><span>{label}</span></button>)}
  {text&&<button type="button" title="打字" aria-label="打字" onClick={text}><Type size={19}/><span>打字</span></button>}
  {sticky&&<button type="button" title="贴便签" aria-label="贴便签" onClick={sticky}><StickyNote size={19}/><span>便签</span></button>}
 </div>
}

export function Dock({pen,setPen,finish,undo,redo,canUndo,canRedo,plain,setPlain,addNote,pdf=false}) {
 const [picker,setPicker]=useState(false),[menu,setMenu]=useState(null)
 useEffect(()=>{
  if(!isLead(pen.style))return
  const preload=()=>primePaper(pen.shade)
  if(window.requestIdleCallback){
   const id=window.requestIdleCallback(preload)
   return ()=>window.cancelIdleCallback(id)
  }
  const id=setTimeout(preload,45)
  return ()=>clearTimeout(id)
 },[pen.style,pen.shade])
 useEffect(()=>{
  if(!menu&&!picker)return
  const off=e=>{if(!e.target.closest('.drawDock')){setMenu(null);setPicker(false)}}
  document.addEventListener('pointerdown',off,true)
  return ()=>document.removeEventListener('pointerdown',off,true)
 },[menu,picker])
 const patchPrefs=p=>{
  const next={...pen,...p},s=next.style
  if(s&&Object.hasOwn(widths,s)&&s!=='select'){
   next.prefs={...(pen.prefs||{}),[s]:{size:next.size??1,flex:next.flex??defaultFlex[s]??.5}}
  }
  setPen(next)
 }
 const pickGroup=(grp,items,fallback,keepOpen)=>{
  const active=Object.hasOwn(items,pen.style)
  if(!active)setPen(applyStyle(pen,fallback))
  setMenu(menu===grp?null:grp)
  if(!keepOpen)setPicker(false)
 }
 const btn=(key,label,art,act,active=false,disabled=false)=><button key={key} disabled={disabled} type="button" aria-label={label} title={label} className={'brushBtn '+(active?'current':'')} onClick={act}>{art}</button>
 const activeInk=isInk(pen.style)?pen.style:(pen.lastInk||'steel')
 const activeMark=isMark(pen.style)?pen.style:(pen.lastMark||'color')
 const leadSel=isLead(pen.style),inkSel=isInk(pen.style),markSel=isMark(pen.style)
 const curFlex=pen.flex??defaultFlex[pen.style]??.5
 const flexWord=curFlex<.3?'硬':curFlex>.7?'软':'中'
 return <div className={'drawDock'+(pdf?' forPdf':'')}>
  <div className="penRack rack">
   <div className="nibs">
    {btn('pencil','铅笔',<>
     <ToolArt kind="pencil" shade={leadSel?pen.shade:'#515551'}/>
     <span className="leadTag">{leadSel?leads[pen.style][0]:'素描'}⌃</span>
    </>,()=>pickGroup('lead',leads,pen.lastLead||'graphite'),leadSel)}
    {btn('inkGroup','钢笔',<>
     <ToolArt kind={activeInk} shade={inkSel?pen.shade:'#172324'}/>
     <span className="leadTag">{inkTags[activeInk]}⌃</span>
    </>,()=>pickGroup('ink',inks,activeInk),inkSel)}
    {btn('markGroup','彩笔',<>
     <ToolArt kind={activeMark} shade={markSel?pen.shade:'#448ac9'}/>
     <span className="leadTag">{markTags[activeMark]}⌃</span>
    </>,()=>pickGroup('mark',marks,activeMark),markSel)}
    {btn('high','荧光笔',<ToolArt kind="high" shade={pen.style==='high'?pen.shade:'#f2c23c'}/>,()=>{setMenu(null);setPicker(false);setPen(applyStyle(pen,'high',pen.shade===palette[0][1]?{shade:'#f1cb35'}:{}))},pen.style==='high')}
    {btn('arrow','箭头',<ArrowUpRight size={24}/>,()=>{setMenu(null);setPicker(false);setPen(applyStyle(pen,'arrow'))},pen.style==='arrow')}
    {btn('eraser','橡皮擦',<Eraser size={21}/>,()=>{setMenu(null);setPicker(false);setPen(applyStyle(pen,'eraser'))},pen.style==='eraser')}
    {btn('select','套索',<span className="loopTool"><Lasso size={19}/><span>套索</span></span>,()=>{setMenu(null);setPicker(false);setPen(applyStyle(pen,'select'))},pen.style==='select')}
   </div>
   <div className="shadeBox">{palette.map(([name,c])=><button key={c} type="button" className={'paintDot '+(pen.shade===c?'chosenShade':'')} title={name} aria-label={name} style={{background:c}} onClick={()=>{const next=isTool(pen.style)?resetTool(pen):pen;patchPrefs({...next,shade:c});setPicker(false);setMenu(null)}}/>)}</div>
   {btn('more','粗细和颜色',<div className="sized" style={{background:pen.shade,width:Math.min(26,4+pen.size*(widths[pen.style]||4)),height:Math.min(26,4+pen.size*(widths[pen.style]||4))}}/>,()=>{setPicker(!picker);setMenu(null)},picker)}
   <i/>{!pdf&&btn('paper',plain?'点阵纸':'素纸',<Grid2x2 size={19}/>,()=>setPlain(!plain),plain)}
   {addNote&&btn('card','贴手写便签',<StickyNote size={20}/>,addNote)}
   {btn('undo','撤回一笔',<Undo2 size={20}/>,undo,false,!canUndo)}
   {btn('redo','重画一笔',<Redo2 size={20}/>,redo,false,!canRedo)}
   {btn('done','完成绘制',<Check size={22}/>,finish,true)}
  </div>
  {menu==='lead'&&<BrushMenu items={leads} pen={pen} left={0} select={style=>{setPen(applyStyle(pen,style));setMenu(null)}}/>}
  {menu==='ink'&&<BrushMenu items={inks} pen={pen} left={36} select={style=>{setPen(applyStyle(pen,style));setMenu(null)}}/>}
  {menu==='mark'&&<BrushMenu items={marks} pen={pen} left={76} select={style=>{setPen(applyStyle(pen,style));setMenu(null)}}/>}
  {picker&&<div className="inkPrefs rack">
   <div className="inkPrefRow">
    <input type="color" aria-label="自选颜色" value={pen.shade} onChange={e=>patchPrefs({shade:e.target.value})}/>
    <span>细</span><input type="range" aria-label="笔画粗细" min=".3" step=".05" max="3" value={pen.size} onChange={e=>patchPrefs({size:+e.target.value})}/><span>粗</span>
   </div>
   {hasFlex(pen.style)&&<div className="inkPrefRow">
    <span className="inkPrefTag">硬</span>
    <input type="range" aria-label="笔尖软硬" min="0" step=".02" max="1" value={curFlex} onChange={e=>patchPrefs({flex:+e.target.value})}/>
    <span>软 · {flexWord}</span>
   </div>}
   <div className="inkPrefRow">
    <button type="button" className={'inkPrefToggle'+(pen.autoShape!==false?' on':'')} aria-pressed={pen.autoShape!==false} onClick={()=>patchPrefs({autoShape:pen.autoShape===false})}>
     停顿自动规整：{pen.autoShape!==false?'开':'关'}
    </button>
   </div>
  </div>}
 </div>
}

function sampleStrokePoints(s,dx,dy){
 const pts=s.points||[]
 if(!pts.length)return []
 if(s.kind==='circle'&&pts.length>=2){
  const cx=pts[0][0]+dx,cy=pts[0][1]+dy,r=dist(pts[0],pts.at(-1))
  return Array.from({length:8},(_,i)=>{const a=i*Math.PI/4;return [cx+r*Math.cos(a),cy+r*Math.sin(a)]})
 }
 if(s.kind==='box'&&pts.length>=2){
  const ax=pts[0][0]+dx,ay=pts[0][1]+dy,bx=pts.at(-1)[0]+dx,by=pts.at(-1)[1]+dy
  const mx=(ax+bx)/2,my=(ay+by)/2
  return [[ax,ay],[mx,ay],[bx,ay],[bx,my],[bx,by],[mx,by],[ax,by],[ax,my],[mx,my]]
 }
 const out=[],step=Math.max(1,Math.floor(pts.length/24))
 for(let i=0;i<pts.length;i+=step)out.push([pts[i][0]+dx,pts[i][1]+dy])
 return out
}

function findEnclosed(rawPoly,lines,nodes,hidden,zoom,ratio=.6){
 const picked=new Set(),poly=[],anchors=new Map(nodes.map(n=>[n.id,n.position]))
 let loX=Infinity,loY=Infinity,hiX=-Infinity,hiY=-Infinity,area=0
 for(const p of rawPoly){
  if(poly.length&&dist(p,poly.at(-1))*zoom<2)continue
  poly.push(p)
  loX=Math.min(loX,p[0]);hiX=Math.max(hiX,p[0]);loY=Math.min(loY,p[1]);hiY=Math.max(hiY,p[1])
 }
 if(poly.length<5)return picked
 for(let i=0;i<poly.length;i++){
  const a=poly[i],b=poly[(i+1)%poly.length]
  area+=a[0]*b[1]-a[1]*b[0]
 }
 const span=Math.max(hiX-loX,hiY-loY)
 const loop=Math.abs(area)*zoom*zoom>90&&dist(poly[0],poly.at(-1))<Math.max(13/zoom,span*.37)
 if(!loop)return picked
 function inside(x,y){
  let yes=false
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
   const a=poly[i],b=poly[j]
   if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])yes=!yes
  }
  return yes
 }
 for(const s of lines){
  if(hidden.has(s.owner)||!s.points?.length)continue
  const at=anchors.get(s.owner),dx=at?.x||0,dy=at?.y||0
  const samples=sampleStrokePoints(s,dx,dy)
  if(!samples.length)continue
  let c=0
  for(const [x,y] of samples)if(x>=loX&&x<=hiX&&y>=loY&&y<=hiY&&inside(x,y))c++
  if(c/samples.length>=ratio)picked.add(s.k)
 }
 return picked
}

// A loop removes enclosed strokes, never the underlying card or PDF page.
function eraseMarks(t,lines,nodes,hidden,zoom){
 if(t.kind==='lasso')return findEnclosed(t.points,lines,nodes,hidden,zoom,.8)
 const removed=new Set(),poly=[],anchors=new Map(nodes.map(n=>[n.id,n.position]))
 for(const p of t.points){
  if(poly.length&&dist(p,poly.at(-1))*zoom<2)continue
  poly.push(p)
 }
 if(!poly.length)return removed
 for(const s of lines){
  if(hidden.has(s.owner)||!s.points.length)continue
  const at=anchors.get(s.owner),dx=at?.x||0,dy=at?.y||0
  const r=(t.kind==='tail'?10:t.width*.62)/zoom
  let prev=poly[0]
  for(const p of poly){
   const count=Math.max(1,Math.ceil(dist(prev,p)/r))
   for(let j=1;j<=count;j++){
    const x=prev[0]+(p[0]-prev[0])*j/count,y=prev[1]+(p[1]-prev[1])*j/count
    if(hit(s,x-dx,y-dy,r)){removed.add(s.k);break}
   }
   if(removed.has(s.k))break
   prev=p
  }
 }
 return removed
}

function hit(t,x,y,r){
 let points=t.points
 const lim=r+(t.width||3.7)/2
 if(t.kind==='circle')return Math.abs(dist(points[0],[x,y])-dist(points[0],points.at(-1)))<=lim
 if(t.kind==='box'){const a=points[0],b=points.at(-1);points=[a,[a[0],b[1]],b,[b[0],a[1]],a]}
 for(let i=0;i<points.length;i++){
  const [x0,y0]=points[Math.max(i-1,0)],dx=points[i][0]-x0,dy=points[i][1]-y0
  const f=Math.max(0,Math.min(1,((x-x0)*dx+(y-y0)*dy)/(dx*dx+dy*dy||1)))
  if((x-x0-dx*f)**2+(y-y0-dy*f)**2 <=lim*lim)return true
 }
 return false
}

function strokeBbox(s,anchors){
 const pts=s.points||[],at=s.owner?anchors.get(s.owner):null,ox=at?.x||0,oy=at?.y||0
 let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity
 if(s.kind==='circle'&&pts.length>=2){
  const cx=pts[0][0]+ox,cy=pts[0][1]+oy,r=dist(pts[0],pts.at(-1))
  minX=cx-r;maxX=cx+r;minY=cy-r;maxY=cy+r
 }else{
  for(const p of pts){minX=Math.min(minX,p[0]+ox);minY=Math.min(minY,p[1]+oy);maxX=Math.max(maxX,p[0]+ox);maxY=Math.max(maxY,p[1]+oy)}
 }
 const pad=Math.max(4,(s.width||4)*.5)
 return {minX:minX-pad,minY:minY-pad,maxX:maxX+pad,maxY:maxY+pad}
}

function unionBbox(ids,byId,anchors){
 let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity
 for(const id of ids){
  const s=byId.get(id)
  if(!s)continue
  const b=strokeBbox(s,anchors)
  minX=Math.min(minX,b.minX);minY=Math.min(minY,b.minY);maxX=Math.max(maxX,b.maxX);maxY=Math.max(maxY,b.maxY)
 }
 return Number.isFinite(minX)?{minX,minY,maxX,maxY}:null
}

export function Surface({pen,onInk,strokes,view,setView,nodes=[],hidden=new Set(),trail,forPdf=false,bounds=null,sheet="board",active=true}){
 const elem=useRef(null),pointers=useRef(new Map()),block=useRef(0),touchStart=useRef(),cursor=useRef(),buf=useRef(null)
 const [picked,setPicked]=useState(null),[,bumpCam]=useState(0)
 const pickedRef=useRef(null),lassoBoxRef=useRef(null),lassoBarRef=useRef(null)
 pickedRef.current=picked
 const vp=()=>view()
 const inspect=e=>({x:e.clientX-elem.current.getBoundingClientRect().left,y:e.clientY-elem.current.getBoundingClientRect().top})
 const gesture=()=>{
  const a=Array.from(pointers.current.values())
  if(a.length<1)return
  let u=a[0],v=a[1]||u
  return {x:(u.x+v.x)/2,y:(u.y+v.y)/2,d:Math.max(1,Math.hypot(u.x-v.x,u.y-v.y))}
 }
 function zoom(x,y,f,base=vp(),cx=x,cy=y){
  const zoom=Math.max(forPdf?.04:.055,Math.min(forPdf?8:4,base.zoom*f))
  setView({x:x-(cx-base.x)*zoom/base.zoom,y:y-(cy-base.y)*zoom/base.zoom,zoom})
 }
 useEffect(()=>{
  const el=elem.current
  const wheel=e=>{e.preventDefault();if(trail.current)return
   const p=inspect(e),{view:vFn,setView:sv}=live.current
   if((!e.ctrlKey&&!e.metaKey)&&(Math.abs(e.deltaX)>.1||Math.abs(e.deltaY)<18)){
    const v=vFn();sv({...v,x:v.x-e.deltaX,y:v.y-e.deltaY})
   }else zoom(p.x,p.y,Math.exp(-Math.min(130,Math.max(-130,e.deltaY))*.004))
  }
  el.addEventListener('wheel',wheel,{passive:false})
  return ()=>el.removeEventListener('wheel',wheel)
 },[forPdf])

 // Keep .lassoBox / .lassoBar aligned when camera pans/zooms or strokes change (e.g. Undo).
 useEffect(()=>{
  if(!picked)return
  if(pen.style!=='select'||!active){setPicked(null);return}
  const byId=new Map(strokes.map(s=>[s.k,s]))
  const nextIds=picked.ids.filter(id=>byId.has(id))
  if(nextIds.length!==picked.ids.length||!nextIds.length){setPicked(null);return}
  const anchors=new Map(nodes.filter(n=>!hidden.has(n.id)).map(n=>[n.id,n.position]))
  const nextBox=unionBbox(nextIds,byId,anchors)
  if(!nextBox){setPicked(null);return}
  const b=picked.bbox
  if(Math.abs(nextBox.minX-b.minX)>.5||Math.abs(nextBox.minY-b.minY)>.5||Math.abs(nextBox.maxX-b.maxX)>.5||Math.abs(nextBox.maxY-b.maxY)>.5){
   setPicked({ids:nextIds,bbox:nextBox})
  }
 },[strokes,nodes,hidden,pen.style,active,sheet])

 useEffect(()=>{if(!active||pen.style!=='select')setPicked(null)},[active,pen.style,sheet])

 useEffect(()=>{
  if(!picked)return
  const el=elem.current,root=el?.closest(forPdf?'.pdfPane':'.canvasApp')
  const viewport=root?.querySelector(forPdf?'.pdfSheet':'.react-flow__viewport')
  let raf=0
  const ping=()=>{if(!raf)raf=requestAnimationFrame(()=>{raf=0;bumpCam(n=>n+1)})}
  const mo=viewport?new MutationObserver(ping):null
  if(mo&&viewport)mo.observe(viewport,{attributes:true,attributeFilter:['style']})
  const ro=el?new ResizeObserver(ping):null
  if(ro&&el)ro.observe(el)
  return ()=>{cancelAnimationFrame(raf);mo?.disconnect();ro?.disconnect()}
 },[!!picked,forPdf])

 useEffect(()=>{
  if(!picked)return
  const onKey=e=>{
   if(e.target.closest?.('input,textarea,select,[contenteditable]'))return
   if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();setPicked(null);return}
   if(['Delete','Backspace'].includes(e.key)){
    e.preventDefault();e.stopImmediatePropagation()
    const delSet=new Set(pickedRef.current?.ids||[])
    setPicked(null)
    if(delSet.size)flushSync(()=>live.current.onInk(null,delSet))
   }
  }
  window.addEventListener('keydown',onKey,true)
  return ()=>window.removeEventListener('keydown',onKey,true)
 },[!!picked])

 // For the tablet only. Publish screen geometry, then receive completed strokes.
 const nativeState=useRef({spec:null}),live=useRef()
 live.current={pen,active,strokes,nodes,hidden,bounds,onInk,view,setView}
 useLayoutEffect(()=>{
  const d=window.PaperDevice
  if(!d?.penZone)return
  const el=elem.current,root=el.closest(forPdf?'.pdfPane':'.canvasApp'),cache=nativeState.current
  let frame=0,debounce=0
  function publish(){
   const {active,pen,view,bounds}=live.current
   let spec=''
   if(active&&!['arrow','line','box','circle','select'].includes(pen.style)&&el.isConnected&&document.body.classList.contains('boardOn')&&!document.querySelector('dialog[open]')){
    const rect=el.getBoundingClientRect(),v=view()
    const ox=rect.left+v.x,oy=rect.top+v.y
    let paper=[rect.left,rect.top,rect.right,rect.bottom]
    if(bounds)paper=[Math.max(rect.left,ox),Math.max(rect.top,oy),Math.min(rect.right,ox+bounds.w*v.zoom),Math.min(rect.bottom,oy+bounds.h*v.zoom)]
    const masks=Array.from(root.querySelectorAll('.rack,.restorePen,.boardMenu,.drawDock,.rightPanel,.lassoBar')).map(a=>a.getBoundingClientRect()).filter(b=>b.width&&b.height&&b.top<rect.bottom&&b.bottom>rect.top).map(b=>[b.left-2,b.top-2,b.right+2,b.bottom+2])
    spec=JSON.stringify({id:sheet,kind:pen.style,color:pen.shade,width:round(widths[pen.style]*pen.size),flex:round2(pen.flex??defaultFlex[pen.style]??.5),viewport:window.innerWidth,zoom:v.zoom,ox,oy,paper,masks})
   }
   if(cache.spec!==spec){cache.spec=spec;d.penZone(spec)}
  }
  function schedule(){clearTimeout(debounce);debounce=setTimeout(()=>{debounce=0;if(!frame)frame=requestAnimationFrame(()=>{frame=0;publish()})},80)}
  window.refreshPen=()=>{cache.spec=null;schedule()}
  window.commitPen=(id,kind,color,width,scale,ox,oy,zoom,raw,stride=3,flex=.5,held=false)=>{
   if(id!==sheet||!raw.length)return false
   const {nodes,hidden,strokes,onInk,pen}=live.current
   pointers.current.clear()
   block.current=performance.now()+180
   const t={v:isLead(kind)?4:3,k:crypto.randomUUID(),kind,color,width,...(hasFlex(kind)?{flex:round2(flex)}:{}),points:[]}
   let sx=0,sy=0
   if(!forPdf&&!erases(kind)&&nodes.length){
    const x=raw[0]/scale,y=raw[1]/scale
    const card=Array.from(root.querySelectorAll('.sticky[data-note]')).reverse().find(a=>{const r=a.getBoundingClientRect();return r.left<=x&&x<=r.right&&r.top<=y&&y<=r.bottom})
    const n=card&&nodes.find(a=>a.id===card.dataset.note&&!hidden.has(a.id))
    if(n){t.owner=n.id;sx=n.position.x;sy=n.position.y}
   }
   for(let i=0;i<raw.length;i+=stride){
    let x=round((raw[i]/scale-ox)/zoom-sx),y=round((raw[i+1]/scale-oy)/zoom-sy)
    const last=t.points.at(-1)
    if(last&&last[0]===x&&last[1]===y)continue
    t.points.push(stride===4?[x,y,raw[i+2]/4095,raw[i+3]/255]:[x,y,raw[i+2]/4095])
   }
   if(erases(kind)){
    const gone=eraseMarks(t,strokes,nodes,hidden,zoom)
    if(gone.size)flushSync(()=>onInk(null,gone))
   }else{
    if(held&&pen.autoShape!==false){
     const snapped=snapStroke(t,zoom)
     if(snapped)Object.assign(t,snapped)
    }
    flushSync(()=>onInk(t,null))
   }
   return true
  }
  cache.publish=publish
  const resized=new ResizeObserver(schedule);resized.observe(el)
  const moved=new MutationObserver(schedule)
  const viewport=root.querySelector(forPdf?'.pdfSheet':'.react-flow__viewport')
  if(viewport)moved.observe(viewport,{attributes:true,attributeFilter:['style']})
  moved.observe(document.body,{attributes:true,attributeFilter:['class']})
  for(const dialog of document.querySelectorAll('dialog'))moved.observe(dialog,{attributes:true,attributeFilter:['open']})
  const dock=root.querySelector('.drawDock')
  if(dock)moved.observe(dock,{childList:true,subtree:true})
  window.addEventListener('resize',schedule)
  publish()
  return ()=>{
   delete window.commitPen;delete window.refreshPen;cache.spec=null;cache.publish=null
   clearTimeout(debounce);resized.disconnect();moved.disconnect();cancelAnimationFrame(frame);window.removeEventListener('resize',schedule)
   d.penZone('')
  }
 },[sheet])
 useLayoutEffect(()=>{nativeState.current.publish?.()},[pen.style,pen.shade,pen.size,pen.flex,active,sheet,bounds])

 function cancelDrag(s){
  for(const item of s.domItems||[]){
   if(!item.el)continue
   if(item.orig)item.el.setAttribute('transform',item.orig)
   else item.el.removeAttribute('transform')
  }
  if(lassoBoxRef.current)lassoBoxRef.current.style.transform=''
  if(lassoBarRef.current)lassoBarRef.current.style.transform=''
 }

 function begin(e){
  const el=elem.current,curPicked=pickedRef.current
  // 1) Dragging an active lasso selection inside its bounding box (mouse, stylus, or 1-finger touch)
  if(pen.style==='select'&&curPicked&&pointers.current.size===0&&!trail.current&&(e.button===0||e.pointerType==='touch')){
   const v=vp(),a=inspect(e),wx=(a.x-v.x)/v.zoom,wy=(a.y-v.y)/v.zoom,pad=10/v.zoom,b=curPicked.bbox
   if(wx>=b.minX-pad&&wx<=b.maxX+pad&&wy>=b.minY-pad&&wy<=b.maxY+pad){
    e.preventDefault();e.stopPropagation()
    el.setPointerCapture(e.pointerId)
    const root=el.closest(forPdf?'.pdfPane':'.canvasApp')||document
    const anchors=new Map(nodes.filter(n=>!hidden.has(n.id)).map(n=>[n.id,n.position]))
    const byId=new Map(strokes.map(s=>[s.k,s]))
    const domItems=curPicked.ids.map(id=>{
     const st=byId.get(id),g=root.querySelector('[data-line="'+CSS.escape(id)+'"]'),pos=st?.owner?anchors.get(st.owner):null
     return {id,el:g,ox:pos?.x||0,oy:pos?.y||0,orig:g?.getAttribute('transform')||''}
    })
    trail.current={mode:'drag-picked',id:e.pointerId,touch:e.pointerType==='touch',v,r:el.getBoundingClientRect(),startWx:wx,startWy:wy,dx:0,dy:0,ids:curPicked.ids,bbox:curPicked.bbox,anchors,domItems}
    if(e.pointerType==='touch')pointers.current.set(e.pointerId,a)
    return
   }
  }
  // If a second finger touches down while dragging with 1 finger, smoothly hand off to pinch-zoom.
  if(e.pointerType==='touch'&&trail.current?.mode==='drag-picked'&&trail.current.touch){
   cancelDrag(trail.current)
   trail.current=null
   pointers.current.set(e.pointerId,inspect(e))
   touchStart.current={...gesture(),vp:vp()}
   return
  }
  if(e.pointerType==='touch'||e.button===1||e.button===2){
   if(trail.current||performance.now()<block.current||e.width>56||e.height>56)return
   el.setPointerCapture(e.pointerId)
   pointers.current.set(e.pointerId,inspect(e));touchStart.current={...gesture(),vp:vp()};return
  }
  if(trail.current||e.button!==0&&e.button!==5)return
  e.preventDefault();e.stopPropagation()
  if(pen.style==='select'&&curPicked)setPicked(null)
  el.setPointerCapture(e.pointerId);pointers.current.clear()
  const startHint=el.parentNode.querySelector('.penHint');if(startHint)startHint.classList.add('hidden')
  const v=vp(),r=el.getBoundingClientRect(),canvas=buf.current,scale=Math.min(window.devicePixelRatio||1,2.5)
  if(canvas.width!==Math.ceil(r.width*scale)||canvas.height!==Math.ceil(r.height*scale)){canvas.width=Math.ceil(r.width*scale);canvas.height=Math.ceil(r.height*scale)}
  const ctx=canvas.getContext('2d')
  ctx.setTransform(scale,0,0,scale,0,0);ctx.setLineDash([]);ctx.clearRect(0,0,r.width,r.height)
  const kind=e.button===5||e.buttons===32?'tail':pen.style
  const dashFlag=['line','circle','box'].includes(kind)&&pen.previous==='dashed'
  const flexVal=hasFlex(kind)?round2(pen.flex??defaultFlex[kind]??.5):undefined
  const t={v:isLead(kind)?4:3,k:crypto.randomUUID(),kind,color:pen.shade,width:round((widths[kind]||20)*pen.size),...(flexVal!==undefined?{flex:flexVal}:{}),...(dashFlag?{dash:true}:{}),points:[]}
  const anchors=new Map(nodes.filter(n=>!hidden.has(n.id)).map(n=>[n.id,n.position]))
  const a=inspect(e)
  const state={mode:'draw',v,r,ctx,t,id:e.pointerId,stylus:e.pointerType==='pen',removed:new Set,anchors,holdX:a.x,holdY:a.y,holdSince:performance.now(),downX:a.x,downY:a.y}
  if(bounds){
   let x=(a.x-v.x)/v.zoom,y=(a.y-v.y)/v.zoom
   if(x<0||y<0||x>bounds.w||y>bounds.h)return
   ctx.save();ctx.beginPath();ctx.rect(v.x,v.y,bounds.w*v.zoom,bounds.h*v.zoom);ctx.clip()
  }
  if(!forPdf&&!erases(kind)&&kind!=='select'){
   const card=Array.from(document.querySelectorAll('#canvasRoot .sticky[data-note]')).reverse().find(el=>{const b=el.getBoundingClientRect();return b.left<=e.clientX&&e.clientX<=b.right&&b.top<=e.clientY&&e.clientY<=b.bottom})
   if(card&&anchors.has(card.dataset.note))t.owner=card.dataset.note
  }
  trail.current=state
  sample(e,state,true)
 }
 function sample(e,s,trackHold=true){
  const {v,r,ctx,t}=s
  const x=e.clientX-r.left,y=e.clientY-r.top,wx=round((x-v.x)/v.zoom),wy=round((y-v.y)/v.zoom)
  if(trackHold&&Math.hypot(x-s.holdX,y-s.holdY)>5.5){
   s.holdX=x;s.holdY=y;s.holdSince=performance.now()
  }
  const force=e.pointerType==='pen'&&e.pressure>0?Math.max(.001,Math.round(e.pressure*4095)/4095):.5
  const p=[wx,wy,force],prev=t.points.at(-1)
  if(isLead(t.kind)){
   const dt=Math.max(1,e.timeStamp-(s.lastTime||e.timeStamp))
   s.lastTime=e.timeStamp
   p.push(prev?Math.round(255*(.65*(prev[3]||0)+.35*Math.min(1,dist(prev,p)*v.zoom/(1.85*dt))))/255:0)
  }
  if(prev&&dist(p,prev)*v.zoom<.62)return
  if(t.kind==='eraser'){
   const a=s.last||p,steps=Math.max(1,Math.ceil(dist(a,p)*v.zoom/7))
   for(let j=1;j<=steps;j++){
    let xx=a[0]+(wx-a[0])*j/steps,yy=a[1]+(wy-a[1])*j/steps
    for(let u of strokes){
     if(s.removed.has(u.k)||hidden.has(u.owner))continue
     let pos=s.anchors.get(u.owner)
     if(hit(u,xx-(pos?.x||0),yy-(pos?.y||0),t.width*.62/v.zoom)){
      s.removed.add(u.k)
      const el=document.querySelector('[data-line="'+CSS.escape(u.k)+'"]')
      if(el)el.style.opacity='0'
     }
    }
   }
   s.last=p
   return
  }
  if(t.kind==='tail'||t.kind==='lasso'||t.kind==='select'){
   if(prev){ctx.strokeStyle=t.kind==='select'?'#146655':'#40594e';ctx.setLineDash([4,3]);ctx.lineWidth=1.6;ctx.beginPath();ctx.moveTo(v.x+prev[0]*v.zoom,v.y+prev[1]*v.zoom);ctx.lineTo(x,y);ctx.stroke()}
   t.points.push(p);return
  }
  if(['arrow','line','circle','box'].includes(t.kind)&&t.points.length===2)t.points.pop()
  t.points.push(p)
  const X=q=>v.x+q[0]*v.zoom,Y=q=>v.y+q[1]*v.zoom
  if(['arrow','line','high','circle','box','dashed'].includes(t.kind)){
   ctx.clearRect(0,0,r.width,r.height);ctx.save();ctx.translate(v.x,v.y);ctx.scale(v.zoom,v.zoom)
   const a=appearance(t);ctx.fillStyle=ctx.strokeStyle=t.color;ctx.globalAlpha=a.opacity;ctx.lineWidth=a.strokeWidth;ctx.lineCap=a.strokeLinecap;ctx.lineJoin='round'
   if(a.strokeDasharray)ctx.setLineDash([round(t.width*2.6),round(t.width*2.1)]);else ctx.setLineDash([])
   const path=new Path2D(a.d);if(a.fill!=='none')ctx.fill(path);else ctx.stroke(path);ctx.restore();return
  }
  ctx.setLineDash([])
  ctx.strokeStyle=ctx.fillStyle=t.color;ctx.globalAlpha=isLead(t.kind)?density(t.kind,tone(force,t.flex??.5)):1
  const u=t.points.at(-2),slant=u?Math.abs(Math.cos(Math.atan2(p[1]-u[1],p[0]-u[0])-Math.PI/4)):.6
  ctx.lineWidth=Math.max(.5,nib(t,p,Math.max(0,t.points.length-1),slant)*v.zoom);ctx.lineCap='round'
  ctx.beginPath()
  if(prev){ctx.moveTo(X(prev),Y(prev));ctx.lineTo(x,y);ctx.stroke()}
  else{ctx.arc(x,y,ctx.lineWidth/2,0,2*Math.PI);ctx.fill()}
 }
 function move(e){
  const s=trail.current
  if(e.pointerType==='pen'&&e.buttons===0&&!s){block.current=performance.now()+100;pointers.current.clear()}
  if(cursor.current&&(pen.style==='eraser'||s?.t?.kind==='eraser')){const p=inspect(e);cursor.current.style.transform='translate('+p.x+'px,'+p.y+'px)'}
  if(s?.mode==='drag-picked'&&e.pointerId===s.id){
   const a=inspect(e),wx=(a.x-s.v.x)/s.v.zoom,wy=(a.y-s.v.y)/s.v.zoom
   s.dx=wx-s.startWx;s.dy=wy-s.startWy
   for(const item of s.domItems)if(item.el)item.el.setAttribute('transform','translate('+(item.ox+s.dx)+' '+(item.oy+s.dy)+')')
   if(lassoBoxRef.current)lassoBoxRef.current.style.transform='translate('+(s.dx*s.v.zoom)+'px,'+(s.dy*s.v.zoom)+'px)'
   if(lassoBarRef.current)lassoBarRef.current.style.transform='translate('+(s.dx*s.v.zoom)+'px,'+(s.dy*s.v.zoom)+'px)'
   return
  }
  if(!s||e.pointerId!==s.id){
   if(!pointers.current.has(e.pointerId)||s)return
   pointers.current.set(e.pointerId,inspect(e));const a=gesture(),b=touchStart.current
   if(b)zoom(a.x,a.y,a.d/b.d,b.vp,b.x,b.y)
   return
  }
  const seq=e.nativeEvent.getCoalescedEvents?.()
  if(seq?.length)for(let q of seq)sample(q,s,true)
  else sample(e,s,true)
 }
 function end(e){
  const s=trail.current
  if(s?.mode==='drag-picked'&&e.pointerId===s.id){
   trail.current=null
   pointers.current.delete(e.pointerId)
   if(s.touch)block.current=performance.now()+180
   cancelDrag(s)
   const dx=s.dx,dy=s.dy
   if(e.type==='pointerup'&&Math.hypot(dx,dy)*s.v.zoom>=1.5){
    const byId=new Map(strokes.map(st=>[st.k,st])),patchMap=new Map()
    const cardEls=forPdf?[]:Array.from(document.querySelectorAll('#canvasRoot .sticky[data-note]')).reverse().map(el=>({id:el.dataset.note,rect:el.getBoundingClientRect()}))
    for(const id of s.ids){
     const st=byId.get(id)
     if(!st)continue
     const oldPos=(st.owner&&s.anchors.get(st.owner))||{x:0,y:0}
     const b=strokeBbox(st,s.anchors)
     const cx=(b.minX+b.maxX)/2+dx,cy=(b.minY+b.maxY)/2+dy
     let newOwner
     if(!forPdf){
      const sx=s.r.left+s.v.x+cx*s.v.zoom,sy=s.r.top+s.v.y+cy*s.v.zoom
      const hitCard=cardEls.find(c=>c.rect.left<=sx&&sx<=c.rect.right&&c.rect.top<=sy&&sy<=c.rect.bottom&&s.anchors.has(c.id))
      if(hitCard)newOwner=hitCard.id
     }
     const newPos=(newOwner&&s.anchors.get(newOwner))||{x:0,y:0}
     const nextPts=st.points.map(p=>[round(p[0]+oldPos.x+dx-newPos.x),round(p[1]+oldPos.y+dy-newPos.y),...p.slice(2)])
     const updated={...st,points:nextPts}
     if(newOwner)updated.owner=newOwner
     else delete updated.owner
     patchMap.set(id,updated)
    }
    if(patchMap.size){
     flushSync(()=>onInk(null,null,patchMap))
     setPicked({ids:s.ids,bbox:{minX:s.bbox.minX+dx,minY:s.bbox.minY+dy,maxX:s.bbox.maxX+dx,maxY:s.bbox.maxY+dy}})
    }
   }
   return
  }
  if(pointers.current.delete(e.pointerId)){touchStart.current={...gesture(),vp:vp()};return}
  if(!s||e.pointerId!==s.id)return
  if(s.stylus)block.current=performance.now()+250
  if(e.type==='pointerup'&&s.t.kind!=='eraser'){
   const last=s.t.points.at(-1)
   sample({...e,clientX:e.clientX,clientY:e.clientY,pointerType:e.pointerType,pressure:last?.[2]||.5},s,false)
  }
  trail.current=null
  let t=s.t
  if(['line','circle','box'].includes(t.kind)&&t.points.length<2){if(bounds)s.ctx.restore();s.ctx.clearRect(0,0,s.r.width,s.r.height);return}
  if(t.kind==='select'){
   if(e.type==='pointerup'){
    let lenPx=0
    for(let i=1;i<t.points.length;i++)lenPx+=dist(t.points[i-1],t.points[i])*s.v.zoom
    let matched
    if(lenPx<8){
     const a=inspect(e),wx=(a.x-s.v.x)/s.v.zoom,wy=(a.y-s.v.y)/s.v.zoom
     const top=[...strokes].reverse().find(st=>{
      if(hidden.has(st.owner)||!st.points?.length)return false
      const pos=st.owner?s.anchors.get(st.owner):null
      return hit(st,wx-(pos?.x||0),wy-(pos?.y||0),10/s.v.zoom)
     })
     matched=top?new Set([top.k]):new Set()
    }else{
     matched=findEnclosed(t.points,strokes,nodes,hidden,s.v.zoom,.6)
    }
    if(matched.size){
     const byId=new Map(strokes.map(st=>[st.k,st]))
     const ids=strokes.filter(st=>matched.has(st.k)).map(st=>st.k)
     const bbox=unionBbox(ids,byId,s.anchors)
     setPicked(bbox?{ids,bbox}:null)
    }else setPicked(null)
   }
  }else if(t.kind==='eraser'){
   if(s.removed.size)onInk(null,s.removed)
  }else if(erases(t.kind)){
   if(e.type==='pointerup'){
    const gone=eraseMarks(t,strokes,nodes,hidden,s.v.zoom)
    if(gone.size)onInk(null,gone)
   }
  }else if(t.points.length){
   const held=e.type==='pointerup'&&(performance.now()-s.holdSince)>=420&&t.points.length>=5&&pen.autoShape!==false
   if(held){
    const snapped=snapStroke(t,s.v.zoom)
    if(snapped)t=snapped
   }
   const offset=s.anchors.get(t.owner)
   if(offset)t.points=t.points.map(([x,y,...f])=>[round(x-offset.x),round(y-offset.y),...f])
   onInk(t,null)
  }
  if(bounds)s.ctx.restore();s.ctx.setLineDash([]);s.ctx.clearRect(0,0,s.r.width,s.r.height)
 }

 const recolorPicked=color=>{
  const cur=pickedRef.current;if(!cur)return
  const byId=new Map(strokes.map(s=>[s.k,s])),patchMap=new Map()
  for(const id of cur.ids){const s=byId.get(id);if(s)patchMap.set(id,{...s,color})}
  if(patchMap.size)flushSync(()=>onInk(null,null,patchMap))
 }
 const duplicatePicked=()=>{
  const cur=pickedRef.current;if(!cur)return
  const v=vp(),shift=round(18/v.zoom),byId=new Map(strokes.map(s=>[s.k,s])),clones=[]
  for(const id of cur.ids){
   const s=byId.get(id);if(!s)continue
   clones.push({...s,k:crypto.randomUUID(),points:s.points.map(([x,y,...rest])=>[round(x+shift),round(y+shift),...rest])})
  }
  if(clones.length){
   flushSync(()=>onInk(clones,null))
   setPicked({ids:clones.map(c=>c.k),bbox:{minX:cur.bbox.minX+shift,minY:cur.bbox.minY+shift,maxX:cur.bbox.maxX+shift,maxY:cur.bbox.maxY+shift}})
  }
 }
 const deletePicked=()=>{
  const cur=pickedRef.current;if(!cur)return
  setPicked(null)
  flushSync(()=>onInk(null,new Set(cur.ids)))
 }

 let boxRect=null,barPos=null
 if(picked&&elem.current){
  const v=vp(),ew=elem.current.clientWidth,eh=elem.current.clientHeight
  const lx=v.x+picked.bbox.minX*v.zoom,ly=v.y+picked.bbox.minY*v.zoom
  const lw=Math.max(16,(picked.bbox.maxX-picked.bbox.minX)*v.zoom),lh=Math.max(16,(picked.bbox.maxY-picked.bbox.minY)*v.zoom)
  boxRect={left:lx,top:ly,width:lw,height:lh}
  const barW=Math.min(390,Math.max(260,ew-16)),bx=Math.max(8,Math.min(ew-barW-8,lx+lw/2-barW/2))
  const by=ly>68?ly-52:Math.min(eh-130,ly+lh+10)
  barPos={left:bx,top:Math.max(8,by)}
 }

 return <div className={'sketch '+(pen.style==='eraser'?'rub':'')} ref={elem} onContextMenu={e=>e.preventDefault()} onPointerDown={begin} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}>
  <canvas ref={buf} className="inkPreview"/><span ref={cursor} className="rubCircle" style={{width:pen.size*24,height:pen.size*24}}/>
  {boxRect&&<div ref={lassoBoxRef} className="lassoBox" style={boxRect}/>}
  {barPos&&<div ref={lassoBarRef} className="lassoBar rack" style={barPos} onPointerDown={e=>e.stopPropagation()} onPointerUp={e=>e.stopPropagation()}>
   <span className="lassoCount">已选 {picked.ids.length}</span>
   <div className="lassoDots">{palette.map(([name,c])=><button key={c} type="button" className="lassoDot" title={name} aria-label={'改为'+name} style={{background:c}} onClick={()=>recolorPicked(c)}/>)}</div>
   <input type="color" className="lassoColor" aria-label="所选改色" value={strokes.find(s=>s.k===picked.ids[0])?.color||pen.shade} onChange={e=>recolorPicked(e.target.value)}/>
   <button type="button" className="lassoAct" title="复制" aria-label="复制所选" onClick={duplicatePicked}><Copy size={15}/></button>
   <button type="button" className="lassoAct danger" title="删除" aria-label="删除所选" onClick={deletePicked}><Trash2 size={15}/></button>
   <button type="button" className="lassoAct" title="取消选择" aria-label="取消选择" onClick={()=>setPicked(null)}><X size={15}/></button>
  </div>}
 </div>
}
