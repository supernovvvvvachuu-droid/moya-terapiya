export const metrics = {
  anxiety:'Тревожность', social:'Социальная тревожность', mood:'Настроение',
  irritability:'Раздражительность', focus:'Концентрация внимания', energy:'Энергичность',
  sleepy:'Сонливость', appetite:'Аппетит', motivation:'Мотивация'
};
export const dayMs = 86400000;
export function today() {
  const d = new Date();
  return [d.getFullYear(), d.getMonth()+1, d.getDate()].map(n => String(n).padStart(2,'0')).join('-');
}
export const addDays = (date, n) => new Date(Date.parse(date) + n * dayMs).toISOString().slice(0,10);
export const days = (a,b) => Math.round((Date.parse(b) - Date.parse(a))/dayMs);
export const validDate = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d)) && addDays(d,0) === d;
export const validTime = t => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
export const displayDate = (d, options = {day:'numeric', month:'long', year:'numeric'}) =>
  new Intl.DateTimeFormat('ru-RU',{...options,timeZone:'UTC'}).format(new Date(d));
export const number = n => new Intl.NumberFormat('ru-RU',{maximumFractionDigits:6}).format(n);
export const fresh = () => ({version:1, meds:[], logs:{}, diary:{}, reminders:false});
const finite = (n,min,max) => typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max;
const integer = (n,min,max) => Number.isInteger(n) && finite(n,min,max);
const string = (s,max) => typeof s === 'string' && s.length <= max;
const object = value => value && typeof value === 'object' && !Array.isArray(value);
const idPattern = /^[a-zA-Z0-9-]{1,80}$/;
function requireValue(condition) {
  if (!condition) throw new Error('Проверьте поля и формат данных.');
}
export function normalizePlan(value) {
  requireValue(object(value) && string(value.name,120) && value.name.trim() &&
    finite(value.strength,0.000001,1000000) && validDate(value.from) &&
    (value.until === null || (validDate(value.until) && value.until >= value.from)) &&
    Array.isArray(value.stages) && value.stages.length > 0 && value.stages.length <= 100);
  const stages = value.stages.map((s,i) => {
    requireValue(object(s) && integer(s.week,1,520) && (i ? s.week > value.stages[i-1].week : s.week === 1) &&
      Array.isArray(s.doses) && s.doses.length <= 24);
    requireValue(!value.until || addDays(value.from,(s.week-1)*7) <= value.until);
    const times = new Set();
    const doses = s.doses.map(d => {
      requireValue(object(d) && validTime(d.time) && !times.has(d.time) && finite(d.tablets,0.000001,1000));
      times.add(d.time);
      return {time:d.time,tablets:d.tablets};
    }).sort((a,b) => a.time.localeCompare(b.time));
    return {week:s.week,doses};
  });
  return {name:value.name.trim(),strength:value.strength,from:value.from,until:value.until,stages};
}
export function planAt(med,date) {
  return med.plans.findLast(p => p.from <= date);
}
export function dosesAt(med,date) {
  const p = planAt(med,date);
  if (!p || (p.until && p.until < date)) return [];
  const week = Math.floor(days(p.from,date)/7)+1;
  return p.stages.findLast(s => s.week <= week).doses;
}
export const doseKey = (id,date,time) => [id,date,time].join('|');
export function schedule(state,date) {
  return state.meds.flatMap(med => {
    const plan = planAt(med,date);
    return dosesAt(med,date).map(({time,tablets}) => {
      const key = doseKey(med.id,date,time);
      return {key,id:med.id,date,time,tablets,name:plan.name,strength:plan.strength,status:state.logs[key] || 'pending'};
    });
  }).sort((a,b) => a.time.localeCompare(b.time));
}
export function changes(med) {
  const boundaries = med.plans.flatMap(p => [...p.stages.map(s => addDays(p.from,7*(s.week-1))),
    ...(p.until ? [addDays(p.until,1)] : [])]);
  const signature = (d) => {
    const strength = planAt(med,d)?.strength;
    return JSON.stringify(dosesAt(med,d).map(x => [x.time,x.tablets,strength]));
  };
  return [...new Set(boundaries)].sort().filter(d => signature(d) !== signature(addDays(d,-1)));
}
export function required(med,from,to) {
  if (to < from) return 0;
  const boundaries = [from,...changes(med).filter(d => d > from && d <= to),addDays(to,1)];
  return boundaries.slice(0,-1).reduce((sum,d,i) =>
    sum + days(d,boundaries[i+1])*dosesAt(med,d).reduce((n,x) => n+x.tablets,0),0);
}
export function stock(state,med) {
  return med.stock - Object.entries(state.logs).reduce((sum,[key,status]) => {
    const [id,date,time] = key.split('|');
    return status === 'taken' && id === med.id ? sum+(dosesAt(med,date).find(d => d.time === time)?.tablets || 0) : sum;
  },0);
}
export const mg = row => number(row.strength * row.tablets) + ' мг';
export const sleepMinutes = entry => validTime(entry.sleep) && validTime(entry.wake)
  ? (clockMinutes(entry.wake)-clockMinutes(entry.sleep)+1440)%1440 : null;
const clockMinutes = t => Number(t.slice(0,2))*60+Number(t.slice(3));
export const episodeLabels = {panic:'Паническая атака', low:'Ничего не хотелось делать'};
export const blankDiary = () => ({scores:Object.fromEntries(Object.keys(metrics).map(key=>[key,null])),
  weight:null,panic:0,sleep:'',wake:'',effects:'',notes:'',episodes:[]});
export function normalizeEpisode(item) {
  requireValue(object(item) && typeof item.id === 'string' && idPattern.test(item.id) &&
    Object.hasOwn(episodeLabels,item.kind) && validTime(item.time) && string(item.note,2000));
  return {id:item.id,kind:item.kind,time:item.time,note:item.note};
}
export function restore(value) {
  requireValue(object(value) && value.version === 1 && Array.isArray(value.meds) &&
    object(value.logs) && object(value.diary) && typeof value.reminders === 'boolean');
  const ids = new Set();
  const meds = value.meds.map(m => {
    requireValue(object(m) && typeof m.id === 'string' && idPattern.test(m.id) && !ids.has(m.id) &&
      finite(m.stock,0,Number.MAX_SAFE_INTEGER) && Array.isArray(m.plans) && m.plans.length > 0);
    ids.add(m.id);
    const plans = m.plans.map(normalizePlan);
    requireValue(plans.every((p,i) => !i || p.from > plans[i-1].from));
    return {id:m.id,stock:m.stock,plans};
  });
  const byId = new Map(meds.map(m => [m.id,m]));
  const logs = {};
  for (const [key,status] of Object.entries(value.logs)) {
    const parts = key.split('|');
    const [id,date,time] = parts;
    requireValue(parts.length === 3 && byId.has(id) && validDate(date) && validTime(time) &&
      ['taken','skipped'].includes(status) && dosesAt(byId.get(id),date).some(d => d.time === time));
    logs[key] = status;
  }
  const diary = {};
  for (const [date,e] of Object.entries(value.diary)) {
    requireValue(validDate(date) && object(e) && object(e.scores) && integer(e.panic,0,1000) &&
      (e.weight === null || finite(e.weight,0.1,1000)) && (e.sleep === '' || validTime(e.sleep)) &&
      (e.wake === '' || validTime(e.wake)) && string(e.effects,5000) && string(e.notes,10000));
    const scores = {};
    for (const key of Object.keys(metrics)) {
      requireValue(e.scores[key] === null || integer(e.scores[key],0,10));
      scores[key] = e.scores[key];
    }
    const rawEpisodes = e.episodes === undefined ? [] : e.episodes;
    requireValue(Array.isArray(rawEpisodes) && rawEpisodes.length <= 200);
    const episodes = rawEpisodes.map(normalizeEpisode);
    requireValue(new Set(episodes.map(item=>item.id)).size === episodes.length);
    diary[date] = {scores,weight:e.weight,panic:e.panic,sleep:e.sleep,wake:e.wake,effects:e.effects,notes:e.notes,
      ...(e.episodes === undefined ? {} : {episodes})};
  }
  return {version:1,meds,logs,diary,reminders:value.reminders};
}
export function report(state,from,to) {
  if (!validDate(from) || !validDate(to) || days(from,to) < 0 || days(from,to) > 3659)
    throw new Error('Выберите период от 1 до 3660 дней.');
  const dates = Array.from({length:days(from,to)+1},(_,i) => addDays(from,i));
  const rows = dates.flatMap(d => schedule(state,d));
  const todayDate = today();
  const eligible = rows.filter(r => r.status !== 'pending' || new Date(r.date+'T'+r.time) <= new Date());
  const taken = eligible.filter(r => r.status === 'taken').length;
  return {dates, rows, eligible, taken, todayDate,
    diary:dates.filter(d => state.diary[d]).map(d => [d,state.diary[d]]),
    shifts:state.meds.flatMap(m => changes(m).filter(d => d >= from && d <= to).map(date => ({
      date,name:planAt(m,date).name,doses:dosesAt(m,date),strength:planAt(m,date).strength
    }))).sort((a,b) => a.date.localeCompare(b.date))
  };
}
export function csv(rows) {
  return '\uFEFF'+rows.map(row => row.map(value => {
    let v = String(value ?? '');
    if (typeof value !== 'number' && /^[\s]*[=+@-]|^[\t\r\n]/.test(v)) v = "'"+v;
    return '"'+v.replaceAll('"','""')+'"';
  }).join(';')).join('\r\n');
}
function icsText(v) {
  return v.replaceAll('\\','\\\\').replace(/\r\n|\r|\n/g,'\\n').replaceAll(';','\\;').replaceAll(',','\\,');
}
function fold(line) {
  const encoder = new TextEncoder();
  let result = '', size = 0;
  for (const char of line) {
    const length = encoder.encode(char).length;
    if (size+length > 75) { result += '\r\n '; size = 1; }
    result += char; size += length;
  }
  return result;
}
export function calendar(rows,alarm,privateTitle) {
  const stamp = new Date().toISOString().replace(/[-:]|\.\d{3}/g,'');
  const lines = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Moya Terapiya//Schedule//RU','CALSCALE:GREGORIAN'];
  for (const r of rows) {
    const title = privateTitle ? 'Приём препарата' : r.name+' · '+mg(r);
    lines.push('BEGIN:VEVENT','UID:'+r.key.replaceAll('|','-')+'@moya-terapiya.local','DTSTAMP:'+stamp,
      'DTSTART:'+r.date.replaceAll('-','')+'T'+r.time.replace(':','')+'00','DURATION:PT5M','SUMMARY:'+icsText(title),
      'BEGIN:VALARM','TRIGGER:'+(alarm ? '-PT'+alarm+'M' : 'PT0M'),'ACTION:DISPLAY','DESCRIPTION:'+icsText(title),
      'END:VALARM','END:VEVENT');
  }
  return [...lines,'END:VCALENDAR',''].map(fold).join('\r\n');
}