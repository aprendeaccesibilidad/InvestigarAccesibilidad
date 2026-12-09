(() => {
 'use strict';
 const $ = id => document.getElementById(id);
 const base = 'datos/';
 const requested = new URLSearchParams(location.search).get('estudio');
 const id = ['E2','ET.2'].includes(requested) ? 'ET.2' : 'E3.1';
 const oldIds = {'E3.1':'E1','ET.2':'E2'};
 const studyTitles = {
  'E1.1':'Perfil de usuario','E2.1':'Perfil académico','E3.1':'Profesionales','E4.1':'Organización',
  'ET.1':'Competencias','ET.2':'Casos WCAG','ET.3':'IA y accesibilidad'
 };
 const personalStorage = 'iad:fase1:codigo';
 const randomProof = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
  .replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
 let submissionProof = randomProof();
 let fixedRequest = null;
 let personalCode = '';
 let organizationCode = '';
 let edition = '';
 const repeating = new URLSearchParams(location.search).get('repetir') === '1';
 let submissionId = crypto.randomUUID();
 let restoringDraft = false;
 let contactDraft = null;
 let studySent = false;
 let caseFeedback = null;
 const stepLabel = index => 'Paso '+(index+(id==='ET.2'?0:1))+' de '+(groups.length-(id==='ET.2'?1:0));
 const compactLayout = matchMedia('(max-width: 1024px)');
 const view = name => {
  for (const panel of ['study-introduction','study-wizard','study-completion']) $(panel).hidden = panel !== name;
  document.body.classList.toggle('study-in-progress', name === 'study-wizard');
 };
 const read = (key, fallback) => { try { return JSON.parse(sessionStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
 const write = (key, value) => { try { sessionStorage.setItem(key, JSON.stringify(value)); } catch { return false; } return true; };
 const remove = key => { try { sessionStorage.removeItem(key); } catch {} };
 const text = (target, value) => { $(target).textContent = value || ''; };
 const heading = (target, value) => window.escribirTextoDelPortal($(target),value);
 const el = (tag, value, attrs = {}) => {
  const node = document.createElement(tag);
  if (value) node.textContent = value;
  for (const [key, val] of Object.entries(attrs)) node.setAttribute(key,val);
  return node;
 };
 const idKey = 'iad:fase1:participante';
 const storedParticipant = read(idKey, '');
 const participant = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(storedParticipant) ? storedParticipant : crypto.randomUUID();
 const contactKey = 'iad:fase1:correo:'+participant;
 const latestSubmissionKey = studyId => 'iad:fase1:ultimo-envio:'+studyId+':'+participant;
 let endpoint, study, final, countries, versions, draftKey, answers = {}, reused = {}, commonPairs = [], groups = [], step = 0, furthest = 0, started = false, sending = false, lastFocusId='', previousCompletion=null;
 const controls = new Map();

 function confirmedContactFrom(studyId) {
  const saved=read(contactKey,null);
  const latestSubmission=read(latestSubmissionKey(studyId),'') || read(latestSubmissionKey(oldIds[studyId]),'');
  if (!saved || typeof saved!=='object' || saved.consent!==true ||
      ![studyId,oldIds[studyId]].includes(saved.studyId) || typeof saved.email!=='string' || saved.submissionId!==latestSubmission ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(saved.email)) return '';
  return saved.email;
 }

 function confirmedContactEmail() {
  return confirmedContactFrom('E3.1') || confirmedContactFrom('ET.2');
 }

 async function load(name) {
  const result = await fetch(base + name, {cache:'no-store'});
  const file = name.split('?')[0];
  if (!result.ok) throw new Error('No se pudo cargar el archivo '+file+'.');
  try {
   return await result.json();
  } catch {
   throw new Error('El archivo '+file+' contiene un error de formato JSON.');
  }
 }

 async function send(data) {
  let response;
  try {
   response = await fetch(endpoint, {
    method: 'POST', credentials:'omit',
    headers: {'Content-Type':'text/plain;charset=UTF-8'}, body: JSON.stringify(data)
   });
  } catch {
   throw new Error('No se pudo conectar con el servicio que guarda las respuestas.');
  }
  if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) {
   throw new Error('El servicio no devolvió una confirmación válida de Google Sheets.');
  }
  const result = await response.json();
  if (!result.ok) {
   if (data.kind==='study' && result.message==='No se pudo validar la participación.') {
    throw new Error('El servicio de guardado rechazó la versión '+data.version+' de este cuestionario. El equipo debe actualizar la implementación de Apps Script.');
   }
   if (data.kind==='study' && result.message==='Revisa las opciones de P02.' &&
       typeof data.answers.P02 === 'string') {
    throw new Error('El servicio de guardado aún tiene la configuración anterior de «¿Cuál es tu situación actual?». Hay que actualizar Apps Script para aceptar una sola opción.');
   }
   const error = new Error(result.message || 'No se pudo guardar la respuesta.');
   error.retryable = result.retryable !== false;
   throw error;
  }
  return result;
 }

 function available(q) {
  if (!q.dynamicOptions) return q.options || [];
  const selected = [].concat(answers[q.dynamicOptions.sourceQuestion] || []);
  const ids = new Set(selected.flatMap(value => [].concat(q.dynamicOptions.map[value] || [])));
  return q.options.filter(option => ids.has(option.id));
 }

 function isVisible(q) {
  if (!q.visibility) return true;
  const rule = q.visibility;
  const found = [].concat(answers[rule.question] || []).some(value => rule.optionIds.includes(value));
  return rule.operator === 'notContains' ? !found : found;
 }

 function otherKey(q, option) { return q.id + '__' + option.id; }

 function optionsFor(q) {
  return q.type === 'country' ? [...q.options, ...countries] : q.options || [];
 }

 const idleLimitMs = 60000;
 let timing = {startedAt:null,activeMs:0,caseMs:{}};
 let lastSample = null;
 let lastInteraction = null;

 function measureActivity(now = performance.now()) {
  if (lastSample === null || lastInteraction === null) return;
  const elapsed = Math.max(0,Math.min(now,lastInteraction + idleLimitMs)-lastSample);
  timing.activeMs += elapsed;
  const caseId = groups[step]?.dataset.caseId;
  if (caseId) timing.caseMs[caseId] = (timing.caseMs[caseId] || 0) + elapsed;
  lastSample = now;
 }

 function interact() {
  if (!started || sending || document.hidden || !document.hasFocus()) return;
  const now = performance.now();
  measureActivity(now);
  lastSample = now;
  lastInteraction = now;
 }

 function pauseActivity() {
  measureActivity();
  lastSample = null;
  lastInteraction = null;
  persist();
 }

 for (const event of ['pointerdown','keydown','input','wheel','touchmove','play']) {
  $('study-wizard').addEventListener(event,interact,{capture:true,passive:true});
 }
 window.addEventListener('blur',pauseActivity);
 window.addEventListener('focus',interact);
 window.addEventListener('pagehide',pauseActivity);
 window.addEventListener('pageshow',interact);
 document.addEventListener('visibilitychange',() => {
  if (document.hidden) pauseActivity();
  else interact();
 });
 setInterval(() => {
  if (!started || lastSample === null) return;
  measureActivity();
  persist();
 },10000);

 function participationMetadata() {
  measureActivity();
  const agent = navigator.userAgent;
  const browser = [
   ['Edge',/Edg(?:A|iOS)?\//], ['Opera',/OPR\/|OPiOS\//], ['Samsung Internet',/SamsungBrowser\//],
   ['Firefox',/Firefox\/|FxiOS\//], ['Chrome',/Chrome\/|CriOS\//], ['Safari',/Safari\//]
  ].find(([,pattern])=>pattern.test(agent))?.[0] || 'Otro';
  const tablet = /iPad|Tablet/i.test(agent) || /Android/i.test(agent) && !/Mobile/i.test(agent) ||
   /Macintosh/i.test(agent) && navigator.maxTouchPoints > 1;
  const device = tablet ? 'Tableta' : /Mobi|iPhone|iPod|Android/i.test(agent) ? 'Móvil' :
   /Windows|Macintosh|Linux|CrOS/i.test(agent) ? 'Ordenador' : 'Otro';
  return {
   startedAt:timing.startedAt,
   finishedAt:new Date().toISOString(),
   activeSeconds:Math.floor(timing.activeMs / 1000),
   caseSeconds:Object.fromEntries(Object.entries(timing.caseMs).map(([key,ms])=>[key,Math.floor(ms/1000)])),
   device,browser,language:document.documentElement.lang
  };
 }

 function hasDraftAnswers() {
  return [...controls.values()].some(({q,field})=>{
   const value = answers[q.id];
   return !field.hidden && !reused[q.id] && [].concat(value ?? []).some(answer=>
    answer !== 'not_applicable' && String(answer).trim() !== '');
  });
 }

 function draftMessage() {
  return hasDraftAnswers() ? 'Se han recuperado tus respuestas guardadas y el último paso.'
   : 'Se ha recuperado un envío pendiente.';
 }

 function persist() {
  if (!started) return;
  const active=document.activeElement;
  if (!$('study-wizard').hidden && $('study-wizard').contains(active) && active.id) lastFocusId=active.id;
  if (!hasDraftAnswers() && !fixedRequest && !studySent) { remove(draftKey); return; }
  if (!write(draftKey, {layout:3, step, furthest, answers, reused, timing, submissionId, submissionProof, edition, personalCode, organizationCode, fixedRequest, contactDraft, studySent,focusId:lastFocusId})) {
   text('study-status','El navegador no permite guardar el borrador. Mantén esta página abierta para conservar tus respuestas.');
  }
 }
 document.addEventListener('focusin',event=>{
  if (started && !$('study-wizard').hidden && $('study-wizard').contains(event.target) && event.target.id) {
   lastFocusId=event.target.id; persist();
  }
 });

 function refresh() {
  let visibleNumber = 0;
  for (const item of controls.values()) {
   const {q, field, choices, others, input} = item;
   if (reused[q.id]) { field.hidden = true; continue; }
   const visible = isVisible(q);
   field.hidden = !visible;
   if (!visible) {
    answers[q.id] = 'not_applicable';
    for (const [option, inputField] of others) { delete answers[otherKey(q, option)]; inputField.control.value = ''; }
    continue;
   }
   if (id === 'ET.2') {
    item.displayNumber = String(++visibleNumber);
    item.numberLabel.textContent = item.displayNumber+'.';
   }
   if (answers[q.id] === 'not_applicable') delete answers[q.id];
   if (q.dynamicOptions) {
    const options = available(q);
    if (!options.some(option => option.id === answers[q.id])) delete answers[q.id];
    if (options.length === 1) answers[q.id] = options[0].id;
    for (const choice of choices) {
     choice.control.disabled = !options.some(option => option.id === choice.option.id);
     choice.label.hidden = choice.control.disabled;
    }
   }
   if (q.type === 'country' && answers[q.id] && !optionsFor(q).some(option => option.id===answers[q.id])) {
    const previous = answers[q.id];
    const names = new Intl.DisplayNames(['es'],{type:'region'});
    answers[q.id] = 'other';
    if (/^[A-Z]{2}$/.test(previous)) answers[q.id+'__other'] = names.of(previous);
   }
   const values = [].concat(answers[q.id] || []);
   for (const choice of choices) choice.control.checked = values.includes(choice.option.id);
   if (input && input.value !== (answers[q.id] || '')) input.value = answers[q.id] || '';
   for (const [option, item] of others) {
    item.label.hidden = !values.includes(option.id);
    item.control.disabled = item.label.hidden;
    if (item.label.hidden) delete answers[otherKey(q, option)];
    if (item.control.value !== (answers[otherKey(q,option)] || '')) item.control.value = answers[otherKey(q,option)] || '';
   }
  }
  updateRouteProgress();
 }

 function connectInput(control, key) {
  control.addEventListener(control.tagName === 'SELECT' ? 'change' : 'input', () => {
   if (control.value) answers[key] = control.value;
   else delete answers[key];
   refresh();
   persist();
  });
 }

 const optionIcons = {
  fail:'✕', pass:'✓', insufficient:'ⓘ', unknown:'?'
 };

 function questionPrompt(q, numberLabel) {
  const prompt = el('span','',{class:'questionnaire-prompt'});
  prompt.append(numberLabel,' ');
  const emphasis = (q.emphasis || []).filter(part=>part && q.text.includes(part))
   .map(part=>({part,index:q.text.indexOf(part)})).sort((a,b)=>a.index-b.index);
  let offset = 0;
  for (const {part,index} of emphasis) {
   if (index < offset) continue;
   prompt.append(q.text.slice(offset,index),el('strong',part));
   offset = index + part.length;
  }
  prompt.append(q.text.slice(offset),q.required ? ' (obligatoria)' : ' (opcional)');
  return prompt;
 }

 function question(q, panel) {
  const field = el(q.type === 'text' || q.type === 'country' ? 'div' : 'fieldset', '', {class:'questionnaire-field'});
  const key = 'q-' + q.id;
  const title = field.tagName === 'FIELDSET' ? el('legend') : el('label', '', {for:key});
  const numberLabel = el('strong', id === 'ET.2' ? '' : q.id.replace(/^P/,'')+'.');
  title.append(questionPrompt(q, numberLabel));
  const error = el('p', '', {id:key+'-error', role:'alert', class:'questionnaire-error'});
  const compact = q.presentation === 'compact-scale' ||
   ['single','ordinal'].includes(q.type) && q.options?.length >= 5 &&
   q.options.slice(0,5).every((option,index)=>option.score === index+1) &&
   q.options.slice(5).every(option=>option.score === undefined);
  const scoredOptions = optionsFor(q).filter(option=>Number.isInteger(option.score)).sort((a,b)=>a.score-b.score);
  const labelForScale = option => option.label.replace(/^\d+\s*·\s*/,'').trim();
  const mobileScaleHint = compact && scoredOptions.length >= 2
   ? [scoredOptions[0],scoredOptions.at(-1)] : [];
  if (compact) field.classList.add('has-compact-scale');
  const help = compact ? [q.options.length === 5
   ? 'Selecciona un valor de 1 a 5.'
   : 'Selecciona un valor de 1 a 5 o una de las opciones de abajo.'] : [...(q.instructions || [])];
  const instructions = el('p', help.join(' '), {id:key+'-help', class:'questionnaire-help'});
  field.append(title,error,instructions);
  if (mobileScaleHint.length) {
   const scaleHelp = el('p','',{class:'questionnaire-mobile-scale-help'});
   scaleHelp.append('Selecciona un valor:',document.createElement('br'));
   mobileScaleHint.forEach((option,index) => {
    if (index) scaleHelp.append(document.createElement('br'));
    const score = option.score;
    scaleHelp.append(el('strong',String(score)), ' ', '('+labelForScale(option)+')');
   });
   field.append(scaleHelp);
  }
  const item = {q, field, panel, error, numberLabel, displayNumber:id === 'ET.2' ? '' : q.id.replace(/^P/,''),
   choices:[], others:new Map(), input:null, help:key+'-help'};
  controls.set(q.id,item);
  if (reused[q.id]) {
   field.hidden = true;
   return field;
  }
  if (q.type === 'text' || q.type === 'country') {
   const input = el(q.type === 'text' ? 'textarea' : 'select', '', {id:key,'aria-describedby':item.help});
   if (q.type === 'country') {
    input.append(el('option','Selecciona un país',{value:''}));
    for (const option of optionsFor(q)) input.append(el('option',option.label,{value:option.id}));
   } else {
    input.rows=3; input.maxLength=q.maxLength || 4000;
   }
   input.required = Boolean(q.required);
   item.input = input;
   connectInput(input,q.id);
   field.append(input);
  } else {
   const optionsRoot = compact ? el('div','',{class:'study-scale'}) : field;
   if (compact) field.append(optionsRoot);
   let category;
   for (const option of optionsFor(q)) {
    if (option.group && category !== option.group) {
     field.append(el('p', option.group, {class:'question-group-title'}));
     category = option.group;
    }
    const label=el('label','',{class:'question-option'});
    const control=el('input','',{id:key+'-'+option.id,type:q.type==='multiple'?'checkbox':'radio',name:key,value:option.id,'aria-describedby':item.help});
    if (q.required && q.type!=='multiple') control.required=true;
    label.append(control);
    const scaleOption = compact && Number.isInteger(option.score);
    if (scaleOption) {
     label.classList.add('study-scale-option');
     label.append(el('span',String(option.score),{class:'study-scale-number'}),
      el('span',option.label.replace(/^\d+\s*·\s*/,''),{class:'study-scale-caption'}));
    } else {
     if (optionIcons[option.icon]) label.append(el('span',optionIcons[option.icon],{
      class:'study-option-icon study-option-icon--'+option.icon,'aria-hidden':'true'
     }));
     label.append(el('span',option.label));
    }
    item.choices.push({control,label,option});
    control.addEventListener('change', () => {
     if (q.type === 'multiple') {
      const current = [].concat(answers[q.id] || []);
      answers[q.id] = control.checked
       ? option.exclusive ? [option.id] : [...current.filter(value => !q.options.some(o=>o.id===value && o.exclusive)), option.id]
       : current.filter(value=>value!==option.id);
      if (!answers[q.id].length) delete answers[q.id];
     } else answers[q.id]=option.id;
     refresh(); persist();
    });
    (scaleOption ? optionsRoot : field).append(label);
   }
  }
  field.addEventListener('keydown', event => {
   const radio = event.target instanceof HTMLInputElement && event.target.type === 'radio';
   if (radio && (event.key === ' ' || event.key === 'Spacebar')) {
    event.preventDefault();
    if (!event.target.checked) {
     event.target.checked = true;
     event.target.dispatchEvent(new Event('change', {bubbles:true}));
    }
    return;
   }
   if (q.type !== 'multiple' || !['ArrowUp','ArrowDown'].includes(event.key) ||
       event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
   const visible = item.choices.filter(choice => !choice.control.disabled && !choice.label.hidden);
   const current = visible.findIndex(choice => choice.control === event.target);
   if (current < 0) return;
   event.preventDefault();
   const direction = event.key === 'ArrowUp' ? -1 : 1;
   const next = Math.max(0,Math.min(visible.length-1,current+direction));
   visible[next].control.focus();
  });
  for (const option of optionsFor(q).filter(o => o.allowOtherText)) {
   const other=otherKey(q,option);
   const label=el('label','',{class:'questionnaire-other'});
   const control=el('input','',{type:'text',maxlength:'250','aria-describedby':item.help});
   label.append(el('span','Especifica: ' + option.label),control);
   control.required=true;
   item.others.set(option,{label,control});
   connectInput(control,other);
   field.append(label);
  }
  return field;
 }

 function clearErrors() {
  for (const item of controls.values()) {
   item.error.textContent='';
   for (const control of [item.input, ...item.choices.map(choice=>choice.control), ...[...item.others.values()].map(other=>other.control)].filter(Boolean)) {
    control.removeAttribute('aria-invalid');
    control.setAttribute('aria-describedby',item.help);
   }
  }
 }

 function validate(panel) {
  clearErrors();
  for (const item of controls.values()) {
   const {q, field, input, choices, others} = item;
   if (item.panel !== panel || field.hidden) continue;
   const values = [].concat(answers[q.id] || []).filter(value => String(value).trim());
   let invalid = !values.length && q.required ? input || choices.find(choice=>!choice.control.disabled)?.control : null;
   let message = invalid && (q.type==='text' ? 'Escribe una respuesta para continuar.' : 'Selecciona una respuesta para continuar.');
   for (const [option, detail] of others) {
    if (!invalid && values.includes(option.id) && !answers[otherKey(q,option)]?.trim()) {
     invalid=detail.control; message='Especifica la opción que has seleccionado.';
    }
   }
   if (!invalid) continue;
   item.error.textContent=message;
   invalid.setAttribute('aria-invalid','true');
   invalid.setAttribute('aria-describedby',item.help+' '+item.error.id);
   item.field.scrollIntoView({block:'center',inline:'nearest'});
   invalid.focus({preventScroll:true});
   return false;
  }
  return true;
 }

 function updateCaseMedia(panel) {
  const variants = [...panel.querySelectorAll('[data-case-view]')];
  const preferred = compactLayout.matches ? 'mobile' : 'desktop';
  const selected = variants.find(figure => figure.dataset.caseView === preferred) || variants[0];
  if (!selected) return;
  const previous = variants.find(figure => !figure.hidden);
  const moveFocus = previous && previous !== selected && previous.contains(document.activeElement);
  for (const figure of variants) {
   figure.hidden = figure !== selected;
   const video = figure.querySelector('video');
   if (!video) continue;
   if (figure.hidden) video.pause();
   else if (!video.hasAttribute('src')) video.src = video.dataset.src;
  }
  if (moveFocus) selected.querySelector('a, summary').focus();
 }

 compactLayout.addEventListener('change', () => {
  if (!$('study-wizard').hidden) updateCaseMedia(groups[step]);
 });

 const stepRoute = $('iad-step-route');
 stepRoute.addEventListener('change',()=>{
  if (sending) {stepRoute.value=String(step); return;}
  showStep(Number(stepRoute.value));
 });

 function updateRouteProgress() {
  const steps=$('study-steps').children;
  for (const [i,panel] of groups.entries()) {
   const item=steps[i];
   const option=stepRoute.options[i];
   if (!item || !option) continue;
   const answered=(panel.contains($('study-contact')) && Boolean(contactDraft)) ||
    [...controls.values()].some(({q,field,panel:owner})=>owner===panel && (!field.hidden || reused[q.id]) &&
     [].concat(answers[q.id] ?? []).some(value=>value!=='not_applicable' && String(value).trim()));
   const label=(i+(id==='ET.2'?0:1))+'. '+panel.dataset.short;
   item.classList.toggle('has-answers',answered);
   option.classList.toggle('has-answers',answered);
   const button=item.firstElementChild;
   button.textContent=label;
   if (answered) button.append(el('span',' (contiene respuestas)',{class:'sr-only'}));
   option.textContent=label;
  }
 }

 function showStep(index,{focusQuestion=false,restoreFocus=false}={}) {
  measureActivity();
  step=index;
  furthest=Math.max(index,furthest);
  for (const [i, item] of groups.entries()) {
   item.hidden=i!==index;
   if (item.hidden) for (const video of item.querySelectorAll('video')) video.pause();
  }
  updateCaseMedia(groups[index]);
  heading('current-step',groups[index].dataset.title);
  text('step-announcement',stepLabel(index));
  const isReview=groups[index].dataset.review==='true';
  text('study-next',isReview ? 'Enviar respuestas' : 'Continuar →');
  $('study-back').hidden=index===0 || studySent;
  $('study-next').hidden=groups[index].contains($('study-contact'));
  const action=$('study-back').parentElement;
  const messages=$('submission-messages');
  action.classList.toggle('is-review',isReview);
  action.insertBefore($('study-back'),$('study-next'));
  if (isReview) {
   $('study-panels').before(messages,action);
  } else {
   $('study-answers').append(messages,action);
  }
  const routeOption = (panel,i) => (i+(id==='ET.2'?0:1))+'. '+panel.dataset.short;
  const routeLocked = i => i>furthest || (studySent && i<groups.length-2);
  stepRoute.replaceChildren(...groups.map((panel,i)=>{
   const option=el('option',routeOption(panel,i),{value:String(i)});
   option.disabled=routeLocked(i);
   return option;
  }));
  stepRoute.value=String(index);
  $('study-steps').replaceChildren(...groups.map((panel,i)=>{
   const li=el('li','',{class:i===index?'current':i<index?'done':''});
   const button=el('button',routeOption(panel,i),{type:'button',class:'step-link'});
   if(i===index) button.setAttribute('aria-current','step');
   button.disabled=routeLocked(i);
   button.addEventListener('click',()=>{ if (!sending) showStep(i); });
   li.append(button);return li;
  }));
  updateRouteProgress();
  if (isReview) {
   renderReview();
   groups[index].append($('iad-codes'));
  }
  const firstQuestion = [...controls.values()].find(({field,input,choices})=>
   groups[index].contains(field) && !field.hidden && (input || choices.some(({control})=>!control.disabled)));
  const options = firstQuestion?.choices.filter(({control})=>!control.disabled) || [];
  const target = firstQuestion?.input || options.find(({control})=>control.checked)?.control ||
   options[0]?.control || $('current-step');
  if (focusQuestion) {
   target.focus({preventScroll:true});
   (firstQuestion?.field || target).scrollIntoView({block:'start',behavior:'instant'});
  } else if (restoreFocus && lastFocusId) {
   document.getElementById(lastFocusId)?.focus({preventScroll:true});
  }
  persist();
 }

 function buildPanel(title, short) {
  const section=el('section','',{class:'questionnaire-section'});
  section.dataset.title=title;
  section.dataset.short=short || title;
  groups.push(section); $('study-panels').append(section);
  return section;
 }
 function paragraphs(parent, value) {
  for (const line of (value || '').split('\n').filter(Boolean)) parent.append(el('p',line));
 }
 function buildStudyIntroduction() {
  const data = study.caseInstructions || study.startInstructions;
  if (!data) return;
  const box = $('study-case-intro');
  box.hidden = false;
  $('study-case-intro-notes').hidden = !study.caseInstructions;
  $('study-case-intro-title').textContent = data.title;
  paragraphs($('study-case-intro-copy'),data.intro);
  paragraphs($('study-case-intro-copy'),data.instructions);
  for (const [index,rule] of data.conditions.entries()) {
   const item = el('li');
   if (data.ruleLabels?.[index]) item.append(el('strong',data.ruleLabels[index]));
   item.append(el('span',rule));
   $('study-case-rules').append(item);
  }
 }

 function build() {
  for (const section of study.sections) {
   const title=section.title.replace(/^Sección \d+\.\s*/,'');
   const panel=buildPanel(title,section.shortTitle);
   paragraphs(panel,section.description);
   if (section.questions.some(q=>reused[q.id])) panel.append(el('p','Se han recuperado las respuestas comunes que ya facilitaste en este navegador.',{class:'notice'}));
   for (const q of section.questions) panel.append(question(q,panel));
  }
  for (const item of (study.cases || [])) {
   const title = item.title.replace(/^Sección \d+\.\s*/,'');
   const panel = buildPanel(title,title.replace(/^Caso práctico \d+\.\s*/,''));
   panel.dataset.caseId = item.id;
   const evidence = el('div','',{class:'study-case-evidence'});
   paragraphs(evidence,item.instruction); paragraphs(evidence,item.description);
   const figures=el('div','',{class:'study-case-images'});
   for (const image of item.images) {
    const figure=el('figure','',{'data-case-view':image.view,hidden:''});
    const caption=image.view==='desktop'?'Vista de ordenador':'Vista móvil';
    figure.append(el('figcaption',caption));
    if (image.video) {
     const video=el('video','',{controls:'',playsinline:'',preload:'none',poster:base+image.src,'data-src':base+image.video,'aria-label':'Demostración · '+caption});
     if (image.alt) {
      const descriptionId = 'study-case-description-'+item.id+'-'+image.view;
      figure.append(el('p',image.alt,{id:descriptionId,class:'sr-only'}));
      video.setAttribute('aria-describedby',descriptionId);
     }
     if (item.captions) {
      video.append(el('track','',{kind:'captions',srclang:'es',label:'Español',src:base+item.captions}));
     }
     figure.append(video,el('a','Abrir el vídeo · '+caption.toLowerCase(),{href:base+image.video}));
    }
    figures.append(figure);
   }
   evidence.append(figures);
   if (item.transcriptSrc) {
    const transcript = el('details');
    const content = el('p','',{role:'status'});
    transcript.append(el('summary','Leer la transcripción del audio'),content);
    transcript.addEventListener('toggle',async ()=>{
     if (!transcript.open || content.dataset.loaded) return;
     content.dataset.loaded = 'true';
     try {
      const response = await fetch(base+item.transcriptSrc);
      if (!response.ok) throw new Error();
      content.textContent = await response.text();
     } catch {
      delete content.dataset.loaded;
      content.textContent = 'No se pudo cargar la transcripción.';
     }
    });
    evidence.append(transcript);
   }
   for (const example of item.code || []) {
    const detail=el('details');const pre=el('pre');
    pre.append(el('code',example.text));
    detail.append(el('summary','Consultar el código '+example.language),pre);evidence.append(detail);
   }
   panel.append(evidence);
   for (const q of item.questions) panel.append(question(q,panel));
  }
  if (study.controlQuestions?.length) {
   const panel=buildPanel('Antes de enviar','Revisión final');
   for (const q of study.controlQuestions) panel.append(question(q,panel));
  }
  const contactPanel = buildPanel(final.contact.title,'Participación futura');
  const contact = $('study-contact');
  contactPanel.append(contact);
  contact.hidden = false;
  configureContact();
  const reviewPanel=buildPanel('Revisa tus respuestas','Envío');
  reviewPanel.dataset.review='true';
  reviewPanel.append(el('p','Revisa tus respuestas antes de finalizar el cuestionario.'));
  const review = el('div','',{id:'study-review',class:'review'});
  const toggle = el('button','Mostrar todas las respuestas',{
   id:'study-review-toggle',type:'button',class:'button outline','aria-controls':review.id,'aria-expanded':'false'
  });
  const status = el('p','',{class:'sr-only',role:'status'});
  toggle.addEventListener('click',()=>{
   const categories = [...review.querySelectorAll('details')];
   const expand = categories.some(category=>!category.open);
   for (const category of categories) category.open = expand;
   updateReviewToggle();
   status.textContent = expand ? 'Se han desplegado todas las categorías.' : 'Se han plegado todas las categorías.';
  });
  review.addEventListener('toggle',updateReviewToggle,true);
  reviewPanel.append(toggle,status,review);
  refresh();
 }

 function updateReviewToggle() {
  const categories = [...$('study-review').querySelectorAll('details')];
  const expanded = categories.length > 0 && categories.every(category=>category.open);
  const toggle = $('study-review-toggle');
  toggle.setAttribute('aria-expanded',String(expanded));
  toggle.textContent = expanded ? 'Ocultar todas las respuestas' : 'Mostrar todas las respuestas';
 }

 function renderReview() {
  const root=$('study-review');
  const openCategories = new Set([...root.querySelectorAll('details[open]')].map(category=>category.dataset.title));
  root.replaceChildren();
  if (id==='E3.1') root.append(el('p', studySent
   ? contactDraft ? 'El correo opcional se ha guardado correctamente.' : 'Has enviado las respuestas sin facilitar un correo electrónico.'
   : contactDraft ? 'El correo opcional se guardará al enviar las respuestas.' : 'Has elegido enviar las respuestas sin facilitar un correo electrónico.'));
  for (const panel of groups) {
   const fields=[...controls.values()].filter(item=>item.panel===panel && (!item.field.hidden || reused[item.q.id]));
   if (!fields.length) continue;
   const details=el('details','',{class:'review-section'});
   details.dataset.title = panel.dataset.title;
   details.open = openCategories.has(panel.dataset.title);
   const list=el('dl');
   for (const {q, displayNumber} of fields) {
    const values=[].concat(answers[q.id] || []);
    const response=values.map(value=>{
     const option=optionsFor(q).find(option=>option.id===value);
     const note=option && answers[otherKey(q,option)];
     return (option?.label || value) + (note ? ' — ' + note : '');
    }).join(', ');
    const prefix = displayNumber ? displayNumber+'. ' : '';
    list.append(el('dt',prefix+q.text),el('dd',response || 'Sin respuesta'));
   }
   details.append(el('summary',panel.dataset.title),list);
   root.append(details);
  }
  updateReviewToggle();
 }

 const courseCatalog = {
  design:['Diseño en Accesibilidad Digital','Diseña interfaces y componentes accesibles.','modulo2-diseno.html'],
  code:['Codificación en Accesibilidad Digital','Implementa interfaces web accesibles y mejora las interacciones con teclado.','modulo3-codificacion.html'],
  evaluation:['Evaluación en Accesibilidad Digital','Aprende a evaluar sitios web y a comunicar las barreras encontradas.','modulo4-evaluacion.html'],
  documents:['Documentos Digitales Accesibles','Crea y revisa documentos de Word, PowerPoint y PDF.','modulo5-documentos.html'],
  specialist:['Especialista Universitario en Accesibilidad Digital','Cursa el itinerario completo de cinco módulos: fundamentos, diseño, codificación, evaluación y documentos accesibles.','especialista-accesibilidad.html']
 };
 const coursesByArea = {
  o01:'design',o02:'code',o03:'evaluation',o04:'evaluation',
  o05:'documents',o06:'specialist',o07:'specialist',o08:'specialist',o09:'specialist'
 };
 function commonKey(studyId) {
  return 'iad:fase1:comunes:'+studyId+':'+versions[studyId];
 }
 function renderCourses() {
  const section = $('study-courses');
  const areas = answers.P03 || read(commonKey('E3.1'),{}).P03 || [];
  section.hidden = !areas.length;
  if (section.hidden) return;
  const recommended = areas.map(area=>coursesByArea[area]).filter(key=>key && key !== 'specialist');
  const modules = [...new Set([...recommended,'specialist'])];
  text('study-course-intro',modules.length>1
   ? 'Te proponemos estos cursos de formación según tu perfil.'
   : 'Te proponemos este curso según tu perfil.');
  $('study-course-list').replaceChildren(...modules.map(key=>{
   const [title,description,path] = courseCatalog[key];
   const specialist = key === 'specialist';
   const item = el('li','',{class:'card study-course-card','data-course':key});
   const link = el('a',title,{href:'https://aprendeaccesibilidad.udl.cat/'+path});
   const heading = el('h4');
   heading.append(link);
   item.append(el('p',specialist?'Itinerario completo · 15 ECTS':'Microcredencial · 3 ECTS',{class:'study-course-type'}),
    heading,el('p',description));
   return item;
  }));
 }

 function configureContact() {
  $('contact-email').value = contactDraft?.email || '';
  $('contact-consent').checked = Boolean(contactDraft);
  text('email-copy',final.contact.description);
  text('email-label',final.contact.emailLabel);
  text('contact-label','Deseo recibir información sobre nuevos estudios y nuevas ediciones de los estudios de accesibilidad digital.');
  updateContactVisibility();
  text('contact-submit',final.contact.submitLabel);
  text('contact-skip',final.contact.skipLabel);
 }

 function renderCaseFeedback() {
  const section=$('case-results');
  const notice=$('case-results-unavailable');
  const cases=Array.isArray(caseFeedback?.cases) ? caseFeedback.cases : [];
  const available=study?.id==='ET.2' && cases.length===6 && Number.isFinite(caseFeedback.score);
  section.hidden=!available;
  notice.hidden=study?.id!=='ET.2' || available || !endpoint;
  if (!available) return;
  text('case-score',caseFeedback.score.toLocaleString('es-ES')+' / 10');
  text('case-score-count',caseFeedback.correctCount+' de '+caseFeedback.total+' respuestas correctas');
  const caseById=new Map((study.cases||[]).map(caseItem=>[caseItem.id,caseItem]));
  $('case-results-list').replaceChildren(...cases.map((item,index)=>{
   const caseItem=caseById.get(item.id);
   const row=el('li','',{class:'case-feedback-list-item'});
   const card=el('article','',{class:'case-feedback-item '+(item.isCorrect?'is-correct':'is-incorrect')});
   const layout=el('div','',{class:'case-feedback-layout'});
   const copy=el('div','',{class:'case-feedback-copy'});
   const title=el('h4');
   title.append(el('span',String(index+1),{class:'case-feedback-number','aria-hidden':'true'}),el('span','Caso '+(index+1)+': ',{class:'sr-only'}),item.title);
   copy.append(title);
   const outcome=el('p','',{class:'case-feedback-outcome'});
   const iconType=item.isCorrect?'pass':'fail';
   outcome.append(el('span',optionIcons[iconType],{
    class:'study-option-icon study-option-icon--'+iconType,'aria-hidden':'true'
   }),item.isCorrect?'Tu respuesta fue correcta':'Tu respuesta fue incorrecta');
   copy.append(el('p','Tu respuesta fue: '+item.selectedLabel),outcome);
   if (!item.isCorrect) copy.append(el('p','Respuesta esperada: '+item.correctLabel));
   const wcagTitles={
    '1.1.1':'Contenido no textual',
    '2.5.2':'Cancelación del puntero',
    '3.3.4':'Prevención de errores (legales, financieros, de datos)'
   };
   const criterion=wcagTitles[item.wcag];
   copy.append(el('p','Criterio WCAG relacionado: '+item.wcag+(criterion?' · '+criterion:'')),el('p','Explicación del caso: '+item.explanation));
   const desktop=caseItem?.images?.find(image=>image.view==='desktop');
   const mobile=caseItem?.images?.find(image=>image.view==='mobile');
   const preferred=compactLayout.matches?'mobile':'desktop';
   const media=caseItem?.images?.find(image=>image.view===preferred)||desktop||mobile;
   if (media) {
    const figure=el('figure','',{class:'case-feedback-figure'});
    if (media.video) {
     const video=el('video','',{controls:'',playsinline:'',preload:'metadata',poster:base+media.src,'aria-label':'Vídeo del caso '+(index+1)+': '+item.title});
     video.append(el('source','',{src:base+media.video,type:'video/mp4'}));
     if (caseItem.captions) video.append(el('track','',{kind:'captions',srclang:'es',label:'Español',src:base+caseItem.captions}));
     figure.append(video,el('figcaption',preferred==='mobile'?'Interacción en móvil':'Interacción en ordenador'));
    } else {
     figure.append(el('img','',{
      src:base+media.src,alt:media.alt||'',loading:'lazy',decoding:'async'
     }),el('figcaption',preferred==='mobile'?'Vista móvil del caso':'Vista de ordenador del caso'));
    }
    layout.append(copy,figure);
   } else layout.append(copy);
   card.append(layout);
   row.append(card);
   return row;
  }));
 }

 compactLayout.addEventListener('change',()=>{
  if (!$('case-results').hidden) renderCaseFeedback();
 });

 function populateFinalResponses() {
  const target=$('final-responses-content');
  const source=$('study-review');
  const hasSavedAnswers=Object.keys(answers).length>0;
  const groups=source && hasSavedAnswers ? [...source.children].filter(node=>node.matches('details')).map(node=>{
   const clone=node.cloneNode(true); clone.open=false; return clone;
  }) : [];
  if (organizationCode) {
   const group=el('details','',{class:'review-section'});
   const list=el('dl'); list.append(el('dt','Código de organización'),el('dd',organizationCode));
   group.append(el('summary','Vinculación con la organización'),list); groups.push(group);
  }
  target.replaceChildren(...groups);
  const disclosure=$('final-responses-disclosure');
  disclosure.open=false;
  $('final-responses-section').hidden=groups.length===0;
  const toggle=$('final-responses-toggle');
  toggle.hidden=groups.length===0;
  toggle.setAttribute('aria-expanded','false'); toggle.textContent='Mostrar todas las respuestas';
  toggle.onclick=()=>{
   const categories=[...target.querySelectorAll(':scope > details')];
   const expand=categories.some(category=>!category.open);
   for (const category of categories) category.open=expand;
   const expanded=categories.length>0 && categories.every(category=>category.open);
   toggle.setAttribute('aria-expanded',String(expanded));
   toggle.textContent=expanded?'Ocultar todas las respuestas':'Mostrar todas las respuestas';
   $('final-responses-status').textContent=expanded?'Se muestran las respuestas enviadas.':'Se han ocultado las respuestas enviadas.';
  };
 }

 function completion() {
  for (const link of $('study-completion').querySelectorAll('[data-next-study]')) {
   link.hidden = link.dataset.nextStudy === study?.id;
  }
  const practice = study?.id === 'ET.2';
  text('completion-title',final.title);
  populateFinalResponses();
  text('completion-copy',practice
   ? endpoint ? 'Has finalizado Casos WCAG. Tus respuestas se han guardado correctamente.' : 'Has finalizado la vista previa de Casos WCAG. Las respuestas no se enviaron.'
   : endpoint ? 'Tus respuestas se han guardado correctamente.' : 'Has completado la vista previa. Las respuestas no se enviaron.');
  const email = practice ? '' : confirmedContactEmail();
  text('completion-email-value',email);
  $('completion-email').hidden = !email;
  $('case-study-context').hidden = !practice;
  renderCaseFeedback();
  text('results-title',final.results.title);
  text('results-copy',final.results.description);
  text('results-link',final.results.label);
  text('home-link',final.homeLabel);
  renderCourses();
  view('study-completion');
  if (study) {
   const repeatLink = $('repeat-completed');
   repeatLink.href = study.id==='ET.2' ? 'participa-estudios.html?estudio=ET.2&repetir=1' : 'participa-estudios.html?estudio=E3.1&repetir=1';
   repeatLink.hidden = !endpoint;
  } else if (endpoint) {
   $('repeat-completed').href = 'participa-estudios.html?estudio=E3.1&repetir=1';
   $('repeat-completed').hidden = !read(commonKey('E3.1'),null);
  }
  requestAnimationFrame(() => $('completion-title').focus());
 }

 function completed(alreadyRecorded = false) {
  remove(draftKey);
  started=false;
  text('study-status','');
  if (id==='ET.2') {
   remove(commonKey('ET.2'));
   if (endpoint) write('iad:fase1:completado:ET.2:'+study.version,{answers:structuredClone(answers),organizationCode});
   completion();
   return;
  }
  if (!alreadyRecorded) {
   write('iad:fase1:completado:'+study.id+':'+study.version,{answers:structuredClone(answers),organizationCode});
   const saved = Object.fromEntries(commonPairs.flatMap(([from,to]) => {
    const key=study.id==='E3.1'?from:to;
    const value=answers[key];
    // La opción «Otro» requiere texto libre y se vuelve a preguntar.
    return value && value!=='not_applicable' && !(key==='P01' && value==='o06') ? [[key,value]] : [];
   }));
   saved.P03 = answers.P03;
   write(commonKey(study.id),saved);
  }
  completion();
 }

 function updateContactVisibility() {
  const enabled = $('contact-consent').checked;
  $('iad-email-field').hidden = !enabled;
  $('contact-email').disabled = !enabled;
 }
 $('contact-consent').addEventListener('change',() => {
  updateContactVisibility();
  text('contact-email-error','');
  text('contact-error','');
  $('contact-email').removeAttribute('aria-invalid');
  $('contact-consent').removeAttribute('aria-invalid');
  if (!$('contact-consent').checked) {
   $('contact-email').value = '';
   contactDraft = null;
  }
 });

 function advanceContact(saveEmail) {
  const email = $('contact-email');
  const consent = $('contact-consent');
  text('contact-email-error','');
  text('contact-error','');
  for (const input of [email,consent]) input.removeAttribute('aria-invalid');
  if (!saveEmail && consent.checked) {
   const validEmail = email.value.trim() && email.validity.valid;
   text('contact-email-error',validEmail
    ? 'Pulsa «Guardar correo electrónico» para recibir información o desmarca la casilla para continuar sin guardarlo.'
    : 'Introduce un correo electrónico válido para recibir información o desmarca la casilla para continuar sin correo.');
   if (!validEmail) email.setAttribute('aria-invalid','true');
   (validEmail ? $('contact-submit') : email).focus();
   return;
  }
  if (saveEmail && (!email.value.trim() || !email.validity.valid || !consent.checked)) {
   const invalidEmail = consent.checked && (!email.value.trim() || !email.validity.valid);
   if (invalidEmail) {
    $('contact-email-error').append(
     el('span','⚠︎',{'aria-hidden':'true'}),
     ' Introduce un correo electrónico válido.'
    );
   }
   else text('contact-error','Marca la casilla si deseas recibir comunicaciones.');
   const input = invalidEmail ? email : consent;
   input.setAttribute('aria-invalid','true');
   input.focus();
   return;
  }
  if (saveEmail) {
   const address = email.value.trim();
   contactDraft = {email:address};
  } else {
   contactDraft = null;
   email.value = '';
   consent.checked = false;
   updateContactVisibility();
  }
  text('submission-error','');
  showStep(step+1);
 }

 $('contact-submit').addEventListener('click',()=>advanceContact(true));
 $('contact-skip').addEventListener('click',()=>advanceContact(false));

 $('study-consent').addEventListener('submit',event=>{
  event.preventDefault();
  const agreement=$('study-agreement');
  if (!agreement.checked) {
   text('consent-error','Marca la casilla de participación voluntaria para comenzar.');
   agreement.setAttribute('aria-invalid','true');agreement.focus();return;
  }
  personalCode = read(personalStorage,'');
  organizationCode = $('iad-organization').value.trim();
  if (study.caseInstructions) answers[study.caseInstructions.confirmation.id] = true;
  if (!write(idKey,participant)) text('study-status','Este navegador bloquea el almacenamiento local. Mantén la página abierta para conservar tus respuestas.');
  timing.startedAt ||= new Date().toISOString();
  started=true;
  interact();
  agreement.removeAttribute('aria-invalid');text('consent-error','');
  view('study-wizard');showStep(step);
  if (restoringDraft) text('study-status',draftMessage());
 });
 $('iad-organization').addEventListener('input',()=>{
  organizationCode=$('iad-organization').value.trim();
  if (!fixedRequest) persist();
 });
 $('study-agreement').addEventListener('change',()=>{
  $('study-agreement').removeAttribute('aria-invalid');text('consent-error','');
 });
 const siteHeader = document.querySelector('.site-header');
 new ResizeObserver(() => {
  document.documentElement.style.setProperty('--study-header-height',siteHeader.getBoundingClientRect().height+'px');
 }).observe(siteHeader);
 $('study-back').addEventListener('click',()=>{ if (!sending) showStep(step-1); });
 $('study-answers').addEventListener('submit',async event=>{
  event.preventDefault();
  if (sending) return;
  if (!fixedRequest && groups[step].contains($('study-contact'))) { advanceContact(true);return; }
  if (!fixedRequest && !validate(groups[step])) return;
  if (!fixedRequest && step<groups.length-1) { showStep(step+1,{focusQuestion:true});return; }
  for (const [i,panel] of groups.entries()) {
   if (fixedRequest || i === step) continue;
   panel.hidden = false;
   if (!validate(panel)) { showStep(i);validate(panel);return; }
   panel.hidden = true;
  }
  if (!endpoint) { completed();return; }
  pauseActivity();
  const metadata = participationMetadata();
  const submitButton=$('study-next');
  const submitLabel=submitButton.textContent;
  sending=true; submitButton.disabled=true; submitButton.textContent='Enviando…';
  $('study-answers').setAttribute('aria-busy','true'); $('submission-progress').hidden=false; text('submission-error','');
  text('step-announcement','Guardando tus respuestas…');
  try {
   if (!studySent) {
    if (!fixedRequest) {
     organizationCode=$('iad-organization').value.trim();
     $('iad-organization').removeAttribute('aria-invalid');
     text('iad-codes-error','');
     edition=(await send({kind:'edition',studyId:id,version:study.version})).edition;
     fixedRequest = {kind:'study',submissionId,submissionProof,studyId:id,edition,
      version:study.version,consent:true,answers:structuredClone(answers),
      reused:Object.fromEntries(Object.entries(reused).map(([key,source])=>[key,({E1:'E3.1',E2:'ET.2'}[source] || source)])),
      metadata,personalCode,organizationCode};
     persist();
    }
    const result = await send(fixedRequest);
    if (result.submissionId !== submissionId) throw new Error('La aplicación de guardado debe actualizarse antes de confirmar este envío.');
    studySent = true;
    if (result.personalCode) write(personalStorage,result.personalCode);
    write(latestSubmissionKey(id),submissionId);
    persist();
   }
   if (contactDraft) {
    await send({kind:'contact',submissionId,submissionProof,email:contactDraft.email,consent:true,consentVersion:'fase1-real'});
    write(contactKey,{email:contactDraft.email,submissionId,studyId:id,consent:true});
   }
   if (repeating) {
    const url = new URL(location.href);
    url.searchParams.delete('repetir');
    history.replaceState(null,'',url);
   }
   completed();
  } catch(error) {
   if (studySent) {
    showStep(step);
    text('submission-error','Tus respuestas se han guardado. El correo sigue pendiente. Pulsa «Enviar respuestas» para reintentar o vuelve a «Participación futura» para continuar sin facilitarlo.');
   } else if (error.retryable === false) {
    fixedRequest = null;
    if (error.message.startsWith('El código personal no es válido')) {
     personalCode='';
     remove(personalStorage);
     text('submission-error','La vinculación de esta pestaña ya no está disponible. Vuelve a pulsar «Enviar respuestas» para enviar tus respuestas.');
    } else if (error.message.startsWith('El código de organización no es válido')) {
     $('iad-codes').open=true;
     $('iad-organization').setAttribute('aria-invalid','true');
     text('iad-codes-error',error.message);
     $('iad-organization').focus();
     persist();
     return;
    } else text('submission-error',error.message);
    persist();
   } else text('submission-error',error.message+' El siguiente intento utilizará el mismo envío.');
   $('submission-error').focus();
  }
  finally {
   sending=false; interact(); submitButton.disabled=false; submitButton.textContent=submitLabel;
   $('study-answers').removeAttribute('aria-busy'); $('submission-progress').hidden=true;
   if (!$('study-wizard').hidden) text('step-announcement',stepLabel(step));
  }
 });

 async function start() {
  if (['E4.1','ET.3'].includes(requested)) {
   location.replace('cuestionario.html?estudio=' + requested);
   return;
  }
  const [config, study1, wcagQuestionnaire, completionData, countryList, info] = await Promise.all([
   load('config.json'),load('E3.1_Perfil_Profesional.json'),load('ET.2_Casos_WCAG.json'),load('pantalla_final.json?v=3'),load('paises.json'),
   load('privacidad.json')
  ]);
  const study2 = {...wcagQuestionnaire,id:'ET.2'};
  const candidate = config.submitUrl;
  if (candidate === '/api/iad') endpoint = candidate;
  else {
   try {
    const url = new URL(candidate,location.href);
    endpoint = url.protocol === 'https:' && url.hostname === 'script.google.com' &&
     /^\/macros\/s\/[\w-]+\/exec$/.test(url.pathname) ? url.href : '';
   } catch { endpoint = ''; }
  } final=completionData; countries=countryList; versions={'E3.1':study1.version,'ET.2':study2.version};
  if (!endpoint) { text('study-meta','Guardado no disponible'); text('study-status','La participación está deshabilitada hasta que se configure el servicio de guardado.'); return; }
  if (requested && !['E1','E1.3','E3.1','E2','ET.2','final'].includes(requested)) {
   if (Object.prototype.hasOwnProperty.call(studyTitles,requested)) {
    const title = studyTitles[requested];
    text('study-crumb',title);
    heading('study-title',title);
    document.title = title + ' - Investigar Accesibilidad Digital';
   }
   text('study-description','El cuestionario solicitado aún no está disponible en este entorno.');
   return;
  }
  if (requested==='final') { text('study-crumb','Confirmación'); text('study-description','');
   completion();return; }
  study=id==='ET.2'?study2:{...study1,id:'E3.1'};
  const title = studyTitles[id];
  text('study-crumb',title);
  document.title = title + ' - Investigar Accesibilidad Digital';
  commonPairs=study2.sections.flatMap(section=>section.questions)
   .filter(q=>q.reuseFrom).map(q=>[q.reuseFrom.questionId,q.id]);
  draftKey='iad:fase1:borrador:'+id+':'+study.version;
  const oldDraftKey='iad:fase1:borrador:'+oldIds[id]+':'+study.version;
  const completedKey='iad:fase1:completado:'+id+':'+study.version;
  if (repeating) {
   remove(completedKey); remove(draftKey); remove(oldDraftKey);
   const cleanUrl=new URL(location.href); cleanUrl.searchParams.delete('repetir'); history.replaceState(null,'',cleanUrl);
  } else {
   previousCompletion=read(completedKey,null);
   if (previousCompletion) {
    if (previousCompletion.answers) answers=previousCompletion.answers;
    organizationCode=previousCompletion.organizationCode || '';
    studySent=true;
   }
  }
  const draft=previousCompletion ? null : read(draftKey,null) || read(oldDraftKey,null);
  if (draft && write(draftKey,draft)) remove(oldDraftKey);
  $('iad-codes').hidden = false;
  if (draft) {
   answers=draft.answers || {}; reused=draft.reused || {};
   submissionId = draft.submissionId || submissionId;
   submissionProof = draft.submissionProof || submissionProof;
   edition = draft.edition || '';
   personalCode = draft.personalCode || '';
   organizationCode = draft.organizationCode || '';
   $('iad-organization').value=organizationCode;
   fixedRequest = draft.fixedRequest || null;
   contactDraft = draft.contactDraft || null;
   studySent = draft.studySent === true;
   const offset = id==='ET.2' && draft.layout!==2 && draft.layout!==3 ? 1 : 0;
   step = Math.max(0,(draft.step || 0)-offset);
   if (draft.timing) timing = draft.timing;
   furthest=Math.min(99,Math.max(0,(draft.furthest || draft.step || 0)-offset));
   lastFocusId=draft.focusId || '';
  }
  const situation = study.sections.flatMap(section=>section.questions).find(q=>q.id==='P02');
  if (situation?.type==='single' && !situation.options.some(option=>option.id===answers.P02)) {
   delete answers.P02;
   delete reused.P02;
  }
  heading('study-title',title);text('study-description',study.description);
  text('study-meta','Estudio activo · '+study.durationMinutes+' minutos estimados');
  text('study-notice',study.introNotice || 'La participación es voluntaria. Puedes retomar un borrador desde este navegador.');
  $('privacy-copy').append(el('p','El borrador se conserva en esta pestaña. No solicitamos tu nombre ni una cuenta de Google. Se genera un código personal seudónimo para vincular tus participaciones; las respuestas y los correos opcionales se guardan por separado en Google Sheets con acceso restringido al equipo de investigación. El Observatorio publica resultados agregados y reserva los grupos pequeños para proteger la privacidad.'));
  const timingNotice = 'Para analizar la participación registramos la fecha y hora de inicio y fin, las duraciones, el tipo de dispositivo, la familia del navegador y el idioma del cuestionario.';
  if (id==='E3.1') $('privacy-copy').append(el('p',timingNotice));
  else $('privacy-copy').append(el('p',timingNotice+' En Casos WCAG también registramos el tiempo activo de cada caso.'));
  const contact=el('p',info.contactText);
  contact.append(el('a',info.contactLabel,{href:'mailto:'+info.contactEmail}),'.');
  $('privacy-copy').append(contact);
  text('agreement-label',info.consentDisplay.statement);
  buildStudyIntroduction();
  build();
  if (previousCompletion) {
   renderReview(); completion(); return;
  }
  if (draft && id==='ET.2' && draft.layout===2) {
   const contactStep=groups.findIndex(panel=>panel.contains($('study-contact')));
   const controlStep=groups.findIndex(panel=>[...controls.values()].some(item=>item.panel===panel && item.q.id==='P53'));
   const translatePreviousStep=index=>index===contactStep?controlStep:index===controlStep?contactStep:index;
   if (contactStep>=0 && controlStep>=0) {
    step=translatePreviousStep(step);
    furthest=translatePreviousStep(furthest);
   }
  }
  step = Math.min(groups.length-1,step);
  furthest = Math.min(groups.length-1,furthest);
  const confirmed = !study.caseInstructions || answers[study.caseInstructions.confirmation.id]===true;
  restoringDraft = Boolean(draft && confirmed && (hasDraftAnswers() || fixedRequest || studySent));
  if (draft && !restoringDraft) {
   remove(draftKey);
   answers={}; reused={}; step=0; furthest=0;
   timing={startedAt:null,activeMs:0,caseMs:{}};
   fixedRequest=null; contactDraft=null; studySent=false;
   personalCode=''; organizationCode=''; edition='';
   $('iad-organization').value='';
   configureContact();
   refresh();
  }
  if (restoringDraft && location.hash!=='#privacidad') {
   timing.startedAt ||= new Date().toISOString();
   started=true;interact();view('study-wizard');showStep(step,{restoreFocus:true});
   text('study-status',draftMessage());
  } else {
   view('study-introduction');
   if (location.hash==='#privacidad') $('privacidad').open=true;
  }
 }
 start().catch(error=>text('study-status',error.message || 'No se pudo cargar el cuestionario.'));
})();
