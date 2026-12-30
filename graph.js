'use strict';
const $=id=>document.getElementById(id);
function el(tag,cl='',text){const e=document.createElement(tag);e.className=cl;if(text!==undefined)e.textContent=text;return e}
function btn(cl,text,fn,pressed){const b=el('button',cl,text);b.onclick=fn;if(pressed!==undefined)b.setAttribute('aria-pressed',String(pressed));return b}
const clock=t=>new Date(t*1000).toLocaleTimeString('ru-RU');
const stamp=t=>new Date(t*1000).toLocaleString('ru-RU',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
const duration=s=>{s=Math.max(0,Math.floor(s));return (s>=3600?Math.floor(s/3600)+' ч ':'')+(s>=60?Math.floor(s/60)%60+' мин ':'')+s%60+' с'};
const active=s=>s.agents.some(a=>a.state==='work'||a.waiting);
const words={work:'Работает',sleep:'Спит',dead:'Отключён',unknown:'Нет сигнала',done:'Завершено'};
const task=a=>a.task.replaceAll('_',' ');
const scene=$('scene'),art=studio(scene);
let current=null,who='',panel='office',snapshot,people=[],layoutID='',choice='',menu='',frame=0,request=0;
let move=!matchMedia('(prefers-reduced-motion: reduce)').matches;
function draw(){
 if(!current||panel!=='office'||document.hidden)return;
 art.wall(scene.width,scene.height,frame);
 for(const p of people){
  const a=current.agents[p.i];
  art.person(p.x,p.y,a.state,p.i,frame,a.id===who)
 }
}
function layout(){
 if(!current||panel!=='office')return;
 const w=$('room').clientWidth;
 if(!w)return;
 const n=current.agents.length,cols=Math.min(n,Math.max(2,Math.min(5,Math.floor(w/158))));
 const rows=Math.ceil(n/cols),W=Math.max(152,cols*75+12,Math.ceil(w/3.5)),scale=w/W;
 const H=47+rows*64;
 scene.width=W;scene.height=H;
 people=[];$('targets').replaceChildren();
 current.agents.forEach((a,i)=>{
  const row=Math.floor(i/cols),across=Math.min(n-row*cols,cols);
  const x=Math.floor(W/2+(i%cols-(across-1)/2)*Math.min((W-8)/cols,88)),y=92+row*64;
  const b=btn('person',undefined,()=>{who=a.id;details();draw()},who===a.id);
  const label=el('span','tag',a.name);b.append(label);
  b.style.width=Math.floor(Math.min(78,(W-5)/cols)*scale)+'px';
  b.style.left=(x*scale-parseInt(b.style.width)/2)+'px';b.style.top=(y-44)*scale+'px';b.style.height=60*scale+'px';
  $('targets').append(b);people.push({x,y,i,b})
 });
 details();draw()
}
function details(){
 if(!current)return;
 const a=current.agents.find(v=>v.id===who)||current.agents[0];who=a.id;
 for(const p of people){
  const item=current.agents[p.i];if(!item)continue;
  p.b.setAttribute('aria-pressed',String(who===item.id));p.b.setAttribute('aria-label',item.name+' · '+words[item.state]+' · '+item.activity)
 }
 const summary=el('div','summary');
 summary.append(el('h2','',a.name),el('span',a.state,words[a.state]+' · '+a.activity));
 if(a.start&&(a.end||a.state==='work'||a.waiting))summary.append(el('time','',duration((a.end||snapshot.now)-a.start)));
 const parent=current.agents.find(v=>v.id===a.parent);
 const focus=el('p','muted',(parent?parent.name+' → ':'')+task(a));
 $('details').replaceChildren(summary,focus);
 $('counts').replaceChildren();
 for(const [state,t] of Object.entries({work:'За работой',sleep:'Спят',dead:'Отключены',unknown:'Нет сигнала'})){
  const count=current.agents.filter(v=>v.state===state).length;
  if(!count&&state==='unknown')continue;
  const label=el('span',state);label.append(el('i'),t+' · '+count);$('counts').append(label)
 }
}
function display(){
 const sessions=snapshot.sessions,selected=sessions.find(s=>s.id===choice);
 if(!selected)choice='';
 current=selected||sessions[0];
 updateNavigation();
 if(!current){$('caption').textContent='Нет доступных сессий';$('office').hidden=$('flow').hidden=true;layoutID='';return}
 $('office').hidden=panel!=='office';$('flow').hidden=panel!=='flow';
 $('caption').textContent='Агенты · '+current.agents.length;
 $('caption').title='Сессий в работе — '+sessions.filter(active).length;
 const sig=current.id+current.agents.map(a=>a.id).join();
 if(layoutID!==sig){
  if(!current.agents.some(a=>a.id===who))who=current.agents[0].id;
  layoutID=sig;layout()
 }
 if(panel==='office'){details();draw()}else loadFlow(current)
}
function switchTo(next){
 panel=next;request++;pendingFlow='';
 $('officeTab').setAttribute('aria-pressed',String(panel==='office'));$('flowTab').setAttribute('aria-pressed',String(panel==='flow'));
 if(snapshot){layoutID='';display()}
}
$('officeTab').onclick=()=>switchTo('office');$('flowTab').onclick=()=>switchTo('flow');
async function read(url){
 const r=await fetch(url,{headers:{'X-Agent-Graph':'1'},signal:AbortSignal.timeout(6000)});
 if(!r.ok)throw Error('offline');return r.json()
}
let pendingFlow='';
async function loadFlow(s){
 if(pendingFlow===s.id)return;
 pendingFlow=s.id;
 const seq=++request;
 if($('flow').dataset.sid!==s.id){$('flow').textContent='Читаю историю…';$('flow').dataset.sid=s.id}
 try{
  const result=await read('/flow/'+s.id);
  if(seq===request&&current?.id===s.id&&panel==='flow')showFlow(s,result,snapshot.now)
 }catch{if(seq===request)$('flow').textContent='История временно недоступна. Повторяю запрос…'}
 finally{if(seq===request)pendingFlow=''}
}
async function poll(){
 try{
  snapshot=await read('/state');display();
  $('sync').textContent=clock(snapshot.now);$('sync').className='ok';$('warning').hidden=true
 }catch{$('sync').textContent='Нет связи';$('sync').className='';$('warning').hidden=false}
 setTimeout(poll,document.hidden?12000:3000)
}
new ResizeObserver(()=>{if(panel==='office')layout()}).observe($('room'));
setInterval(()=>{if(move&&!document.hidden&&panel==='office'){frame++;draw()}},180);
document.addEventListener('visibilitychange',draw);

const paths={
 sidebar:'M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2ZM9 4v16',
 search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0Zm-2 5.5 5 5',
 down:'m6 9 6 6 6-6',right:'m9 6 6 6-6 6',check:'m5 12 4 4L19 6',
 light:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
 dark:'M20.5 14.5A9 9 0 0 1 9.5 3.4a9 9 0 1 0 11 11.1Z',
 system:'M5 4h14q2 0 2 2v9q0 2-2 2H5q-2 0-2-2V6q0-2 2-2ZM12 17v3m-4 0h8',
 office:'M4 20V6q0-2 2-2h8q2 0 2 2v14M2 20h20m-6-10h4v10M8 8h1m3 0h.1M8 12h1m3 0h.1M9 20v-4h2v4',
 flow:'M3 9h6v6H3zM15 3h6v6h-6zM15 15h6v6h-6zM9 12h3m3-6h-1q-2 0-2 2v8q0 2 2 2h1',
 auto:'M3 12h4l3-7 4 14 3-7h4',
 chat:'M21 11.5c0 5-4 8.5-9 8.5-1.5 0-3-.3-4.3-.9L3 20.5l1.4-4.2A8 8 0 0 1 3 11.5C3 6.7 7 3 12 3s9 3.7 9 8.5Z',
 clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l3 2',
 repeat:'M20 9a8 8 0 1 0 0 6M20 4v5h-5',
 work:'M12 3a9 9 0 1 1-9 9M3.5 9l.1-.2M5 6l.1-.1M8 4l.1-.1',
 done:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0Zm-13 0 3 3 5-6',
 dead:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0Zm-12-3 6 6m0-6-6 6',
 wait:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM10 9v6m4-6v6',
 unknown:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM10 9a2 2 0 1 1 3 2l-1 1v1m0 3v.1'
};
function icon(id,size=16){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
 for(const [k,v] of Object.entries({viewBox:'0 0 24 24',width:size,height:size,fill:'none',stroke:'currentColor','stroke-width':1.65,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(k,v);
 path.setAttribute('d',paths[id]||paths.unknown);svg.append(path);return svg
}
const side=$('sidebar'),filter=$('filter'),list=$('sessionList'),wide=matchMedia('(min-width:1180px)');
const setting=(name,fallback)=>{try{return localStorage.getItem('office.'+name)??fallback}catch{return fallback}};
function save(name,value){try{localStorage.setItem('office.'+name,value)}catch{}}
const themes={system:'Как в системе',light:'Светлая',dark:'Тёмная'};
function setTheme(value){
 const mode=Object.hasOwn(themes,value)?value:'system';
 document.documentElement.dataset.theme=mode;
 $('theme').replaceChildren(icon(mode,18));$('theme').title='Тема оформления · '+themes[mode];
 for(const b of $('appearance').querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.mode===mode))
}
$('appearance').append(el('div','groupTitle','Тема оформления'));
for(const [id,title] of Object.entries(themes)){
 const b=btn('action','',()=>{setTheme(id);save('theme',id);$('appearance').hidePopover();$('theme').focus()});
 b.dataset.mode=id;b.append(icon(id,17),el('span','',title),icon('check'));$('appearance').append(b)
}
setTheme(setting('theme','system'));
for(const [id,glyph] of Object.entries({openSide:'sidebar',closeSide:'sidebar',officeTab:'office',flowTab:'flow',searchBox:'search'}))$(id).prepend(icon(glyph,id.endsWith('Side')?18:16));
$('session').append(icon('down',14));
function sideState(){
 document.body.classList.toggle('docked',wide.matches&&side.open);
 for(const id of ['openSide','session'])$(id).setAttribute('aria-expanded',String(side.open))
}
function setSide(show,focus=false){
 if(side.open)side.close();
 if(show){if(wide.matches)side.open=true;else side.showModal()}
 sideState();
 if(focus)(show?filter:$('openSide')).focus()
}
function resetSide(){setSide(wide.matches&&setting('sidebar','open')==='open')}
function closeSide(){
 if(wide.matches)save('sidebar','closed');
 setSide(false,true)
}
side.onclose=sideState;side.onclick=e=>{if(e.target===side&&e.clientX>side.getBoundingClientRect().right)closeSide()};
$('closeSide').onclick=closeSide;
$('openSide').onclick=()=>{if(side.open)closeSide();else $('session').click()};
$('session').onclick=()=>{
 if(wide.matches)save('sidebar','open');
 if(!side.open)setSide(true);filter.focus();filter.select()
};
wide.addEventListener('change',resetSide);resetSide();
function chooseSession(id){
 choice=id;filter.value='';menu='';
 if(!wide.matches)setSide(false,true);
 display();
 if(side.open)list.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'})
}
function updateNavigation(){
 const all=snapshot.sessions,query=filter.value.trim().toLowerCase();
 $('sessionName').textContent=current?.title||'Нет сессий';
 $('session').title=(choice?'':'Авто · ')+$('sessionName').textContent;
 $('session').setAttribute('aria-label','Выбрать сессию · '+$('session').title);
 const next=JSON.stringify([choice,query,all.map(s=>[s.id,s.title,active(s),s.agents.length,Math.floor(s.updated/60)])]);
 if(menu===next)return;
 menu=next;
 const top=list.scrollTop,focused=list.contains(document.activeElement)?document.activeElement.dataset.id:null;
 list.replaceChildren();
 function row(s){
  const id=s?.id||'',name=s?.title||'Автовыбор';
  const b=btn('action','',()=>chooseSession(id),choice===id);b.dataset.id=id;
  b.append(icon(!s?'auto':active(s)?'work':'chat'),el('span','',name));
  if(s){
   b.classList.toggle('running',active(s));
   b.title=name+' · '+stamp(s.updated)+' · Агентов — '+s.agents.length;
   b.append(el('time','',new Date(s.updated*1000).toDateString()===new Date().toDateString()?clock(s.updated).slice(0,5):stamp(s.updated).slice(0,5)))
  }else{b.title='Последняя активная сессия';if(!choice)b.append(icon('check'))}
  list.append(b)
 }
 if(!query)row(null);
 for(const [live,label] of [[true,'В работе'],[false,'Недавние']]){
  const group=all.filter(s=>active(s)===live&&(s.title+' '+stamp(s.updated)).toLowerCase().includes(query));
  if(group.length){list.append(el('div','groupTitle',label));group.forEach(row)}
 }
 if(!list.childElementCount)list.append(el('p','groupTitle','Сессии не найдены'));
 list.scrollTop=top;
 if(focused!==null)Array.from(list.querySelectorAll('button')).find(b=>b.dataset.id===focused)?.focus({preventScroll:true})
}
filter.oninput=()=>{if(snapshot){updateNavigation();list.scrollTop=0}};
filter.onkeydown=e=>{
 if(e.key==='ArrowDown'){e.preventDefault();list.querySelector('button')?.focus()}
 if(e.key==='Enter'&&filter.value.trim())list.querySelector('button')?.click()
};
side.addEventListener('keydown',e=>{
 if(e.key==='Escape'){e.preventDefault();if(filter.value){filter.value='';filter.oninput();filter.focus()}else closeSide()}
 if(!list.contains(e.target)||!['ArrowDown','ArrowUp'].includes(e.key))return;
 e.preventDefault();const rows=Array.from(list.querySelectorAll('button'));const i=rows.indexOf(e.target);
 (e.key==='ArrowDown'?rows[i+1]||e.target:rows[i-1]||filter).focus()
});
poll()
