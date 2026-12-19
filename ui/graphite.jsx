import React,{memo} from 'react'

// Stable fibres in paper coordinates. The pencil catches high fibres first.
// The inner mark and the dust at its edges share a height field.
let height
const stock=new Map()
const N=192
function paper(){
 if(height)return height
 const out=new Float32Array(N*N),grain=new Float32Array(N*N)
 let seed=17713
 const pick=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)/4294967296}
 for(let i=0;i<grain.length;i++)grain[i]=pick()
 const at=(x,y)=>grain[(y+N)%N*N+(x+N)%N]
 for(let y=0;y<N;y++)for(let x=0;x<N;x++){
  const fibre=(at(x-2,y+1)+at(x-1,y)+at(x+1,y)+at(x+2,y-1))*.25
  const mottling=at(x>>2,y>>2)
  out[y*N+x]=.59*at(x,y)+.26*fibre+.15*mottling
 }
 height=out
 return out
}
function texture(color,band){
 const key=color+':'+band
 if(stock.has(key))return stock.get(key)
 const field=paper(),c=document.createElement('canvas')
 c.width=c.height=N
 const ctx=c.getContext('2d'),img=ctx.createImageData(N,N),pix=img.data
 const rgb=parseInt(color.slice(1),16),level=[.665,.52,.445,.365][band]
 for(let i=0;i<field.length;i++){
  const j=i*4
  pix[j]=rgb>>16;pix[j+1]=(rgb>>8)&255;pix[j+2]=rgb&255
  pix[j+3]=255*Math.min(1,Math.max(0,.48+3.65*(field[i]-level)))
 }
 ctx.putImageData(img,0,0)
 const png=c.toDataURL()
 if(stock.size>=40)stock.delete(stock.keys().next().value)
 stock.set(key,png)
 return png
}
export function primePaper(color){
 for(let i=0;i<4;i++)texture(color,i)
}
const grades={
 hard:[.32,.64,.63,.45],pencil:[.27,.85,.76,.65],graphite:[.24,.90,.88,.78],
 soft:[.19,.94,1,.92],coal:[.20,.85,1.36,1]
}
const num=a=>Math.round(a*100)/100
export function contact(k,p,speed=0,slant=.6,flex=.5){
 const q0=Math.max(0,Math.min(1,(.28*p+.72*p*p*p)*(1-.19*speed)))
 const q=flex===.5?q0:Math.pow(q0,1.45-.9*flex)
 const [base,width]=grades[k]
 return (base+width*q)*(k==='hard'||k==='pencil'?1:1+(slant-.6)*.26)
}
// One shared set of grain images per drawing and pigment, not one per point.
export const Texture=memo(function Texture({id,color}){
 return <defs>{[0,1,2,3].map(i=><pattern key={i} id={id+i} patternUnits="userSpaceOnUse" patternTransform={i===0?"scale(.53)":"scale(.36)"} width={N} height={N}>
 <image href={texture(color,i)} width={N} height={N}/></pattern>)}</defs>
})
export const Graphite=memo(function Graphite({t,id}){
 const {kind,color,points:pts}=t, [, ,grain,black]=grades[kind]
 const flex=t.flex??.5,exp=1.45-.9*flex
 const size=t.width||3.1,soft=kind==='coal'||kind==='soft',groups=Array(16).fill('')
 const dots=Array(16).fill(''),fibres=Array(16).fill('')
 let pressure=pts[0][2]??.5,last=-1
 for(let i=0;i<pts.length;i++){
  const p=pts[i],a=pts[Math.max(0,i-1)],dx=p[0]-a[0],dy=p[1]-a[1],len=Math.hypot(dx,dy)
  pressure=.58*pressure+.42*(p[2]??.5)
  const speed=p[3]??Math.min(.8,len*.07)
  const direction=len?Math.abs(.84*dx+.54*dy)/len:.6
  const q0=Math.max(0,Math.min(1,(.28*pressure+.72*pressure**3)*(1-.19*speed)))
  const q=flex===.5?q0:Math.pow(q0,exp)
  const contactAngle=(soft||kind==='graphite')?(direction-.6)*.19:0
  let b=Math.min(15,Math.max(0,Math.round(15*(q+contactAngle*(.28+q)))))
  if(i&&Math.abs(b-last)===1&&Math.abs(q-last/15)<.054)b=last
  if(i===0&&pts.length>1)continue
  const x=p[0],y=p[1]
  if(b!==last)groups[b]+='M'+a[0]+' '+a[1]
  groups[b]+=len?'L'+x+' '+y:'l.01 0'
  // A broken edge on the trailing side, mapped to stroke length.
  if(soft&&len>.1&&i%3!==1){
   const shift=size*(.07+.37*q)*(i%2?1:-1)/len
   dots[b]+='M'+num(x+shift*dy)+' '+num(y-shift*dx)+'l'+num(-.46*dx)+' '+num(-.46*dy)
  }
  if(len>0&&kind!=='hard'){
   const side=(kind==='coal'?.27:.23)*size*(.19+.85*q)
   const offsetX=.88*side,offsetY=.48*side
   fibres[b]+='M'+num(a[0]+offsetX)+' '+num(a[1]+offsetY)+'L'+num(x+offsetX)+' '+num(y+offsetY)
  }
  last=b
 }
 return <g data-drawing={kind} data-medium="graphite" strokeLinecap="round" strokeLinejoin="round" fill="none">
 {groups.map((d,i)=>{
  if(!d)return null
  const q=i/15,[base,width]=grades[kind],w=Math.max(.58,size*(base+width*q))
  const deposit=black*(.17+.83*q), pattern=deposit<.32?1:deposit<.68?2:3
  const textureSize=grain*(soft?.91:.78)
  return <g key={i}>
   <path d={d} stroke={'url(#'+id+'0)'} opacity={.40+.38*deposit} strokeWidth={w*(soft?1.30:1.15)}/>
   <path d={d} stroke={'url(#'+id+pattern+')'} opacity={Math.min(.96,.36+.64*deposit)} strokeWidth={w}/>
   <path d={d} stroke={color} opacity={.06+deposit*.21} strokeWidth={w*(soft?.61:.74)}/>
   {fibres[i]&&<path d={fibres[i]} stroke={color} opacity={.09+deposit*.18} strokeWidth={Math.min(.58,.09*w)}/>}
   {dots[i]&&<path d={dots[i]} stroke={'url(#'+id+'1)'} opacity={.26+.32*q} strokeWidth={Math.max(.5,textureSize*w*.23)}/>}
  </g>
 })}
 </g>
})
