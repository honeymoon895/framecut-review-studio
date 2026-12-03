'use strict';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const native=window.framecutDesktop || window.webkit?.messageHandlers?.studio;
const call=(action,args={})=>native.postMessage({action,...args});
const clone=o=>JSON.parse(JSON.stringify(o));
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad=n=>String(n).padStart(2,'0');
const clock=t=>pad(Math.floor(t/60))+':'+pad(Math.floor(t%60));
const form=(label,control)=>'<label class="field">'+label+control+'</label>';
const btn=(action,label,cls='',data='')=>'<button class="'+cls+'" data-action="'+action+'" '+data+'>'+label+'</button>';
const iconPaths={sliders:'M4 7h9m4 0h3M4 17h3m4 0h9M13 4v6M8 14v6',terminal:'m4 6 5 5-5 5m7 1h8',folder:'M3 6h7l2 2h9v11H3z',chevron:'m7 10 5 5 5-5',plus:'M12 4v16M4 12h16',spark:'m12 3 2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4z',monitor:'M3 4h18v13H3zM8 21h8m-4-4v4',expand:'M4 9V4h5m6 0h5v5m0 6v5h-5M4 15v5h5',prev:'M5 5v14m13-14-9 7 9 7z',next:'M19 5v14M6 5l9 7-9 7z',volume:'M3 10h4l5-5v14l-5-5H3zm12-2q5 4 0 8m3-11q7 7 0 14',focus:'M3 9V4h5m8 0h5v5m0 6v5h-5M8 20H3v-5m5-7h8v8H8z',film:'M3 5h18v14H3zM7 5v14m10-14v14M3 9h4m-4 6h4m10-6h4m-4 6h4',split:'M3 12h6q3 0 5-4l2-3h5m-12 7q3 0 5 4l2 3h5',list:'M8 6h13M8 12h13M8 18h13M3 6h1m-1 6h1m-1 6h1',check:'m4 12 5 5L20 6',upload:'M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5',drive:'M4 5h16l2 13H2zM3 14h18m-4 2h2'};
$$('[data-icon]').forEach(el=>{el.className='i';el.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+iconPaths[el.dataset.icon]+'"/></svg>'});
let state=clone(window.SAMPLE),p,v,cursor=0,tab='brief',region=null,drawing=false,stamp=0,busy=false,timer,ideas=null,audition=false;
const video=$('#player'),dlg=$('#dialog');
function localRead(){try{return JSON.parse(localStorage.getItem('framecut-demo-v1'))||clone(window.SAMPLE)}catch{return clone(window.SAMPLE)}}
function demoChange(q){
 const st=clone(state),p=st.project,v=p.versions.at(-1),id=()=>Math.random().toString(36).slice(2);
 switch(q.op){
 case 'cut':p.versions.push({number:v.number+1,id:id(),label:q.label,time:Date.now()/1000,clips:clone(q.clips),evidence:q.evidence||[]});p.reviewed=[];p.approved=null;break;
 case 'note':p.notes.push({id:id(),...q,asset:v.clips.find(c=>c.id===q.clip).asset,version:v.id,done:false});p.approved=null;break;
 case 'resolve':{const n=p.notes.find(n=>n.id===q.id);n.done=!n.done;p.approved=null;break}
 case 'review':p.reviewed=p.reviewed.includes(q.id)?p.reviewed.filter(x=>x!==q.id):[...p.reviewed,q.id];p.approved=null;break;
 case 'requirement':p.requirements.push({id:id(),text:q.text});p.approved=null;break;
 case 'pref':{const rules=st.prefs[p.account]||[];st.prefs[p.account]=q.remove?rules.filter(x=>x!==q.text):[...new Set([...rules,q.text])];break}
 case 'account':p.account=q.name;st.prefs[q.name]??=[];break;
 case 'prepareDemo':{
  if(p.approved!==v.id)throw Error('请先审核通过。');
  p.deliveries??=[];
  for(const item of q.items){
   const found=p.deliveries.find(t=>t.cut===v.id&&t.account===item.account&&t.platform===item.platform);
   if(found)Object.assign(found,item);
   else p.deliveries.push({...item,id:id(),version:v.number,cut:v.id,state:'ready'});
  }
  break;
 }
 case 'approve':p.approved=v.id;break;
 default:throw Error('请打开 Framecut 桌面版使用此功能。')
 }
 st.rev++;try{localStorage.setItem('framecut-demo-v1',JSON.stringify(st))}catch{toast('当前浏览器仅在本次打开期间保留改动。')}return st;
}
function asset(c){
 const a=p.assets.find(a=>a.id===c?.asset);
 if(!a||!window.bundledMedia)return a;
 return {...a,src:window.bundledMedia[a.src]||a.src,poster:window.bundledMedia[a.poster]||a.poster};
}
const latest=()=>p.versions.at(-1),len=c=>c.end-c.start,total=()=>v.clips.reduce((s,c)=>s+len(c),0);
const offset=(i,ver=v)=>ver.clips.slice(0,i).reduce((s,c)=>s+len(c),0);
function toast(msg){const el=$('#toast');(dlg.open?dlg:document.body).append(el);el.textContent=msg;el.style.display='block';clearTimeout(timer);timer=setTimeout(()=>el.style.display='none',4800)}
function modal(title,html){video.pause();$('#dialogTitle').textContent=title;$('#dialogBody').innerHTML=html;if(!dlg.open)dlg.showModal()}
function close(){dlg.close();document.body.append($('#toast'));$('#toast').style.display='none';$$('#dialogBody video').forEach(x=>x.pause());}
function desktop(){modal('打开桌面版','<p>启动 Framecut 桌面版，即可导入自己的视频、调用本机 Codex、导出 MP4 或连接发布账号。</p>');}
function applyState(st){
 const previous=p?.id, oldVersion=v?.id,oldId=v?.clips[cursor]?.id;
 state=st;p=st.project;v=latest();
 if(previous!==p.id){cursor=0;region=null;tab='brief'}
 else if(oldVersion!==v.id){cursor=Math.max(0,v.clips.findIndex(c=>c.id===oldId));region=null}
 render();
 if(previous!==p.id||oldVersion!==v.id)select(cursor);
}
async function change(op,args={}){
 const result=native?await call('change',{...args,op,rev:state.rev}):demoChange({...args,op});applyState(result);return result;
}
function render(){
 $('#title').textContent=p.title;$('#meta').innerHTML='<b>剪辑版 V'+pad(v.number)+'</b><em>·</em>'+v.clips.length+' 个镜头<em>·</em>'+total().toFixed(1)+' 秒';
 $('#badge').textContent=p.approved===v.id?'已定稿':'待审片';$('#approve').disabled=!v.clips.length||p.approved===v.id;
 $('#shotsCount').textContent=pad(v.clips.length);$('#total').textContent=clock(total());$('#scrub').max=total()||1;
 $('#shots').innerHTML=v.clips.map((c,i)=>'<button class="shot '+(i===cursor?'active':'')+'" data-action="shot" data-i="'+i+'"><div class="thumb"><img src="'+esc(asset(c).poster)+'" alt=""><span>'+len(c).toFixed(1)+'s</span></div><div class="shotlabel"><span class="index">'+pad(i+1)+'</span>'+esc(asset(c).title)+'</div></button>').join('')||'<div class="empty">导入素材，开始第一版剪辑。</div>';
 $('#stageEmpty').style.display=v.clips.length?'none':'grid';$('#storage').textContent=native?'工程自动保存在本机':'浏览器样片体验';
 $$('[data-tab]').forEach(b=>{b.classList.toggle('active',b.dataset.tab===tab);if(b.dataset.tab==='notes')b.textContent='批注'+(p.notes.length?' '+p.notes.length:'')});
 inspect();
}
function inspect(){
 const el=$('#inspector');
 if(tab==='brief'){
  el.innerHTML='<div class="between"><span class="small">已核对 '+p.reviewed.length+' / '+p.requirements.length+'</span>'+btn('newreq','＋ 添加要求','link')+'</div>'+p.requirements.map(r=>{
   const evidence=v.evidence.find(e=>e.requirement===r.id),i=v.clips.findIndex(c=>c.id===evidence?.clip),c=v.clips[i],done=p.reviewed.includes(r.id);
   return '<article class="reviewcard"><div class="reqline">'+btn('review',done?'✓':'','tick '+(done?'checked':''),'data-id="'+esc(r.id)+'" aria-label="切换核对状态" aria-pressed="'+done+'"')+'<span>'+esc(r.text)+'</span></div>'+(c?'<button class="proof" data-action="proof" data-i="'+i+'"><span class="pic"><img src="'+esc(asset(c).poster)+'"><time>'+clock(offset(i))+'</time></span>'+esc(evidence.reason)+'</button>':'<small>等待关联镜头</small>')+'</article>'}).join('');
 }else if(tab==='notes'){
  el.innerHTML='<div class="between"><span class="small">待处理 '+p.notes.filter(n=>!n.done).length+' 条</span>'+btn('notext','＋ 当前帧批注','link')+'</div>'+([...p.notes].reverse().map(n=>'<article class="note '+(n.done?'done':'')+'"><div class="between"><small>V'+nVersion(n)+' · 素材 '+clock(n.at)+(n.rect?' · 区域批注':'')+'</small>'+btn('resolve',n.done?'重新打开':'标记完成','link','data-id="'+esc(n.id)+'"')+'</div><p class="wrap">'+esc(n.text)+'</p><div class="row">'+btn('locate','定位画面','link','data-id="'+esc(n.id)+'"')+btn('savepref','记为账号偏好','link','data-id="'+esc(n.id)+'"')+'</div></article>').join('')||'<div class="empty">播放到要修改的位置，点击「圈选批注」，在画面上框出位置并写下意见。</div>');
 }else{
  el.innerHTML='<div class="small">保存每次剪辑，可对比或恢复旧版。</div>'+[...p.versions].reverse().map(ver=>'<article class="ver"><div class="between"><strong>V'+pad(ver.number)+'</strong><small>'+ver.clips.length+' 个镜头</small></div><p class="wrap">'+esc(ver.label)+'</p><div class="row">'+(ver.number>1?btn('diff','查看改动','link','data-i="'+(ver.number-1)+'"'):'')+(ver.id!==v.id&&ver.clips.length?btn('restore','恢复为新版本','link','data-i="'+(ver.number-1)+'"'):'')+'</div></article>').join('')
 }
}
const nVersion=n=>pad(p.versions.find(ver=>ver.id===n.version)?.number||1);
function select(i,play=false,seek=null){
 audition=false;video.pause();drawing=false;$('#stage').classList.remove('circling');drawRect(null);
 if(!v.clips.length){video.removeAttribute('src');video.load();$('#subtitle').textContent='';progress();return}
 cursor=Math.max(0,Math.min(i,v.clips.length-1));const c=v.clips[cursor],a=asset(c);
 video.poster=a.poster;video.volume=c.volume;video.dataset.cid=c.id;
 const pos=seek??c.start;
 const ready=()=>{video.currentTime=Math.min(Math.max(c.start,pos),c.end-.01);progress();if(play)video.play().catch(e=>toast(e.message))};
 video.onloadedmetadata=null;
 if(video.getAttribute('src')!==a.src){video.onloadedmetadata=ready;video.src=a.src;video.load()}
 else if(video.readyState>=1)ready();else video.onloadedmetadata=ready;
 $('#subtitle').textContent=c.caption||'';$('#subtitle').style.top=((c.captionY??.82)*100)+'%';$$('.shot').forEach((b,j)=>b.classList.toggle('active',cursor===j));progress();
}
function progress(){const c=v?.clips[cursor];const t=c?offset(cursor)+Math.min(len(c),Math.max(0,(video.currentTime||0)-c.start)):0;$('#now').textContent=clock(t);$('#scrub').value=t;$('#scrub').style.setProperty('--progress',100*t/(total()||1)+'%')}
function nextShot(){if(audition){video.pause();audition=false;return}if(cursor+1<v.clips.length)select(cursor+1,true);else {video.pause();progress()}}
video.ontimeupdate=()=>{if(!v)return;progress();const c=v.clips[cursor];if(c&&!video.paused&&video.currentTime>=c.end-.025)nextShot()};
video.onended=()=>{if(v?.clips[cursor])nextShot()};
video.onplay=()=>{$('[data-action=play]').textContent='Ⅱ'};video.onpause=()=>{$('[data-action=play]').textContent='▶'};
function play(){const c=v.clips[cursor];if(!c)return;if(!video.paused){video.pause();return}if(video.currentTime>=c.end-.05){select(cursor===v.clips.length-1?0:cursor,true);return}video.play().catch(e=>toast(e.message))}
$('#scrub').oninput=e=>{let t=Number(e.target.value),i=0;while(i<v.clips.length-1&&t>=len(v.clips[i])){t-=len(v.clips[i]);i++}if(v.clips[i])select(i,false,v.clips[i].start+t)};
function drawRect(r){const el=$('#selection');el.style.display=r?'block':'none';if(r)['left','top','width','height'].forEach((k,i)=>el.style[k]=r[i]*100+'%')}
let origin=null,anchor=null;
function point(e){const b=$('#stage').getBoundingClientRect();return [Math.max(0,Math.min(1,(e.clientX-b.left)/b.width)),Math.max(0,Math.min(1,(e.clientY-b.top)/b.height))]}
$('#stage').onpointerdown=e=>{if(!drawing)return;origin=point(e);$('#stage').setPointerCapture(e.pointerId)};
$('#stage').onpointermove=e=>{if(!origin)return;const [x,y]=point(e);region=[Math.min(x,origin[0]),Math.min(y,origin[1]),Math.abs(x-origin[0]),Math.abs(y-origin[1])];drawRect(region)};
$('#stage').onpointerup=e=>{if(!origin)return;const a=origin,b=point(e);origin=null;region=[Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.abs(a[0]-b[0]),Math.abs(a[1]-b[1])];if(region[2]<.015||region[3]<.015)region=null;drawing=false;$('#stage').classList.remove('circling');drawRect(region);noteDialog()};
function noteDialog(){const c=v.clips[cursor];if(!c)return;anchor={clip:c.id,at:Math.min(c.end,Math.max(c.start,video.currentTime)),rect:region};modal('添加审片批注','<div class="small">'+esc(asset(c).title)+' · '+clock(anchor.at)+(region?' · 已圈选区域':'')+'</div>'+form('修改意见','<textarea id="entry" autofocus placeholder="例如，把这个镜头提前到开头"></textarea>')+'<div class="end">'+btn('savenote','保存批注','primary')+'</div>');$('#entry').focus()}
function entry(label,action,placeholder){modal(label,form(label,'<textarea id="entry" placeholder="'+esc(placeholder)+'"></textarea>')+'<div class="end">'+btn(action,'保存','primary')+'</div>');$('#entry').focus()}
function sample(c,title){
 if(!c)return '<div class="sample"><h3>'+esc(title)+'</h3><p>此版本没有该镜头</p></div>';
 const a=asset(c);return '<div class="sample"><h3>'+esc(title)+'</h3><div class="pv"><video controls playsinline preload="metadata" poster="'+esc(a.poster)+'" data-start="'+c.start+'" data-end="'+c.end+'" data-vol="'+c.volume+'" src="'+esc(a.src)+'"></video><span class="cap" style="top:'+((c.captionY??.82)*100)+'%">'+esc(c.caption||'')+'</span></div><p>'+esc(a.title)+' · '+c.start.toFixed(1)+'–'+c.end.toFixed(1)+'s · 音量 '+Math.round(c.volume*100)+'%</p></div>';
}
function wireSamples(){ $$('.sample video').forEach(el=>{const start=+el.dataset.start,end=+el.dataset.end;el.volume=+el.dataset.vol;el.onloadedmetadata=()=>el.currentTime=start;if(el.readyState>=1)el.currentTime=start;el.onplay=()=>{$$('.sample video').forEach(o=>{if(o!==el)o.pause()});if(el.currentTime>=end-.05||el.currentTime<start)el.currentTime=start};el.ontimeupdate=()=>{if(el.currentTime>=end&&!el.paused){el.pause();el.currentTime=start}}})}
function openings(i=1){
 if(v.clips.length<2){toast('至少需要两个镜头才能比较开场。');return}
 const opts=v.clips.slice(1).map((c,j)=>'<option value="'+(j+1)+'" '+(j+1===i?'selected':'')+'>'+esc(asset(c).title)+'</option>').join('');
 modal('对比开场','<div class="desc">试听两个开场的前三秒，选中的镜头会移到片头。</div>'+form('备选镜头','<select id="alt">'+opts+'</select>')+'<div class="compare">'+[0,i].map((n,j)=>{const c=v.clips[n];return sample({...c,end:Math.min(c.end,c.start+3)},j?'备选开场 B':'当前开场 A')}).join('')+'</div><div class="end">'+(native?btn('getideas','Codex 推荐两个开场'):'')+btn('close','保留 A')+btn('chooseopen','使用开场 B','primary','data-i="'+i+'"')+'</div>');$('#alt').onchange=e=>openings(+e.target.value);wireSamples();
}
function diff(idx){
 const after=p.versions[idx],before=p.versions[idx-1];if(!before)return;
 const ids=new Set([...after.clips,...before.clips].map(c=>c.id));let html='';
 for(const id of ids){
  const i=before.clips.findIndex(c=>c.id===id),j=after.clips.findIndex(c=>c.id===id),a=before.clips[i],b=after.clips[j];
  if(i===j&&JSON.stringify(a)===JSON.stringify(b))continue;
  html+='<p class="small">'+(i<0?'新增镜头':j<0?'移除镜头':i!==j?'镜头位置 '+(i+1)+' → '+(j+1):'剪辑参数变化')+'</p><div class="compare">'+sample(a,'之前 · V'+pad(before.number))+sample(b,'之后 · V'+pad(after.number))+'</div>';
 }
 modal('只看改动',html||'<p>两个版本的镜头编排和参数一致。</p>');wireSamples();
}
function prefs(){const rules=state.prefs[p.account]||[];modal('账号偏好',form('当前账号','<select id="account">'+Object.keys(state.prefs).map(n=>'<option '+(n===p.account?'selected':'')+'>'+esc(n)+'</option>').join('')+'</select>')+btn('addaccount','＋ 新账号','link')+'<div class="small">该账号的下次 Codex 剪辑会读取这些规则。</div>'+rules.map((r,i)=>'<div class="rule"><span>'+esc(r)+'</span>'+btn('delpref','移除','link','data-i="'+i+'"')+'</div>').join('')+form('新增规则','<input id="entry" placeholder="例如，开头保留原声">')+'<div class="end">'+btn('addpref','保存偏好','primary')+'</div>');$('#account').onchange=async e=>{try{await change('account',{name:e.target.value});prefs()}catch(err){toast(err.message)}}}
function editDialog(){
 modal('交给 Codex 剪辑','<p class="desc">'+(native?'Codex 将读取本次指令、账号偏好、批注和素材抽帧，完成后生成可对比的新版本。':'浏览器版可先体验两种实际剪辑。桌面版支持输入任意剪辑要求并调用本机 Codex。')+'</p>'+form('本次剪辑要求','<textarea id="instruction" placeholder="例如，把唱片标签特写放在开头，加上字幕「午夜唱片」，再把开场音量降到一半。"></textarea>')+'<div class="row">'+btn('recipe','试剪：特写开场')+btn('captionRecipe','试剪：添加片名')+'</div><div class="end">'+btn('runagent','发送给 Codex','primary')+'</div>');
}
const platforms = {
 douyin:{name:'抖音',identifier:'账号 Open ID',scope:'video.create.bind'},
 kuaishou:{name:'快手',identifier:'应用 App ID',scope:'user_video_publish'},
 xiaohongshu:{name:'小红书'},weixin:{name:'视频号'},bilibili:{name:'B 站'}
};
const deliveryLabels = {ready:'待投稿', uploading:'上传中', submitting:'等待提交回执', submitted:'平台已受理',
 published:'平台已确认发布', failed:'失败，可重试', uncertain:'需核对平台记录', manual:'已人工确认发布'};
const deliveries = ()=>p.deliveries||[];
const byId = id=>deliveries().find(task=>task.id===id);
function canSubmit(task){
 return native && platforms[task.platform]?.identifier && task.cut===p.approved && ['ready','failed'].includes(task.state);
}
function deliveryCard(task){
 const id='data-id="'+esc(task.id)+'"',channel=platforms[task.platform];
 const actions=[btn('deliveryText','复制文案','link',id)];
 if(native){
  actions.push(btn('deliveryFolder','查看素材','link',id),btn('deliveryPortal','官方后台','link',id));
  if(canSubmit(task))actions.push(btn('directForm','官方直发','',id));
  if(task.platform==='kuaishou'&&task.state==='submitted')actions.push(btn('refreshForm','查询作品','link',id));
  if(!['published','manual'].includes(task.state))actions.push(btn('doneForm','登记发布结果','link',id));
 }
 return '<article class="reviewcard"><div class="between"><strong>'+channel.name+' · '+esc(task.account)+'</strong><small>'+esc(deliveryLabels[task.state])+'</small></div><p class="wrap">V'+pad(task.version)+' · '+esc(task.title)+'</p>'+
 (task.detail?'<p class="desc">'+esc(task.detail)+'</p>':'')+(task.remote?'<p class="desc wrap">作品 ID '+esc(task.remote)+'</p>':'')+
 '<div class="row">'+actions.join('')+'</div></article>';
}
function publishDialog(){
 const approved=p.approved===v.id, tasks=deliveries();
 const picker=Object.entries(platforms).map(([id,ch])=>'<div class="delivery-row"><label><input type="checkbox" class="destination" value="'+id+'"> '+ch.name+
 ' <small>'+ (ch.identifier?'支持官方直发':'创作后台投稿')+'</small></label><div class="destination-fields" hidden>'+
 form('目标账号备注','<input class="target-account" maxlength="100" value="'+esc(p.account)+'">')+
 form('该平台标题','<input class="target-title" maxlength="500" value="'+esc(p.title)+'">')+
 form('正文或话题','<textarea class="target-body" maxlength="10000"></textarea>')+'</div></div>').join('');
 const legacy=(p.flows||[]).map(f=>'<p class="desc wrap">V'+esc(f.version)+' · '+esc(f.state)+' · '+esc(f.id)+'</p>').join('');
 modal('导出与发布','<div class="between"><span>V'+pad(v.number)+' · '+(approved?'已定稿':'待审片')+'</span>'+btn('export','导出 MP4')+'</div><hr><h2>准备多平台投稿</h2><p class="desc">'+
 (native?'选择平台并填写账号和文案。创建任务后，可逐项投稿或批量直发。':'浏览器可体验分发清单；导出素材和提交作品请使用桌面版。')+'</p>'+picker+
 '<div class="end">'+btn('prepareTasks',native?'生成投稿任务':'生成体验清单','primary',approved?'':'disabled')+'</div>'+
 (approved?'':'<p class="small">审核通过后即可创建任务。</p>')+
 (tasks.length?'<hr><div class="between"><h2>分发记录</h2>'+(tasks.filter(canSubmit).length>1?btn('batchForm','批量直发'):'')+'</div>'+[...tasks].reverse().map(deliveryCard).join(''):'')+
 (legacy?'<details><summary>旧版发布记录</summary>'+legacy+'</details>':''));
 $$('.destination').forEach(box=>{box.onchange=()=>box.closest('.delivery-row').querySelector('.destination-fields').hidden=!box.checked});
}
function credentialForm(tasks,refresh=false){
 const blocks=tasks.map(task=>{
  const ch=platforms[task.platform];
  return '<section class="reviewcard authrow" data-id="'+esc(task.id)+'"><strong>'+ch.name+' · '+esc(task.account)+'</strong><p class="desc">V'+pad(task.version)+' · '+esc(task.title)+'</p>'+
  (refresh?'':form(ch.identifier,'<input class="target-id" value="'+esc(task.identifier||'')+'" autocomplete="off">'))+
  form('账号 Access Token','<input class="access" type="password" autocomplete="off">')+
  '<small>所需授权 '+(refresh?'user_video_info':ch.scope)+'</small></section>';
 });
 modal(refresh?'查询快手作品':'提交到官方平台','<p class="desc">使用你自己的开放平台应用取得的账号令牌，仅用于本次操作。</p>'+blocks.join('')+
 '<div class="end">'+btn(refresh?'refreshTask':'submitTasks',refresh?'查询状态':'确认向 '+tasks.length+' 个账号投稿','primary')+'</div>');
}
async function deliveryAction(action,id){
 if(action==='deliver'){publishDialog();return}
 if(action==='prepareTasks'){
  if(p.approved!==v.id)throw Error('请先审核通过当前版本。');
  const items=$$('.destination:checked').map(box=>{
   const row=box.closest('.delivery-row');
   const item={platform:box.value, account:row.querySelector('.target-account').value.trim(), title:row.querySelector('.target-title').value.trim(), body:row.querySelector('.target-body').value.trim()};
   if(!item.account||!item.title)throw Error('请填写所选平台的账号和标题。');
   return item;
  });
  if(!items.length)throw Error('请选择至少一个平台。');
  if(native){
   await job('正在生成定稿视频和封面…',async()=>applyState(await call('prepareDeliveries',{items,rev:state.rev})));
  }else{await change('prepareDemo',{items})}
  publishDialog();return;
 }
 if(action==='batchForm'){credentialForm(deliveries().filter(canSubmit));return}
 if(action==='submitTasks'||action==='refreshTask'){
  const pid=p.id,refresh=action==='refreshTask';
  const inputs=$$('.authrow').map(row=>{
   const token=row.querySelector('.access').value.trim(),identifier=row.querySelector('.target-id')?.value.trim();
   if(!token||(!refresh&&!identifier))throw Error('请填入每个账号的授权信息。');
   return {id:row.dataset.id,project:pid,token,identifier};
  });
  let firstError='';
  await job(refresh?'正在查询官方回执…':'正在向选中的平台投稿…',async()=>{
   for(const args of inputs){
    try{await call(refresh?'refreshDelivery':'submitDelivery',args)}catch(err){firstError||=err.message||String(err)}
   }
   applyState(await call('state'));
  });
  publishDialog();if(firstError)toast(firstError);return;
 }
 const task=byId(id);if(!task)throw Error('请重新打开发布面板。');
 const args={project:p.id,id};
 switch(action){
 case 'directForm':credentialForm([task]);break;
 case 'refreshForm':credentialForm([task],true);break;
 case 'deliveryText':{
  const text=[task.title,task.body].filter(Boolean).join('\n');
  if(native)await call('copy',{text});else if(navigator.clipboard)await navigator.clipboard.writeText(text);
  else{modal('投稿文案','<textarea readonly>'+esc(text)+'</textarea>');break}
  toast('已复制该账号的投稿文案');break;
 }
 case 'deliveryFolder':await call('showMaterials',args);break;
 case 'deliveryPortal':await call('openCreator',args);break;
 case 'doneForm':{
  const checkPending=['uploading','submitting','uncertain'].includes(task.state);
  modal('登记发布结果','<p>请先在'+platforms[task.platform].name+'后台核对「'+esc(task.account)+'」的作品《'+esc(task.title)+'》。</p><div class="end">'+
   (checkPending?btn('allowRetry','已核实未投稿，可重试','','data-id="'+esc(id)+'"'):'')+
   btn('markDone','已核实发布成功','primary','data-id="'+esc(id)+'"')+'</div>');break;
 }
 case 'allowRetry':case 'markDone':
  applyState(await call('recordDelivery',{...args,choice:action==='markDone'?'done':'retry'}));publishDialog();break;
 }
}
async function perform(action,b){
 const i=Number(b?.dataset.i||0),id=b?.dataset.id;
 if(busy&&action!=='close'){toast('正在处理，请稍候。');return}
 switch(action){
 case 'close':close();break;
 case 'play':play();break;
 case 'mute':video.muted=!video.muted;b.style.color=video.muted?'#ef9d6a':'';toast(video.muted?'已静音':'已恢复声音');break;
 case 'full':if(document.fullscreenElement)await document.exitFullscreen();else if($('#stage').requestFullscreen)await $('#stage').requestFullscreen();else video.webkitEnterFullscreen?.();break;
 case 'shot':select(i);break;
 case 'proof':select(i,true);audition=true;break;
 case 'back':select(cursor-1);break;
 case 'forward':select(cursor+1);break;
 case 'annotate':if(!v.clips.length)return;video.pause();drawing=!drawing;region=null;drawRect(null);$('#stage').classList.toggle('circling',drawing);toast(drawing?'在画面上拖动，框选要修改的位置。':'已退出圈选');break;
 case 'notext':region=null;noteDialog();break;
 case 'savenote':await change('note',{...anchor,text:input()});close();tab='notes';render();toast('已保存批注');break;
 case 'review':await change('review',{id});break;
 case 'newreq':entry('添加审片要求','savereq','写下本条视频需要满足的要求');break;
 case 'savereq':await change('requirement',{text:input()});close();break;
 case 'resolve':await change('resolve',{id});break;
 case 'locate':{
  const n=p.notes.find(n=>n.id===id),j=v.clips.findIndex(c=>c.id===n.clip&&c.asset===n.asset&&n.at>=c.start&&n.at<=c.end);
  if(j<0){const old=p.versions.find(x=>x.id===n.version),c=old?.clips.find(c=>c.id===n.clip);if(c){modal('批注所在的历史镜头',sample({...c,start:Math.min(n.at,c.end-.05)},n.text));wireSamples()}break}
  select(j,false,n.at);drawRect(n.rect);break}
 case 'savepref':await change('pref',{text:p.notes.find(n=>n.id===id).text});toast('已记入「'+p.account+'」偏好');break;
 case 'prefs':prefs();break;
 case 'addpref':await change('pref',{text:input()});prefs();break;
 case 'delpref':await change('pref',{text:state.prefs[p.account][i],remove:true});prefs();break;
 case 'addaccount':entry('新账号名称','createaccount','例如，唱片工作室');break;
 case 'createaccount':await change('account',{name:input()});prefs();break;
 case 'projects':modal('本地工程',state.projects.map(o=>'<div class="rule"><span>'+esc(o.title)+'</span>'+btn(o.id===p.id?'close':'switch',o.id===p.id?'当前工程':'打开','link','data-id="'+esc(o.id)+'"')+'</div>').join('')+'<div class="end">'+btn('new','新建工程','primary')+'</div>');break;
 case 'switch':await change('switch',{id});close();break;
 case 'new':if(!native){desktop();break}entry('新建工程','createnew','给工程起个名字');break;
 case 'createnew':await change('new',{title:input()});close();break;
 case 'import':if(!native){desktop();break}await job('选择素材后将生成带声音的预览文件…',async()=>{const r=await call('import',{rev:state.rev});if(r)applyState(r)});break;
 case 'agent':if(v.clips.length)editDialog();else toast('请先导入素材');break;
 case 'runagent':{
  if(!native){desktop();break}
  const instruction=$('#instruction').value.trim()||p.notes.filter(n=>!n.done).map(n=>n.text).join('；');if(!instruction)throw Error('写下剪辑要求，或先添加批注。');
  await job('Codex 正在检查素材抽帧并剪辑…',async()=>{applyState(await call('agent',{instruction,rev:state.rev}));tab='history';render()});break}
 case 'recipe':case 'captionRecipe':{
  let clips=clone(v.clips);
  if(action==='recipe'){
    if(clips.length<2)throw Error('至少需要两个镜头。');
    const j=clips.findIndex((c,i)=>i>0&&asset(c).title.includes('特写'));const [c]=clips.splice(j>0?j:1,1);c.end=Math.min(c.end,c.start+2);clips.unshift(c)
  }else{clips[0].caption=p.title;clips[0].captionY=.80}
  await change('cut',{label:action==='recipe'?'本地试剪 · 两秒特写开场':'本地试剪 · 添加片名',clips});close();tab='history';render();select(0);diff(v.number-1);break}
 case 'trim':{
  const c=v.clips[cursor];if(!c){toast('请先导入素材');break}
  const a=asset(c),numeric=(id,n,low,high,step)=>'<input id="'+id+'" type="number" min="'+low+'" max="'+high+'" step="'+step+'" value="'+n+'">';
  modal('微调镜头 · '+a.title,'<div class="compare">'+form('源入点（秒）',numeric('inpoint',c.start,0,a.duration,.01))+form('源出点（秒）',numeric('outpoint',c.end,0,a.duration,.01))+'</div><div class="compare">'+form('镜头顺序',numeric('order',cursor+1,1,v.clips.length,1))+form('音量（%）',numeric('gain',Math.round(c.volume*100),0,100,1))+'</div>'+form('字幕','<input id="ctext" maxlength="80" value="'+esc(c.caption||'')+'">')+form('字幕距画面顶部（%）',numeric('cy',Math.round((c.captionY??.82)*100),10,90,1))+'<div class="end">'+btn('savetrim','保存为新版本','primary')+'</div>');break}
 case 'savetrim':{
  const clips=clone(v.clips),c=clips[cursor],a=asset(c),read=s=>{if(!$(s).value||!$(s).checkValidity())throw Error('请检查输入范围。');return +$(s).value};
  c.start=read('#inpoint');c.end=read('#outpoint');c.volume=read('#gain')/100;
  if(c.end-c.start<1/24||c.end>a.duration+.00001)throw Error('请保留至少一帧，并确保出点在素材范围内。');
  const caption=$('#ctext').value.trim();if(caption){c.caption=caption;c.captionY=read('#cy')/100}else{delete c.caption;delete c.captionY}
  const target=read('#order')-1;clips.splice(cursor,1);clips.splice(target,0,c);await change('cut',{label:'微调 · '+a.title,clips});close();select(target);break}
 case 'openings':openings();break;
 case 'getideas':{
  if(!native){desktop();break}
  const rev=state.rev;
  await job('Codex 正在比较素材并生成两个开场…',async()=>{ideas=await call('ideas',{rev,instruction:'推荐两个明显不同的开场，附上原因。'})});
  modal('Codex 推荐的开场','<div class="compare">'+ideas.options.map((o,n)=>'<div>'+sample(o.clip,'方案 '+(n?'B':'A'))+'<p class="desc">'+esc(o.reason)+'</p>'+btn('useidea','选用这个开场','primary','data-i="'+n+'"')+'</div>').join('')+'</div>');wireSamples();break}
 case 'useidea':{
  if(!ideas||state.rev!==ideas.rev)throw Error('工程已更新，请重新生成开场。');
  const choice=ideas.options[i],clips=clone(v.clips),first=clips.findIndex(c=>c.asset===choice.clip.asset&&c.start<=choice.clip.start&&c.end>=choice.clip.end);
  const old=first>=0?clips.splice(first,1)[0]:null;
  clips.unshift({...choice.clip,id:old?.id||'opening-'+Date.now()});
  await change('cut',{label:'开场方案 '+(i?'B':'A'),clips});close();select(0);break}
 case 'chooseopen':{const clips=clone(v.clips);clips.unshift(...clips.splice(i,1));await change('cut',{label:'选用备选开场',clips});close();select(0);break}
 case 'diff':diff(i);break;
 case 'restore':{const ver=p.versions[i];await change('cut',{label:'恢复 V'+pad(ver.number),clips:ver.clips,evidence:ver.evidence});toast('已恢复为新版本');break}
 case 'approve':await change('approve');toast('已定稿 V'+pad(v.number));break;
 case 'connection':{if(!native){desktop();break}const cmd=await call('connection');modal('连接 Codex CLI','<p>在终端执行一次，随后开启新的 Codex 会话。让它读取当前工程、查看素材帧，或根据批注提交新剪辑。</p><code id="cmd">'+esc(cmd)+'</code><div class="end">'+btn('copycmd','复制命令','primary')+'</div>');break}
 case 'copycmd':await call('copy',{text:$('#cmd').textContent});toast('已复制');break;
 case 'deliver':case 'prepareTasks':case 'deliveryText':case 'deliveryFolder':case 'deliveryPortal':
 case 'directForm':case 'batchForm':case 'refreshForm':case 'refreshTask':case 'submitTasks':
 case 'doneForm':case 'allowRetry':case 'markDone':await deliveryAction(action,id);break;
 case 'export':if(!native){desktop();break}await job('正在渲染 MP4…',async()=>{const r=await call('export',{rev:state.rev});if(r)toast('已保存至 '+r.path)});break;

 }
}
const input=()=>{const text=$('#entry').value.trim();if(!text)throw Error('请先填写内容。');return text};
async function job(message,work){busy=true;modal('处理中','<p class="busy">'+esc(message)+'</p>');try{await work();if(dlg.open)close()}finally{busy=false}}
document.addEventListener('click',async e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.dataset.tab){tab=b.dataset.tab;render();return}
 try{await perform(b.dataset.action,b)}catch(err){if(!busy&&$('#dialogTitle').textContent==='处理中'&&dlg.open)close();toast(err.message||String(err))}
});
document.addEventListener('keydown',e=>{if(e.code==='Space'&&!dlg.open&&!e.target.closest('button,input,textarea,select')){e.preventDefault();play()}if(e.key==='Escape'){drawing=false;origin=null;$('#stage').classList.remove('circling');drawRect(null)}});
dlg.onclose=()=>{$$('.sample video').forEach(x=>x.pause());drawing=false;origin=null;region=null;drawRect(null)};
async function init(){
 applyState(native?await call('state'):localRead());
 if(native){stamp=await call('stamp');setInterval(async()=>{if(busy)return;try{const s=await call('stamp');if(s!==stamp){const fresh=await call('state');stamp=s;if(fresh.rev!==state.rev){if(dlg.open)close();applyState(fresh);toast('已同步工程更新')}}}catch{}},1500)}
}
init().catch(e=>toast('加载工程失败：'+(e.message||String(e))));
