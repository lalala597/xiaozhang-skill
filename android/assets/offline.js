'use strict';
window.tabletMode=true
window.deskReady=true
window.workspace={
 ink,stopVoice(){},get(){return {start:'',fresh:[],seed:{},data:{extra:{}}}},
 async api(route,x){
  const device=window.PaperDevice
  const item=JSON.parse((device?device.load('board'):localStorage.getItem('sheet'))||'{"rev":0}')
  if(route==='canvas')return {...item,items:[]}
  if(route!=='canvas-save')throw Error('这项功能在电脑端使用')
  if(x.rev!==item.rev)return {conflict:true}
  const rev=item.rev+1,txt=JSON.stringify({rev,board:x.board})
  if(device){if(!device.keep('board',txt))throw Error('保存失败')}
  else localStorage.setItem('sheet',txt)
  return {rev}
 },
 notify(t){document.getElementById('notice').textContent=t;document.getElementById('notice').className='show err'}
}

window.deskAvailable=false
async function pullDesk(){
 if(!window.DeskLink||document.hidden)return
 try{
  const d=await window.fromDesk('open')
  const dt=new Date(d.today+'T12:00:00Z');dt.setUTCDate(dt.getUTCDate()-4)
  await Promise.all([window.fromDesk('recent',{start:dt.toISOString().slice(0,10)})])
  window.deskAvailable=true
 }catch{}
}
setTimeout(pullDesk,1800)
setInterval(pullDesk,180000)
