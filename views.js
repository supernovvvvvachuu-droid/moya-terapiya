import {metrics,today,addDays,days,displayDate,number,schedule,changes,planAt,stock,required,mg,sleepMinutes,episodeLabels} from './core.js';

export const esc = value => String(value ?? '').replace(/[&<>"']/g,c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
export const hero = (title,details='',eyebrow='') => `<header class="hero">${eyebrow ? '<p class="eyebrow">'+esc(eyebrow)+'</p>' : ''}<h1>${title}</h1>${details ? '<p>'+details+'</p>' : ''}</header>`;
const dateField = (name,label,value,attrs='') => `<label>${label}<input type="date" name="${name}" value="${value}" ${attrs}></label>`;
const statusLabel = {taken:'Принято',skipped:'Пропущено',pending:'Без отметки'};
const tablets = n => number(n)+' табл.';
const doseList = (doses,strength) => doses.length ? doses.map(d => `${d.time} · ${mg({...d,strength})} (${tablets(d.tablets)})`).join(' / ') : 'Приёмов нет';
export function home(state,date) {
  const start = state.meds.map(m => m.plans[0].from).sort()[0];
  const courseDay = start && start <= date ? 'День лечения '+(days(start,date)+1) : 'Курс ещё не начался';
  const rows = schedule(state,date);
  return hero(date === today() ? 'Сегодня' : 'Расписание',esc(displayDate(date,{weekday:'long',day:'numeric',month:'long'}))+' · '+courseDay,'РАСПИСАНИЕ ПРИЁМОВ')+
    `<div class="row between"><h2>Препараты на день</h2>${dateField('home-date','Дата расписания',date,'required')}</div>`+
    (rows.length ? rows.map(r => `<article class="card"><div class="row between"><h3>${esc(r.name)}</h3><strong>${r.time}</strong></div>
      <p>${mg(r)} · ${tablets(r.tablets)} · ${statusLabel[r.status]}</p>${date <= today() ? `<div class="actions">
      <button data-action="mark" data-key="${esc(r.key)}" data-status="taken" aria-pressed="${r.status==='taken'}">Принято</button>
      <button class="skip" data-action="mark" data-key="${esc(r.key)}" data-status="skipped" aria-pressed="${r.status==='skipped'}">Пропущено</button></div>` : ''}</article>`).join('')
      : '<div class="card"><p>На эту дату нет запланированных приёмов.</p><button data-page="treatment">Открыть схему лечения</button></div>')+
    (rows.filter(r=>r.status==='pending' && new Date(r.date+'T'+r.time)<=new Date()).length > 1 ?
      '<div class="actions"><button data-action="mark-all">Отметить все наступившие приёмы</button></div>' : '')+
    (state.meds.length ? '<h2>Запас и изменения</h2><div class="grid">'+state.meds.map(m => {
      const current = planAt(m,date) ?? m.plans[0];
      const next = changes(m).find(d => d > date);
      const nextPlan = next && planAt(m,next);
      return `<article class="card"><h3>${esc(current.name)}</h3><p>Остаток сейчас <strong>${tablets(stock(state,m))}</strong></p><p class="muted">${next ?
        `${displayDate(next)} · через ${days(date,next)} дн.<br>${doseList(schedule({meds:[m],logs:{}},next),nextPlan.strength)}` : 'Плановых изменений больше нет.'}</p></article>`;
    }).join('')+'</div>' : '');
}
export function doseEditor(dose={time:'',tablets:''}) {
  return `<div class="row dose"><label>Время<input required type="time" name="time" value="${dose.time}"></label>
    <label>Таблеток<input required type="number" name="tablets" min="0.000001" max="1000" step="any" value="${dose.tablets}"></label>
    <button type="button" data-action="remove-dose" aria-label="Удалить приём">Удалить</button></div>`;
}
export function stageEditor(stage={week:'',doses:[]}) {
  return `<fieldset class="fieldset stage"><legend>Этап схемы</legend><div class="row between">
    <label>С какой недели<input type="number" name="week" required min="1" max="520" value="${stage.week}"></label>
    <button type="button" data-action="remove-stage">Удалить этап</button></div>
    <div class="doses">${stage.doses.map(doseEditor).join('')}</div>
    <button type="button" data-action="add-dose">Добавить приём</button></fieldset>`;
}
export function treatment(state,edit) {
  const med = state.meds.find(m => m.id === edit);
  let latest = med?.plans.at(-1);
  const from = !latest ? today() : latest.from > today() ? latest.from : addDays(today(),1);
  if (latest && latest.from !== from) {
    const active = latest.until && latest.until < from ? [] : latest.stages.findLast(s => s.week <= Math.floor(days(latest.from,from)/7)+1).doses;
    latest = {...latest,until:latest.until >= from ? latest.until : null,stages:[{week:1,doses:active}]};
  }
  return hero('Лечение','Перенесите сюда схему, назначенную врачом.')+
    `<div class="actions"><button data-action="new">Новый препарат</button><button data-action="pick-plan">Импорт назначения</button>
    <input hidden type="file" id="plan-file" accept=".json,application/json"></div>`+
    (edit ? `<form id="plan" class="card stack"><h2>${med?'Редактирование схемы':'Новый препарат'}</h2>
      <div class="grid"><label>Название<input name="name" required maxlength="120" value="${esc(latest?.name)}"></label>
      <label>Мг в одной таблетке<input name="strength" required type="number" step="any" min="0.000001" max="1000000" value="${latest?.strength ?? ''}"></label>
      ${dateField('from',med?'Дата вступления изменений':'Дата начала курса',from,'required'+(med?' min="'+(med.plans.at(-1).from > today() ? med.plans.at(-1).from : med.plans.at(-1).from === today() ? addDays(today(),1) : today())+'"':''))}
      ${dateField('until','Последний день курса (необязательно)',latest?.until ?? '')}
      ${med?'':'<label>Сколько таблеток на руках<input name="stock" type="number" required min="0" max="10000000" step="any" value="0"></label>'}</div>
      <p class="muted">Неделя 1 начинается в указанную дату. Каждый этап действует до следующего этапа. Этап без приёмов задаёт паузу.</p>
      ${med && med.plans.at(-1).from !== from ? '<p class="muted">В первый этап подставлены приёмы на дату изменения. Добавьте последующие этапы из нового назначения.</p>' : ''}
      <div class="stack" id="stages">${(latest?.stages ?? [{week:1,doses:[{time:'',tablets:''}]}]).map(stageEditor).join('')}</div>
      <div class="actions"><button type="button" data-action="add-stage">Добавить этап</button><button class="primary">Сохранить схему</button><button type="button" data-action="cancel">Отмена</button></div></form>` : '')+
    (state.meds.length ? state.meds.map(m => {
      const current = planAt(m,today()) ?? m.plans[0];
      const last = m.plans.at(-1);
      const end = last.until || addDays((last.from > today() ? last.from : today()),27);
      const from = m.plans[0].from > today() ? m.plans[0].from : today();
      const left = stock(state,m);
      const loggedToday = schedule(state,today()).filter(r=>r.id===m.id && r.status==='taken').reduce((n,r)=>n+r.tablets,0);
      const needed = Math.max(0,required(m,from,end)-(from===today() && end>=today()?loggedToday:0));
      const total = last.until ? '<p>По схеме за весь курс <strong>'+tablets(required(m,m.plans[0].from,end))+'</strong></p>' : '';
      return `<article class="card"><h2>${esc(current.name)}</h2><p>${number(current.strength)} мг в таблетке · начало ${displayDate(m.plans[0].from)}</p>
      <p>Остаток <strong>${tablets(left)}</strong></p>${total}<p>Осталось по плану с ${displayDate(from)} по ${displayDate(end)} <strong>${tablets(needed)}</strong></p>
      <p>Нужно добавить к запасу <strong>${tablets(Math.max(0,Math.ceil(needed-left-1e-8)))}</strong></p>
      <form class="row stock-form" data-id="${m.id}"><label>Установить фактический остаток<input required name="stock" type="number" min="0" max="10000000" step="any" value="${Math.max(0,Number(left.toFixed(6)))}"></label><button>Обновить</button></form>
      <div class="actions"><button data-action="edit" data-id="${m.id}">Изменить схему</button></div>
      <details><summary>История схем · ${m.plans.length}</summary>${m.plans.map(p => `<section class="card"><h3>${displayDate(p.from)} · ${esc(p.name)}</h3>
      <p>${number(p.strength)} мг в таблетке${p.until ? ' · по '+displayDate(p.until) : ''}</p>
      ${p.stages.map(s => `<p>Неделя ${s.week} · ${doseList(s.doses,p.strength)}</p>`).join('')}</section>`).join('')}</details></article>`;
    }).join('') : '<p class="card">Добавьте препарат вручную или загрузите индивидуальный JSON.</p>');
}
export function diary(state,date) {
  const e = state.diary[date];
  return hero('Дневник','Запишите, как прошёл день.')+
    `<form id="diary" class="stack">${dateField('diary-date','Дата записи',date,'required max="'+today()+'"')}
    <div class="grid">${Object.entries(metrics).map(([key,title]) => `<label class="card">${title}
      <select name="${key}"><option value="">Не указано</option>${Array.from({length:11},(_,n) => `<option value="${n}" ${e?.scores[key]===n?'selected':''}>${n} из 10</option>`).join('')}</select></label>`).join('')}</div>
    <div class="card stack"><div class="grid"><label>Время засыпания<input name="sleep" type="time" value="${e?.sleep ?? ''}"></label>
      <label>Время пробуждения<input name="wake" type="time" value="${e?.wake ?? ''}"></label>
      <label>Панические атаки без отдельной записи<input name="panic" required type="number" min="0" max="1000" value="${e?.panic ?? 0}"></label>
      <label>Вес, кг (необязательно)<input name="weight" type="number" min="0.1" max="1000" step="any" value="${e?.weight ?? ''}"></label></div>
      <output id="sleep-duration"></output>
      <label>Побочные эффекты<textarea name="effects" maxlength="5000">${esc(e?.effects)}</textarea></label>
      <label>Заметки<textarea name="notes" maxlength="10000">${esc(e?.notes)}</textarea></label></div>
    <div class="actions"><button class="primary">Сохранить запись</button><output id="diary-save" class="muted" aria-live="polite">Изменения сохраняются автоматически.</output></div></form>`+episodesView(e,date);
}
function episodesView(entry,date) {
  const episodes = [...(entry?.episodes ?? [])].sort((a,b)=>a.time.localeCompare(b.time));
  return `<section class="card episodes"><h2>Отдельные события дня</h2>
    <p class="muted">Укажите время панической атаки или момента, когда ничего не хотелось делать. Добавьте ситуацию и свои наблюдения.</p>
    ${episodes.length ? episodes.map(item=>`<article class="card">
      <h3>${item.time} · ${episodeLabels[item.kind]}</h3>
      ${item.note ? '<p class="notes">'+esc(item.note)+'</p>' : ''}
      <div class="actions"><button data-action="episode-edit" data-id="${item.id}">Изменить</button>
      <button data-action="episode-remove" data-id="${item.id}">Удалить</button></div></article>`).join('') :
      '<p class="muted">Отдельных событий пока нет.</p>'}
    <form id="episode" class="stack" data-date="${date}">
      <div class="grid"><label>Событие<select name="kind">
        ${Object.entries(episodeLabels).map(([key,title])=>`<option value="${key}">${title}</option>`).join('')}
      </select></label><label>Время<input required type="time" name="time"></label></div>
      <label id="episode-note-label">Что происходило в этот момент?
      <textarea name="note" maxlength="2000" placeholder="Например, где я была и что происходило перед этим"></textarea></label>
      <div class="actions"><button class="primary" id="episode-save">Добавить событие</button>
      <button type="button" data-action="episode-cancel" id="episode-cancel" hidden>Отмена</button></div>
    </form></section>`;
}
const panicTotal = e => e.panic + (e.episodes ?? []).filter(item=>item.kind==='panic').length;
export const episodeHeads = ['Дата','Время','Событие','Ситуация и наблюдения'];
export const episodeRows = entries => entries.flatMap(([date,e])=>[...(e.episodes ?? [])]
  .sort((a,b)=>a.time.localeCompare(b.time)).map(item=>[date,item.time,episodeLabels[item.kind],item.note]));
export function duration(e) {
  const minutes = sleepMinutes(e);
  return minutes === null ? 'Продолжительность сна появится после ввода обоих значений.' : `Продолжительность сна · ${Math.floor(minutes/60)} ч ${minutes%60} мин`;
}
const table = (heads,rows) => '<div class="scroll"><table><thead><tr>'+heads.map(h=>'<th scope="col">'+esc(h)+'</th>').join('')+
  '</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(v=>'<td class="notes">'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
export const intakeHeads = ['Дата','Время','Препарат','Доза','Таблеток','Отметка'];
export const intakeRows = rows => rows.map(r=>[r.date,r.time,r.name,mg(r),r.tablets,statusLabel[r.status]]);
export const diaryHeads = ['Дата',...Object.values(metrics),'Засыпание','Пробуждение','Сон, мин','Панические атаки','Вес, кг','Побочные эффекты','Заметки'];
export const diaryRows = entries => entries.map(([date,e])=>[date,...Object.keys(metrics).map(k=>e.scores[k]),e.sleep,e.wake,sleepMinutes(e),panicTotal(e),e.weight,e.effects,e.notes]);
export const shiftHeads = ['Дата','Препарат','Действующие приёмы'];
export const shiftRows = shifts => shifts.map(s=>[s.date,s.name,doseList(s.doses,s.strength)]);
const clock = value => value ? Number(value.slice(0,2))+Number(value.slice(3))/60 : null;
export function charts(data) {
  const series = [...Object.entries(metrics).map(([key,title]) => [title,e=>e.scores[key],10]),
    ['Продолжительность сна, ч',e=>sleepMinutes(e) === null ? null : sleepMinutes(e)/60],
    ['Засыпание, час',e=>clock(e.sleep),24],['Пробуждение, час',e=>clock(e.wake),24],
    ['Панические атаки',panicTotal],['Вес, кг',e=>e.weight]];
  return series.map(([title,get,limit]) => {
    const points = data.diary.map(([d,e])=>[d,get(e)]).filter(([,v])=>v!==null);
    if (!points.length) return `<article class="card"><h3>${title}</h3><p class="muted">Нет записей за период.</p></article>`;
    const max = limit ?? points.reduce((top,[,v])=>Math.max(top,Math.ceil(v)),1);
    const x = d => 36 + days(data.dates[0],d)/Math.max(1,data.dates.length-1)*420;
    const y = v => 110 - v/max*94;
    const dots = points.map(([d,v])=>`<circle cx="${x(d)}" cy="${y(v)}" r="3"><title>${d} · ${number(v)}</title></circle>`).join('');
    const lines = [...new Set(data.shifts.map(s=>s.date))].map(d=>`<line class="change" x1="${x(d)}" y1="13" x2="${x(d)}" y2="110"><title>Изменение схемы · ${d}</title></line>`).join('');
    const axis = [0,max/2,max].map(v=>`<text x="0" y="${y(v)+4}">${number(v)}</text><line class="gridline" x1="34" y1="${y(v)}" x2="458" y2="${y(v)}"/>`).join('');
    return `<article class="card"><h3>${title}</h3><svg class="chart" viewBox="0 0 470 135" role="img" aria-label="${title}">
      ${axis}${lines}<polyline class="trace" points="${points.map(([d,v])=>x(d)+','+y(v)).join(' ')}"/>${dots}</svg>
      <div class="row between muted"><small>${data.dates[0]}</small><small>${data.dates.at(-1)}</small></div></article>`;
  }).join('');
}
export function stats(data,from,to) {
  const skipped = data.eligible.filter(r=>r.status==='skipped').length;
  const blank = data.eligible.length-data.taken-skipped;
  const adherence = data.eligible.length ? number(Math.round(1000*data.taken/data.eligible.length)/10)+' %' : '—';
  const weekly = new Map(data.dates.filter((_,i)=>i%7===0).map(d=>[d,[]]));
  for (const [d,e] of data.diary) weekly.get(addDays(from,7*Math.floor(days(from,d)/7))).push(e);
  const weekRows = [...weekly].map(([d,entries]) => [d+' — '+(addDays(d,6)<to?addDays(d,6):to),...Object.keys(metrics).map(k=>{
    const values=entries.map(e=>e.scores[k]).filter(n=>n!==null);
    return values.length ? number(Math.round(values.reduce((a,b)=>a+b,0)/values.length*10)/10) : '—';
  })]);
  return hero('Отчёт о лечении',esc(displayDate(from))+' — '+esc(displayDate(to)))+
    `<form id="period" class="row no-print">${dateField('from','С даты',from,'required')}${dateField('to','По дату',to,'required')}<button>Показать</button></form>
    <div class="actions no-print"><button class="primary" data-action="print">Печать / PDF</button><button data-action="csv">CSV</button><button data-action="report-json">JSON</button></div>
    <section class="card"><h2>Соблюдение схемы · ${adherence}</h2><p>Принято ${data.taken} · пропущено ${skipped} · без отметки ${blank}</p><small>Процент учитывает приёмы, время которых уже наступило, и приёмы с отметкой.</small></section>
    <section class="card long"><h2>Изменения схемы</h2>${data.shifts.length?table(shiftHeads,shiftRows(data.shifts)):'<p>За период изменений не было.</p>'}</section>
    <section><h2>Динамика самочувствия</h2><p class="muted">Пунктир отмечает даты изменений схемы.</p><div class="grid">${charts(data)}</div></section>
    <section class="card long"><h2>Средние баллы по неделям</h2>${table(['Неделя',...Object.values(metrics)],weekRows)}</section>
    <section class="card long"><h2>Запланированные и фактические приёмы</h2>${data.rows.length?table(intakeHeads,intakeRows(data.rows)):'<p>За период приёмов нет.</p>'}</section>
    <section class="card long"><h2>История побочных эффектов</h2>${data.diary.some(([,e])=>e.effects.trim()) ? table(['Дата','Побочные эффекты'],data.diary.filter(([,e])=>e.effects.trim()).map(([d,e])=>[d,e.effects])) : '<p>За период побочные эффекты не записаны.</p>'}</section>
    <section class="card long"><h2>Отдельные события дневника</h2>${episodeRows(data.diary).length ?
      table(episodeHeads,episodeRows(data.diary)) : '<p>За период отдельных событий нет.</p>'}</section>
    <section class="card long"><h2>Записи дневника</h2>${data.diary.length ? diaryRows(data.diary).map(([date,...values])=>
      `<article class="card"><h3>${displayDate(date)}</h3><dl class="reading">${values.map((v,i)=>v === null || v === '' ? '' :
        `<div><dt>${diaryHeads[i+1]}</dt><dd class="notes">${esc(v)}</dd></div>`).join('')}</dl></article>`).join(''):'<p>За период записей нет.</p>'}</section>`;
}
export function settings(state,installReady) {
  return hero('Настройки','Данные хранятся в этом браузере на вашем устройстве.')+
    `<section class="card"><h2>Резервная копия</h2><p>JSON-копия содержит все записи. Восстановление заменяет данные приложения.</p>
    <div class="actions"><button data-action="backup">Скачать копию</button><button data-action="pick-backup">Восстановить из файла</button><input hidden type="file" id="backup-file" accept=".json,application/json"></div></section>
    <section class="card"><h2>Установка на Android</h2><p>Откройте приложение в Chrome и выберите «Установить приложение» в меню браузера.</p>
    ${installReady?'<button data-action="install">Установить приложение</button>':''}<p id="offline-state" class="muted"></p></section>
    <section class="card"><h2>Напоминания</h2><p>Уведомления приложения работают, пока оно открыто. Для напоминаний после закрытия импортируйте расписание в календарь.</p>
    <button data-action="reminders" aria-pressed="${state.reminders}">${state.reminders?'Выключить уведомления':'Включить уведомления'}</button></section>
    <form id="calendar" class="card stack"><h2>Экспорт в календарь</h2><div class="grid">
    ${dateField('from','С даты',today(),'required')}${dateField('to','По дату',addDays(today(),27),'required')}
    <label>Уведомить за, минут<input type="number" name="alarm" min="0" max="1440" value="0" required></label></div>
    <label class="row"><input type="checkbox" name="private" checked>Скрыть названия и дозировки в календаре</label>
    <p class="muted">При изменении схемы удалите прежние события выбранного периода в календаре и импортируйте новый файл.</p>
    <div><button class="primary">Скачать календарь (.ics)</button></div></form>`;
}