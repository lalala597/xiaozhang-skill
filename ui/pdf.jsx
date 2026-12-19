import React,{useState,useLayoutEffect,useRef,useEffect} from 'react'
import {Undo2,Redo2,ChevronLeft,ChevronRight,Minus,Plus,Maximize,ArrowLeft,PenLine} from 'lucide-react'
import {Dock,Surface,Marks,DrawExtras} from './pens.jsx'
const EMPTY_NODES=[],EMPTY_SET=new Set()
const storeKey=(id,page)=>'pdf-'+id+'-'+page
const read=k=>window.PaperDevice?.load(k)??localStorage.getItem(k)
function put(k,s){if(window.PaperDevice){if(!window.PaperDevice.keep(k,s))throw Error('not saved')}else localStorage.setItem(k,s)}
function lastPage(info){
 try{
  const p=Number(localStorage.getItem('pg-'+info.id))
  return Number.isSafeInteger(p)?Math.max(0,Math.min(info.pages-1,p)):0
 }catch{return 0}
}
export function PdfBoard({info,close,pen,setPen}){
 const box=useRef(null),trail=useRef(null)
 const [page,setPage]=useState(()=>lastPage(info))
 const [readError,setReadError]=useState(false),pending=useRef(null)
 const [size,measure]=useState(null),[loaded,loadedPage]=useState(false),[notice,note]=useState(''),[visible,tools]=useState(true)
 const [drawing,setDrawing]=useState([]),undo=useRef([]),redo=useRef([])
 const [pos,setPos]=useState({zoom:1,x:0,y:0}),view=useRef(pos)
 const here=storeKey(info.id,page)
 function move(v){view.current=v;setPos(v)}
 function fit(s=size){
  if(!s||!box.current)return
  let w=box.current.clientWidth,h=box.current.clientHeight
  let zoom=Math.min((w-18)/s.w,(h-16)/s.h)
  move({x:(w-zoom*s.w)*.5,y:(h-zoom*s.h)*.5,zoom})
 }
 function zoom(f){
  const rect=box.current.getBoundingClientRect(),v=view.current,newZ=Math.max(.1,Math.min(8,v.zoom*f)),x=rect.width/2,y=rect.height/2
  move({x:x-(x-v.x)*newZ/v.zoom,y:y-(y-v.y)*newZ/v.zoom,zoom:newZ})
 }
 function persist(){
  const item=pending.current
  if(!item)return true
  try{put(item.key,JSON.stringify(item.items));pending.current=null;note('已单独保存');return true}
  catch{note('批注未保存');return false}
 }
 function canLeave(){
  if(persist())return true
  if(!window.confirm('这页批注仍未保存。确定放弃未保存的改动并离开吗？'))return false
  pending.current=null
  return true
 }
 function go(next){
  if(next===page)return true
  if(!canLeave())return false
  setPage(next)
  return true
 }
 function save(items){
  if(readError)return
  setDrawing(items)
  pending.current={key:here,items}
  persist()
 }
 function add(t,del,patch){
  undo.current.push(drawing);if(undo.current.length>60)undo.current.shift();redo.current=[]
  let next=drawing
  if(del?.size)next=next.filter(x=>!del.has(x.k))
  if(patch?.size)next=next.map(x=>patch.get(x.k)||x)
  if(t)next=[...next,...(Array.isArray(t)?t:[t])]
  save(next)
 }
 function revert(flag){
  const [from,to]=flag?[redo,undo]:[undo,redo]
  if(!from.current.length)return
  to.current.push(drawing);save(from.current.pop())
 }
 useLayoutEffect(()=>{
  window.canClosePdf=canLeave
  return ()=>{if(window.canClosePdf===canLeave)delete window.canClosePdf}
 },[])
 useLayoutEffect(()=>{
  undo.current=[];redo.current=[];note('');loadedPage(false);measure(null);tools(true)
  try{
   const items=JSON.parse(read(here)||'[]')
   if(!Array.isArray(items)||!items.every(t=>typeof t?.color==='string'&&Array.isArray(t.points)&&t.points.every(p=>Array.isArray(p)&&p.length>=2&&p.every(Number.isFinite))))throw Error('invalid annotations')
   setDrawing(items);setReadError(false)
  }catch{setDrawing([]);setReadError(true)}
  // Page position is optional. Its storage quota is independent of the annotation file.
  try{localStorage.setItem('pg-'+info.id,String(page))}catch{}
 },[here])
 useEffect(()=>{const handler=()=>fit();window.addEventListener('resize',handler);return ()=>window.removeEventListener('resize',handler)},[size])
 const control=(label,Icon,fn,disabled=false)=><button aria-label={label} title={label} onClick={fn} disabled={disabled}><Icon size={20}/></button>
 return <section className="pdfPane">
  <div className="pdfHeader">{control('回画板',ArrowLeft,()=>{if(canLeave())close()})}
   {readError?<span role="alert">批注读取失败，本页只读</span>:pending.current?<button type="button" onClick={persist}>批注未保存，重试</button>:<small>{notice||'原书保留'}</small>}
   <div className="pdfTurn">{control('上一页',ChevronLeft,()=>go(page-1),page===0)}
    <input key={page} aria-label="页数" inputMode="numeric" defaultValue={page+1} onKeyDown={e=>{if(e.key==='Enter')e.target.blur()}} onBlur={e=>{let n=Math.trunc(Number(e.target.value));if(!(n>=1&&n<=info.pages&&go(n-1)))e.target.value=page+1}}/> / {info.pages}
    {control('下一页',ChevronRight,()=>go(page+1),page===info.pages-1)}</div>
   {control('缩小页面',Minus,()=>zoom(.82))}{control('放大页面',Plus,()=>zoom(1.22))}{control('完整页面',Maximize,()=>fit())}</div>
  <div className="pdfArea" ref={box}>
   {!loaded&&<div className="pdfLoading">{notice||'正在打开这页…'}</div>}
   <div className="pdfSheet" style={{width:size?.w||1,height:size?.h||1,visibility:loaded?'visible':'hidden',transform:'translate('+pos.x+'px,'+pos.y+'px) scale('+pos.zoom+')'}}>
    <img draggable={false} key={here} src={'/paper/'+info.id+'/'+page+'.png'} alt="" onError={()=>note('无法打开这页，原书未改动')} onLoad={e=>{
      const pic=e.target,s={w:900,h:900*pic.naturalHeight/pic.naturalWidth}
      measure(s);fit(s);loadedPage(true)
    }}/>
    <Marks nodes={EMPTY_NODES} items={drawing} hidden={EMPTY_SET}/>
   </div>
   {loaded&&!readError&&<Surface sheet={here} pen={pen} onInk={add} strokes={drawing} view={()=>view.current} setView={move} trail={trail} forPdf bounds={size}/>}
  </div>
  {visible&&!readError&&<DrawExtras pen={pen} setPen={setPen}/>}
  {!readError&&(visible?<Dock pdf pen={pen} setPen={setPen} undo={()=>revert(false)} redo={()=>revert(true)} canUndo={!!undo.current.length} canRedo={!!redo.current.length} finish={()=>tools(false)}/>:<button className="restorePen" title="展开画笔" onClick={()=>tools(true)}><PenLine size={20}/></button>)}
 </section>
}
