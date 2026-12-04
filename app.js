import {metrics,today,addDays,validDate,fresh,normalizePlan,restore,schedule,stock,report,csv,calendar,blankDiary,normalizeEpisode} from './core.js';
import {connect,read,update} from './storage.js';
import {home,treatment,diary,stats,settings,stageEditor,doseEditor,duration,
  intakeHeads,intakeRows,diaryHeads,diaryRows,shiftHeads,shiftRows,episodeHeads,episodeRows} from './views.js';

const screen = document.querySelector('#screen');
const nav = document.querySelector('#nav');
const toast = document.querySelector('#toast');
const pages = {
  home:['Главная','M3 10l9-7 9 7v10H3z M9 20v-6h6v6'],
  treatment:['Лечение','M8 16l8-8 M6 18a5.7 5.7 0 010-8l4-4a5.7 5.7 0 018 8l-4 4a5.7 5.7 0 01-8 0z'],
  diary:['Дневник','M5 3h14v18H5z M8 8h8 M8 12h8 M8 16h5'],
  stats:['Статистика','M4 20h17 M7 16v-4 M12 16V8 M17 16V4'],
  settings:['Настройки','M4 6h16 M4 12h16 M4 18h16 M8 4v4 M15 10v4 M10 16v4']
};
let db, state, installEvent, serviceWorker, timer;
let page = 'home', homeDate = today(), diaryDate = today(), lastLocalDay = today(), edit = '';
let from = addDays(today(),-27), to = today();
const notified = new Set();

function message(text) {
  toast.textContent = text;
  clearTimeout(timer);
  timer = setTimeout(()=>toast.textContent='',4500);
}
function fail(error) {
  console.error(error);
  message(error?.message || 'Не удалось выполнить действие.');
}
function go(next) {
  page = next;
  render();
  window.scrollTo(0,0);
  screen.focus();
}
function render() {
  nav.innerHTML = Object.entries(pages).map(([id,[label,path]]) =>
    `<button data-page="${id}" ${page===id?'aria-current="page"':''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>${label}</button>`).join('');
  if (page==='home') screen.innerHTML = home(state,homeDate);
  if (page==='treatment') screen.innerHTML = treatment(state,edit);
  if (page==='diary') { screen.innerHTML = diary(state,diaryDate); screen.querySelector('#diary').dataset.date=diaryDate; showSleep(); }
  if (page==='stats') screen.innerHTML = stats(report(state,from,to),from,to);
  if (page==='settings') {
    screen.innerHTML = settings(state,!!installEvent);
    screen.querySelector('#offline-state').textContent = serviceWorker ? 'Приложение готово к работе без интернета.' :
      'Офлайн-кэш ещё не готов. Для установки нужен HTTPS или localhost.';
  }
}
function showSleep() {
  const form = screen.querySelector('#diary');
  form.querySelector('#sleep-duration').textContent = duration({sleep:form.elements.sleep.value,wake:form.elements.wake.value});
}
async function mutate(change,success) {
  state = await update(db,fresh,change);
  render();
  if (success) message(success);
}
function download(name,contents,type) {
  const url = URL.createObjectURL(new Blob([contents],{type}));
  const link = Object.assign(document.createElement('a'),{href:url,download:name});
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
const writeJSON = (name,obj) => download(name,JSON.stringify(obj,null,2),'application/json');
async function openFile(input) {
  const file = input.files[0];
  if (!file) return;
  if (file.size > 20*1024*1024) throw new Error('Файл должен быть меньше 20 МБ.');
  let value;
  try { value = JSON.parse((await file.text()).replace(/^\uFEFF/,'')); }
  catch { throw new Error('Не удалось прочитать JSON. Проверьте формат файла.'); }
  if (input.id==='backup-file') {
    const restored = restore(value);
    if (confirm('Заменить все текущие данные записями из резервной копии?')) {
      edit = '';
      await mutate(()=>restored,'Данные восстановлены.');
    }
  } else {
    if (value?.version !== 1 || !Array.isArray(value.medications) || !value.medications.length || value.medications.length>100)
      throw new Error('Ожидается назначение версии 1 с массивом medications. Формат описан в README.');
    const meds = value.medications.map(entry => {
      const initialStock = entry?.stock ?? 0;
      if (typeof initialStock !== 'number' || !Number.isFinite(initialStock) || initialStock<0 || initialStock>10000000)
        throw new Error('Проверьте остаток таблеток в файле.');
      return {id:crypto.randomUUID(),stock:initialStock,plans:[normalizePlan({...entry,until:entry?.until ?? null})]};
    });
    if (confirm('Добавить препаратов из файла: '+meds.length+'?')) {
      edit = '';
      await mutate(data=>({...data,meds:[...data.meds,...meds]}),'Назначение добавлено.');
    }
  }
  input.value = '';
}
function exportReport(format) {
  const data = report(state,from,to);
  if (format==='csv') {
    const rows = [['Отчёт о лечении',from,to],[],
      ['Соблюдение схемы, %','Принято','Пропущено','Без отметки'],
      [data.eligible.length ? Math.round(1000*data.taken/data.eligible.length)/10 : '',data.taken,
        data.eligible.filter(r=>r.status==='skipped').length,data.eligible.filter(r=>r.status==='pending').length],[],
      ['Приёмы'],intakeHeads,...intakeRows(data.rows),[],['Изменения схемы'],shiftHeads,...shiftRows(data.shifts),
      [],['Дневник'],diaryHeads,...diaryRows(data.diary),[],['Отдельные события'],episodeHeads,...episodeRows(data.diary)];
    download('otchet-'+from+'_'+to+'.csv',csv(rows),'text/csv;charset=utf-8');
  } else writeJSON('otchet-'+from+'_'+to+'.json',{version:1,from,to,
    adherence:{taken:data.taken,due:data.eligible.length,percent:data.eligible.length?100*data.taken/data.eligible.length:null},
    intakes:data.rows,changes:data.shifts,diary:Object.fromEntries(data.diary)});
}
async function click(event) {
  const button = event.target.closest('button');
  if (!button || !state) return;
  const {action,key,status,id} = button.dataset;
  if (button.dataset.page) return go(button.dataset.page);
  if (action==='new' || action==='edit') {
    edit = id || 'new';
    render();
    screen.querySelector('#plan').scrollIntoView({block:'start'});
  }
  if (action==='cancel') { edit=''; render(); }
  if (action==='pick-plan') screen.querySelector('#plan-file').click();
  if (action==='pick-backup') screen.querySelector('#backup-file').click();
  if (action==='add-stage') screen.querySelector('#stages').insertAdjacentHTML('beforeend',stageEditor());
  if (action==='add-dose') button.closest('.stage').querySelector('.doses').insertAdjacentHTML('beforeend',doseEditor());
  if (action==='remove-stage') button.closest('.stage').remove();
  if (action==='remove-dose') button.closest('.dose').remove();
  if (action==='mark') await mutate(data=>{
    const [,date] = key.split('|');
    if (date>today() || !schedule(data,date).some(r=>r.key===key)) throw new Error('Расписание изменилось. Откройте дату заново.');
    if (data.logs[key]===status) delete data.logs[key];
    else data.logs[key]=status;
    return data;
  },'Отметка сохранена.');
  if (action==='mark-all') {
    const date=homeDate;
    const due = data=>schedule(data,date).filter(r=>r.status==='pending' && new Date(r.date+'T'+r.time)<=new Date());
    const rows=due(state);
    if (!rows.length || !confirm('Подтвердите, что вы приняли все дозы без отметки, время которых уже наступило. Количество приёмов: '+rows.length+'.')) return;
    const keys=new Set(rows.map(r=>r.key));
    await mutate(data=>{
      for (const row of due(data)) if (keys.has(row.key)) data.logs[row.key]='taken';
      return data;
    },'Приёмы отмечены.');
  }
  if (action==='episode-edit' || action==='episode-cancel') {
    const form=screen.querySelector('#episode');
    const item=state.diary[diaryDate]?.episodes?.find(entry=>entry.id===id);
    form.reset();
    form.dataset.id=item?.id ?? '';
    if (item) for (const key of ['kind','time','note']) form.elements[key].value=item[key];
    form.querySelector('#episode-save').textContent=item?'Сохранить событие':'Добавить событие';
    form.querySelector('#episode-cancel').hidden=!item;
    if (item) form.elements.time.focus();
  }
  if (action==='episode-remove' && confirm('Удалить эту отдельную запись из дневника?')) {
    const date=diaryDate;
    await mutate(data=>{
      const entry=data.diary[date];
      if (entry) entry.episodes=(entry.episodes ?? []).filter(item=>item.id!==id);
      return data;
    },'Событие удалено.');
  }
  if (action==='backup') writeJSON('moya-terapiya-'+today()+'.json',await read(db) ?? fresh());
  if (action==='csv' || action==='report-json') exportReport(action);
  if (action==='print') window.print();
  if (action==='install' && installEvent) {
    await installEvent.prompt();
    installEvent=null;
    render();
  }
  if (action==='reminders') {
    if (!state.reminders) {
      if (!('Notification' in window) || !serviceWorker) throw new Error('Уведомления пока недоступны. Можно экспортировать расписание в календарь.');
      if (await Notification.requestPermission()!=='granted') throw new Error('Разрешите уведомления в настройках браузера.');
    }
    await mutate(data=>({...data,reminders:!data.reminders}),'Настройка сохранена.');
    await checkReminders();
  }
}
function planFrom(form,fields) {
  return normalizePlan({name:fields.get('name'),strength:Number(fields.get('strength')),from:fields.get('from'),
    until:fields.get('until') || null,stages:[...form.querySelectorAll('.stage')].map(stage=>({
      week:Number(stage.querySelector('[name=week]').value),
      doses:[...stage.querySelectorAll('.dose')].map(dose=>({
        time:dose.querySelector('[name=time]').value,tablets:Number(dose.querySelector('[name=tablets]').value)
      }))
    })).sort((a,b)=>a.week-b.week)});
}
async function saveDiary(form,explicit=false) {
  const output=form.querySelector('#diary-save');
  if (!form.checkValidity()) { output.textContent='Исправьте выделенные поля для сохранения.'; return; }
  const fields=new FormData(form);
  const date=form.dataset.date;
  if (!validDate(date) || date>today()) throw new Error('Выберите сегодняшнюю или прошедшую дату.');
  const scores=Object.fromEntries(Object.keys(metrics).map(k=>[k,fields.get(k)===''?null:Number(fields.get(k))]));
  const entry={scores,sleep:fields.get('sleep'),wake:fields.get('wake'),panic:Number(fields.get('panic')),
    weight:fields.get('weight')===''?null:Number(fields.get('weight')),effects:fields.get('effects').trim(),notes:fields.get('notes').trim()};
  try {
    state=await update(db,fresh,data=>{data.diary[date]={...data.diary[date],...entry};return data;});
    output.textContent='Запись сохранена.';
    if (explicit) message('Запись сохранена.');
  } catch(error) {
    output.textContent='Изменения не сохранились. Попробуйте ещё раз.';
    throw error;
  }
}
async function submit(event) {
  event.preventDefault();
  const form = event.target;
  const fields = new FormData(form);
  if (form.id==='plan') {
    const plan = planFrom(form,fields);
    const id = edit;
    await mutate(data=>{
      if (id==='new') data.meds.push({id:crypto.randomUUID(),stock:Number(fields.get('stock')),plans:[plan]});
      else {
        const med = data.meds.find(m=>m.id===id);
        const latest = med?.plans.at(-1);
        if (!latest || plan.from<today() || plan.from<latest.from || (plan.from===latest.from && latest.from<=today())) throw new Error('Выберите дату не раньше текущей и последней версии.');
        if (Object.keys(data.logs).some(key=>{const [keyId,date]=key.split('|');return keyId===id && date>=plan.from;}))
          throw new Error('На эту дату уже есть отметки. Укажите более позднюю дату изменений.');
        if (plan.from===latest.from) med.plans.pop();
        med.plans.push(plan);
      }
      return data;
    },'Схема сохранена.');
    edit='';
    render();
  }
  if (form.matches('.stock-form')) await mutate(data=>{
    const med = data.meds.find(m=>m.id===form.dataset.id);
    if (!med) throw new Error('Препарат не найден.');
    med.stock += Number(fields.get('stock'))-stock(data,med);
    return data;
  },'Остаток обновлён.');
  if (form.id==='diary') await saveDiary(form,true);
  if (form.id==='episode') {
    const date=form.dataset.date;
    const editing=form.dataset.id;
    if (!validDate(date) || date>today()) throw new Error('Выберите сегодняшнюю или прошедшую дату.');
    const item=normalizeEpisode({id:editing || crypto.randomUUID(),kind:fields.get('kind'),
      time:fields.get('time'),note:fields.get('note').trim()});
    await mutate(data=>{
      const entry=data.diary[date] ??= blankDiary();
      const episodes=entry.episodes ??= [];
      const index=episodes.findIndex(previous=>previous.id===item.id);
      if (editing && index<0) throw new Error('Эта запись уже удалена.');
      if (index>=0) episodes[index]=item;
      else {
        if (episodes.length>=200) throw new Error('Достигнут предел записей на один день.');
        episodes.push(item);
      }
      return data;
    },'Событие сохранено.');
  }
  if (form.id==='period') {
    report(state,fields.get('from'),fields.get('to'));
    from=fields.get('from');to=fields.get('to');render();
  }
  if (form.id==='calendar') {
    const start=fields.get('from'), end=fields.get('to');
    const data=report(state,start,end);
    if (!data.rows.length) throw new Error('В выбранном периоде нет запланированных приёмов.');
    download('raspisanie-'+start+'_'+end+'.ics',calendar(data.rows,Number(fields.get('alarm')),fields.has('private')),'text/calendar;charset=utf-8');
  }
}
async function changed(event) {
  const field=event.target;
  if (field.type==='file') {
    try { await openFile(field); } finally { field.value=''; }
  }
  if (field.name==='home-date' && validDate(field.value)) {homeDate=field.value; render();}
  if (field.name==='diary-date' && validDate(field.value) && field.value<=today()) {
    const date=field.value;
    state=await read(db) ?? fresh();
    if (page==='diary' && field.isConnected) {diaryDate=date;render();}
  }
}
async function checkReminders() {
  const now=new Date();
  const date=today();
  if (lastLocalDay!==date) {
    if (homeDate===lastLocalDay) homeDate=date;
    lastLocalDay=date;
    if (page==='home') render();
  }
  if (!state?.reminders || !serviceWorker || Notification.permission!=='granted') return;
  for (const row of schedule(state,date)) {
    const delay=now-new Date(row.date+'T'+row.time);
    if (row.status==='pending' && delay>=0 && delay<60000 && !notified.has(row.key)) {
      notified.add(row.key);
      await serviceWorker.showNotification('Плановый приём', {body:'Откройте «Мою терапию», чтобы свериться с расписанием.',tag:row.key,icon:'./icon-192.png'});
    }
  }
}

window.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault();
  installEvent=event;
  if (state && page==='settings') render();
});
document.addEventListener('click',event=>click(event).catch(fail));
document.addEventListener('submit',event=>submit(event).catch(fail));
document.addEventListener('change',event=>changed(event).catch(fail));
screen.addEventListener('input',event=>{
  const field=event.target;
  if (field.form?.id==='diary' && field.name!=='diary-date') {
    if (field.name==='sleep' || field.name==='wake') showSleep();
    saveDiary(field.form).catch(fail);
  }
});
document.addEventListener('visibilitychange',()=>{
  if (!document.hidden && db) read(db).then(latest=>{
    state=latest ?? fresh();
    if (page==='home' || page==='stats') render();
    return checkReminders();
  }).catch(fail);
});
async function start() {
  try {
    db=await connect();
    state=await read(db) ?? fresh();
    render();
  } catch (error) {
    console.error(error);
    screen.textContent='Не удалось открыть локальное хранилище. Проверьте настройки браузера и перезагрузите страницу.';
    return;
  }
  if ('serviceWorker' in navigator) {
    try {
      await navigator.serviceWorker.register('./sw.js');
      serviceWorker=await navigator.serviceWorker.ready;
      if (page==='settings') render();
      await checkReminders();
    } catch (error) { console.error(error); }
  }
}
start();
setInterval(()=>checkReminders().catch(fail),15000);