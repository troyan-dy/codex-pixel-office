'use strict';
let flowSession='',runChoice='',focusRun='';
const foldState=new Map();
function groupHeading(label,glyph,badge=''){
 const h=el('summary','');
 h.append(icon(glyph,16),el('span','',label),el('small','',badge),icon('right',14));
 return h
}
function fold(view,id,label,glyph,badge,body,expanded){
 const section=el('details','fold');
 const h=groupHeading(label,glyph,badge);h.dataset.focus=id;
 section.open=foldState.get(id)??expanded;
 section.ontoggle=()=>{if(section.isConnected)foldState.set(id,section.open)};
 section.append(h,body);view.append(section)
}
function waitLabel(w,find){
 if(w.kind==='timer')return 'таймер';
 const names=(w.receivers||[]).map(id=>find(id)?.name||'адресат неизвестен');
 if(names.length>1)return 'любой из группы ('+names.join(', ')+')';
 return names[0]||find(w.target)?.name||'ответ агента, адресат не указан'
}
function dependencies(parts,find,activeRun,choose){
 const result=el('div','links');
 const entries=new Map();
 for(const r of parts){
  if(!entries.has(r.agent))entries.set(r.agent,[]);
  entries.get(r.agent).push(r)
 }
 function node(id){
  const list=entries.get(id)||[],a=find(id),r=list.find(t=>t===activeRun)||list.at(-1);
  if(!r)return el('span','external',a?.name||'Агент');
  const state=r.waits.some(w=>!w.end)?'wait':r.state;
  const b=btn('linknode '+state,'',()=>choose(r),activeRun===r);
  b.dataset.focus='edge'+id;b.append(icon(state),el('span','',a?.name||'Агент'));
  b.setAttribute('aria-label',a.name+' · '+(state==='wait'?'Ждёт':words[state]));
  if(list.length>1)b.append(el('small','','↻ '+list.length));
  b.title=task(a);return b
 }
 const parents=new Map();
 for(const id of entries.keys()){
  const p=find(id)?.parent;
  if(!p)continue;
  if(!parents.has(p))parents.set(p,[]);
  parents.get(p).push(id)
 }
 for(const [p,agents] of parents){
  const row=el('div','linkrow'),group=el('div','linkchildren');
  row.append(node(p),group);
  for(const id of agents){
   const strip=el('div','linkstrip');strip.append(node(id));group.append(strip)
  }
  result.append(row)
 }
 for(const t of parts){
  for(const w of t.waits.filter(v=>!v.end)){
   const row=el('div','linkrow waitrow');
   row.append(node(t.agent),el('span','waiting','ждёт → '+waitLabel(w,find)));result.append(row)
  }
 }
 return result
}
function showFlow(s,data,now){
 const view=$('flow'),runs=data.runs;
 if(flowSession!==s.id){flowSession=s.id;runChoice=focusRun=''}
 const oldScroll=['.lanes','.links','.queue'].map(c=>[c,view.querySelector(c)?.scrollTop||0]);
 const focused=view.contains(document.activeElement)?document.activeElement.dataset.focus:null;
 if(document.activeElement?.id==='runpick'&&document.activeElement.matches(':open'))return;
 const find=id=>s.agents.find(a=>a.id===id);
 const group=t=>t.root||t.id;
 const ids=[...new Set(runs.map(group))];
 const draw=()=>showFlow(s,data,now);
 const choose=t=>{focusRun=t.id;draw()};
 const selected=ids.includes(runChoice)?runChoice:ids.at(-1);
 const parts=runs.filter(t=>group(t)===selected);
 const activeRun=parts.find(t=>t.id===focusRun)||parts.find(t=>t.waits.some(w=>!w.end))||parts.find(t=>t.state==='work')||parts[0];
 const head=el('div','runhead'),pick=el('select');pick.id='runpick';pick.dataset.focus='pick';pick.setAttribute('aria-label','Выберите запуск');
 pick.add(new Option('Последний запуск',''));
 for(let i=ids.length-1;i>=0;i--){
  const sample=runs.find(t=>group(t)===ids[i]);pick.add(new Option('№ '+(i+1)+' · '+stamp(sample.start)+':'+clock(sample.start).slice(-2),ids[i]))
 }
 pick.value=ids.includes(runChoice)?runChoice:'';
 pick.onchange=()=>{runChoice=pick.value;focusRun='';draw()};
 const control=el('label','runcontrol');
 control.append(icon('clock',15),el('span','',pick.selectedOptions[0].textContent),icon('down',14),pick);
 head.append(el('h2','','Порядок выполнения'),control);view.replaceChildren(head);
 if(activeRun){
  const map=dependencies(parts,find,activeRun,choose);
  if(map.childElementCount)view.append(map);
  const first=Math.min(...parts.map(t=>t.start)),until=t=>t.end||(t.state==='work'?now:t.start);
  const last=Math.max(first+1,...parts.map(until)),length=last-first;
  const keys=el('div','keys');
  for(const [state,title] of [['work','В работе'],['done','Готово'],['wait','Ожидание'],['dead','Прервано']]){
   const label=el('span',state);label.append(icon(state,14),title);keys.append(label)
  }
  view.append(keys);
  const lane=el('div','lanes'),axis=el('div','rail scale'),range=el('div','axis');
  range.append(el('span','',clock(first)),el('span','',clock(last)));axis.append(el('span','muted','Старт →'),range);lane.append(axis);
  const pos=(node,a,b,start,width)=>{
   const left=Math.max(0,Math.min(99,100*(a-start)/width));
   node.style.left='min('+left+'%, calc(100% - 5px))';node.style.width=Math.max(0,Math.min(100-left,100*(b-a)/width))+'%'
  };
  const repeats=new Map();
  for(const t of parts){
   const a=find(t.agent);if(!a)continue;
   const ordinal=(repeats.get(t.agent)||0)+1;repeats.set(t.agent,ordinal);
   const line=el('div','rail'),track=el('div','track');
   const name=btn('task',a.name+(ordinal>1?' ↻'+ordinal:''),()=>choose(t),t===activeRun);
   name.dataset.focus='n'+t.id;
   const assignment=task(a);name.append(el('small','',assignment));name.title=assignment;
   const bar=btn('bar '+t.state,'',()=>choose(t),t===activeRun);
   bar.dataset.focus='t'+t.id;
   const durationLabel=duration(until(t)-t.start);
   bar.title=a.name+' · '+clock(t.start)+' · '+durationLabel;bar.setAttribute('aria-label',bar.title);
   pos(bar,t.start,until(t),first,length);
   for(const w of t.waits){
    const pause=el('span','pause');pos(pause,w.start,w.end||until(t),t.start,Math.max(1,until(t)-t.start));bar.append(pause)
   }
   track.append(bar);line.append(name,track);lane.append(line)
  }
  view.append(lane);
  const t=activeRun,a=find(t.agent),detail=el('div','detail'),summary=el('div','summary');
  const label={unknown:'Нет сигнала',done:'Готово',work:'В работе',dead:'Прервано'}[t.state];
  const waiting=t.waits.some(w=>!w.end);
  summary.append(el('h2','',a.name),el('span',waiting?'wait':t.state,waiting?'Ждёт':label),
   el('time','',clock(t.start)+' → '+(t.end?clock(t.end):t.state==='work'?'сейчас':'?')+' · '+duration(until(t)-t.start)));
  const chain=[a.name],seen=new Set([a.id]);let up=find(a.parent);
  while(up&&!seen.has(up.id)){chain.unshift(up.name);seen.add(up.id);up=find(up.parent)}
  summary.querySelector('span').prepend(icon(waiting?'wait':t.state,15));
  detail.append(summary,el('p','',chain.join(' → ')+' · '+task(a)));
  const overlap=parts.filter(b=>b.agent!==t.agent&&b.start<until(t)&&until(b)>t.start).map(b=>find(b.agent)?.name).filter(Boolean);
  if(overlap.length)detail.append(el('p','muted','Параллельно · '+[...new Set(overlap)].join(', ')));
  view.append(detail);
  const queue=el('div','queue'),all=parts.flatMap(r=>r.waits.map(w=>({...w,owner:r.agent}))).sort((a,b)=>a.start-b.start);
  if(!all.length)queue.append(el('p','muted','В этом запуске явных ожиданий не зафиксировано.'));
  for(const w of all){
   const receiver=waitLabel(w,find);
   const row=el('div','waititem');
   row.append(el('p','',clock(w.start)+'   '+find(w.owner).name+' → '+receiver+' · '+(w.end?'':'ждёт ')+duration((w.end||now)-w.start)));
   if(w.kind!=='timer'&&!w.receivers?.length&&!w.target){
    const concurrent=parts.filter(b=>b.agent!==w.owner&&b.start<(w.end||now)&&until(b)>w.start);
    if(concurrent.length){
     const context=el('div','flex muted','Во время паузы');
     for(const b of concurrent){
      const ended=b.end&&b.end<=(w.end||now);
      const text=find(b.agent).name+(ended?(b.state==='done'?' ✓ ':' ■ ')+clock(b.end):'');
      const chip=btn('pass '+(ended?b.state:'work'),text,()=>choose(b),b===t);
      chip.title=ended?'Закончил во время паузы':'Работал во время паузы';context.append(chip)
     }
     row.append(context)
    }
   }
   queue.append(row)
  }
  fold(view,'waits','Кто кого ждёт','wait',String(all.length),queue,all.length>0);
  const passes=runs.filter(r=>r.agent===t.agent);
  const loops=el('div','cycles');
  const buttons=el('div','cycleline');
  for(const [index,p] of passes.entries()){
   if(index)buttons.append(icon('repeat',13));
   const b=btn('pass '+p.state,'№ '+(index+1),()=>{runChoice=group(p);focusRun=p.id;draw()},p===t);
   b.title=stamp(p.start);b.dataset.focus='p'+p.id;b.prepend(icon(p.state,14));buttons.append(b)
  }
  loops.append(buttons,el('p','muted','Каждый номер — отдельный ход агента. Выберите номер, чтобы увидеть его на шкале.'));
  if(t.waits.length>1){
   const pattern=el('div','cycleline');
   let from=t.start;
   for(const w of t.waits){
    if(w.start>from)pattern.append(el('span','part','Работа '+duration(w.start-from)),el('span','muted','→'));
    from=w.end||now;
    pattern.append(el('span','part waitingpart',(w.kind==='timer'?'Таймер ':'Пауза ')+duration(from-w.start)));
    if(w.end&&from<until(t))pattern.append(el('span','loop','↻'))
   }
   if(until(t)>from)pattern.append(el('span','part','Работа '+duration(until(t)-from)));
   loops.append(el('p','muted','Работа и ожидание внутри хода'),pattern)
  }
  fold(view,'loops','Повторные запуски','repeat',String(passes.length),loops,passes.length>1||t.waits.length>1)
 }else view.append(el('p','muted','В этой сессии пока нет записанных запусков.'));
 const schedules=el('div','cycles');
 if(!data.cycles)schedules.append(el('p','muted','Расписания недоступны.'));
 else if(!data.cycles.length)schedules.append(el('p','muted','Локальных задач по расписанию пока нет.'));
 for(const c of data.cycles||[]){
  const row=el('div','detail'),h=el('div','summary');
  h.append(el('h2','','↻ '+c.name),el('span',c.paused?'sleep':'work',c.paused?'Пауза':'Активно'));
  const last=c.last?stamp(c.last):'ещё не было',next=c.paused?'пауза':c.next?stamp(c.next):'неизвестно';
  row.append(h,el('p','',last+' → '+next+' · Выполнений в журнале — '+c.count));
  if(!c.paused&&c.last&&c.next>c.last){
   const meter=el('progress');meter.max=c.next-c.last;meter.value=Math.max(0,Math.min(meter.max,now-c.last));meter.setAttribute('aria-label','До следующего запуска');row.append(meter)
  }
  schedules.append(row)
 }
 fold(view,'schedules','Расписания Codex','clock',String(data.cycles?.length??'нет данных'),schedules,false);
 for(const [selector,top] of oldScroll){const box=view.querySelector(selector);if(box&&top)box.scrollTop=top}
 if(focused)Array.from(view.querySelectorAll('[data-focus]')).find(e=>e.dataset.focus===focused)?.focus({preventScroll:true})
}
