(() => {
 'use strict';
 const $ = id=>document.getElementById(id);
 const params = new URLSearchParams(location.search);
 const code = params.get('estudio');
 const repeatRequested = params.get('repetir') === '1';
 const resetRequested = params.get('reiniciar') === '1';
 const files = {'E4.1':'E4.1_Perfil_Organizacion.json','ET.3':'ET.3_IA_Accesibilidad.json'};
 const personalStorage = 'iad:fase1:codigo';
 const read = (key,fallback=null) => { try { return JSON.parse(sessionStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
 let submissionId = crypto.randomUUID();
 let consultationId = crypto.randomUUID();
 let submissionProof = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
  .replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
 let instrument, endpoint, countries, edition, personalCode, organizationCode, draftKey, completedKey, lastFocusId='';
 let sections = [], index = 0, furthest = 0, consultation = false, fixedRequest;
 const answers = {}, formation = {};
 let sending = false;
 let previousCompletion=null;
 const timingTracker = window.IADSeguimientoTiempo.create({
  root:$('formulario'),
  enabled:()=>!$('preguntas').hidden && !sending,
  onTick:()=>{ if (draftKey && !$('preguntas').hidden) saveDraft(); },
 });
 const el = (tag,text,attrs={}) => {
  const node=document.createElement(tag);
  node.textContent=text || '';
  for (const [key,value] of Object.entries(attrs)) node.setAttribute(key,value);
  return node;
 };
 async function json(path) {
  const response = await fetch(path,{cache:'no-store'});
  if (!response.ok) throw new Error('No se pudo cargar el cuestionario.');
  return response.json();
 }
 async function send(data) {
  const response = await fetch(endpoint,{method:'POST',credentials:'omit',
   headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify(data)});
  const result = await response.json();
  if (!result.ok) {
   const error = new Error(result.message || 'El servidor no pudo confirmar el envío.');
   error.retryable = result.retryable !== false;
   throw error;
  }
  return result;
 }
 function visible(rule,values) {
  if (!rule) return true;
  const found = [].concat(values[rule.question] || []).some(value=>rule.optionIds.includes(value));
  return rule.operator==='notContains' ? !found : found;
 }
 function blockView(name) {
  for (const id of ['introduccion','preguntas','fin']) $(id).hidden = id!==name;
 }
 function storeState(state) {
  try {
   sessionStorage.setItem(draftKey,JSON.stringify(state));
  } catch {
   $('estado-borrador').textContent='Este navegador no permite guardar el progreso. Mantén la pestaña abierta hasta enviar tus respuestas.';
  }
 }

 function saveDraft() {
  const active=document.activeElement;
  if (!$('preguntas').hidden && $('preguntas').contains(active) && active.id) lastFocusId=active.id;
  storeState({view:'preguntas',index,furthest,consultation,answers,formation,edition,personalCode,organizationCode,
   submissionId,submissionProof,consultationId,fixedRequest,timing:timingTracker.serialized(),focusId:lastFocusId});
 }
 document.addEventListener('focusin',event=>{
  if (draftKey && !$('preguntas').hidden && $('preguntas').contains(event.target) && event.target.id) {
   lastFocusId=event.target.id; saveDraft();
  }
 });

 function clearRestoreNotice() {
  const status=$('estado-borrador');
  if (status.dataset.restored) {
   status.textContent='';
   delete status.dataset.restored;
  }
 }

 function questionnaireSections() {
  const review = {title:'Revisa tus respuestas',review:true};
  if (!consultation) return [...instrument.sections,review];
  const optional=instrument.optionalConsultation;
  return [{title:optional.title,instructions:[optional.description],questions:optional.questions.slice(0,1)},
   {title:'Preferencias formativas',visibility:{question:'C01',optionIds:['o01','o02']},questions:optional.questions.slice(1)},
   review];
 }

 function restoreState() {
  let saved;
  try {saved=JSON.parse(sessionStorage.getItem(draftKey));} catch {}
  if (!saved) return false;
  if (saved.view==='fin') {
   const navigation=performance.getEntriesByType('navigation')[0];
   if (navigation?.type==='navigate') {
    try {sessionStorage.removeItem(draftKey);} catch {}
    return false;
   }
   finish(saved.message,saved.offer);
   return true;
  }
  if (saved.view!=='preguntas') return false;
  consultation=saved.consultation===true && Boolean(instrument.optionalConsultation);
  Object.assign(answers,saved.answers);
  Object.assign(formation,saved.formation);
  edition=saved.edition;
  personalCode=saved.personalCode;
  organizationCode=saved.organizationCode;
  $('codigo-organizacion').value=organizationCode || '';
  submissionId=saved.submissionId || submissionId;
  submissionProof=saved.submissionProof || submissionProof;
  consultationId=saved.consultationId || consultationId;
  fixedRequest=saved.fixedRequest;
  timingTracker.restore(saved.timing);
  sections=questionnaireSections();
  const values=consultation?formation:answers;
  index=Number.isInteger(saved.index) ? Math.min(sections.length-1,Math.max(0,saved.index)) : 0;
  while (index>0 && !visible(sections[index].visibility,values)) index--;
  $('aceptar-cuestionario').checked=true;
  const answeredSteps=sections.map((section,i)=>sectionHasAnswers(section,values)?i:0);
  furthest=Math.min(sections.length-1,Math.max(index,saved.furthest || 0,...answeredSteps));
  lastFocusId=saved.focusId || '';
  const answered=sections.some(section=>sectionHasAnswers(section,values));
  const status=$('estado-borrador');
  if (fixedRequest) status.textContent='Se ha recuperado un envío pendiente. Pulsa «Enviar» para reintentarlo.';
  else if (index>0) status.textContent='Has retomado el cuestionario en el paso guardado.';
  else if (answered) status.textContent='Se han recuperado tus respuestas guardadas.';
  else if (consultation) status.textContent='Has retomado la consulta formativa.';
  if (status.textContent) status.dataset.restored='true';
  render({restoreFocusId:lastFocusId});
  timingTracker.start(saved.timing?.startedAt);
  return true;
 }

 function expand(section) {
  return section.questions.flatMap(q=>{
   if (q.type==='matrix') return q.rows.map(row=>{
    const item={...q,type:'single',id:q.id+'__'+row.id};
    if (q.presentation==='grouped-matrix') {
     return {...item,matrixGroup:q,text:row.text,emphasis:[]};
    }
    return {...item,text:q.text+' '+row.text,emphasis:[...(q.emphasis || []),row.text]};
   });
   if (q.supplementaryField) return [q,{...q.supplementaryField,id:q.supplementaryField.id,
    text:q.supplementaryField.labels.default,countryField:q.id}];
   return [q];
  });
 }
 function questionPrompt(q,text=q.text) {
  const prompt = el('span');
  const phrases = q.countryField ? [text] : q.emphasis || [];
  const matches = phrases.map(phrase=>({phrase,index:text.indexOf(phrase)}))
   .filter(({phrase,index})=>phrase && index>=0).sort((a,b)=>a.index-b.index);
  let offset = 0;
  for (const {phrase,index} of matches) {
   if (index<offset) continue;
   prompt.append(text.slice(offset,index),el('strong',phrase));
   offset=index+phrase.length;
  }
  prompt.append(text.slice(offset));
  return prompt;
 }

 function scaleKey(options) {
  const list=el('ul','',{class:'iad-scale-caption-key'});
  for (const option of options.filter(item=>Number.isInteger(item.score))) {
   const description=option.description || option.score+' = '+option.label.replace(/^\d+\s*[·.–-]\s*/,'');
   list.append(el('li',description));
  }
  if (options.some(option=>option.description)) list.classList.add('iad-scale-caption-key--always');
  return list;
 }

 function createControl(q,values) {
  const choiceGroup = ['single','multiple'].includes(q.type);
  const multiple = q.type === 'multiple';
  const scale = choiceGroup && !multiple && [1,2,3,4,5].every(score=>q.options.some(option=>option.score===score));
  const wrapper = el(choiceGroup?'fieldset':'div','',{class:'questionnaire-field'});
  if (q.matrixGroup && scale) wrapper.classList.add('iad-grouped-scale-options');
  if (q.id==='P15') wrapper.classList.add('iad-number-only-scale');
  const label = choiceGroup ? el('legend') : el('label','',{for:'input-'+q.id});
  const number = el('strong','',{class:'iad-question-number'});
  const prompt = questionPrompt(q);
  if (!q.matrixGroup) label.append(number,' ');
  label.append(prompt);
  const hint = q.maxSelections ? 'Puedes elegir hasta '+q.maxSelections+' opciones.' :
   q.required === true ? 'Obligatoria.' : 'Opcional.';
  const hintId = 'ayuda-'+q.id;
  const errorId = 'error-'+q.id;
  wrapper.append(label);
  const error = el('p','',{id:errorId,role:'alert',class:'questionnaire-error'});
  wrapper.append(error,el('p',hint,{id:hintId,class:'questionnaire-help'}));
  const controls = [];
  if (choiceGroup) {
   const scalePanel = scale ? el('div','',{class:'study-scale'}) : null;
   if (scalePanel) {
    wrapper.classList.add('iad-compact-scale');
    if (!q.matrixGroup) wrapper.append(scaleKey(q.options));
    wrapper.append(scalePanel);
   }
   for (const choice of q.options) {
    const input=el('input','',{type:multiple?'checkbox':'radio',name:'respuesta-'+q.id,value:choice.id,'aria-describedby':hintId+' '+errorId});
    if (!multiple && q.required === true) input.required=true;
    input.id='respuesta-'+q.id+'-'+choice.id;
    input.checked=[].concat(values[q.id] || []).includes(choice.id);
    const option=el('label','',{class:'question-option'});
    option.append(input);
    if (scalePanel && Number.isInteger(choice.score)) {
     option.classList.add('study-scale-option');
     option.append(el('span',String(choice.score),{class:'study-scale-number'}),
      el('span',choice.label.replace(/^\d+\s*[·.–-]\s*/,''),{class:'study-scale-caption'}));
     scalePanel.append(option);
    } else {
     option.append(el('span',choice.label));
     wrapper.append(option);
    }
    controls.push({input,choice});
   }
  } else {
   const textField=q.type==='text';
   const input=el(textField?'textarea':'select','',{id:'input-'+q.id,'aria-describedby':hintId+' '+errorId});
   if (textField) input.maxLength=q.maxLength || (q.countryField ? 150 : 4000);
   else {
    input.append(el('option','Selecciona un país',{value:''}));
    for (const choice of [...countries,...q.options]) input.append(el('option',choice.label,{value:choice.id}));
   }
   if (q.required === true) input.required=true;
   input.value=values[q.id] || '';
   wrapper.append(input);
   controls.push({input});
  }
  const details=new Map();
  for (const choice of q.options || []) {
   if (!choice.allowOtherText) continue;
   const name=q.id+'__'+choice.id;
   const field=el('div');
   const input=el('input','',{id:'otro-'+name,type:'text',maxlength:'250','aria-describedby':errorId});
   input.value=values[name] || '';
   field.append(el('label','Especifica: '+choice.label,{for:input.id}),input);
   wrapper.append(field);
   details.set(choice.id,{input,field,name});
   input.addEventListener('input',()=>{values[name]=input.value;clearRestoreNotice();saveDraft();});
  }
  function update() {
   const selected=multiple ? controls.filter(item=>item.input.checked).map(item=>item.input.value) :
    choiceGroup ? controls.find(item=>item.input.checked)?.input.value || '' : controls[0].input.value;
   error.textContent='';
   for (const {input} of controls) input.removeAttribute('aria-invalid');
   if (selected.length) values[q.id]=selected;
   else delete values[q.id];
   for (const [choice,{field,name}] of details) {
    field.hidden=!([].concat(values[q.id] || []).includes(choice));
    if (field.hidden) delete values[name];
   }
  }
  for (const {input,choice} of controls) input.addEventListener('input',()=>{
   if (multiple && input.checked) {
    for (const other of controls) if (other.input!==input && (choice.exclusive || other.choice.exclusive)) other.input.checked=false;
   }
   update();
   updateVisibility();
   renderSteps();
   clearRestoreNotice();
   saveDraft();
  });
  update();
  return {q,wrapper,controls,error,details,number,prompt};
 }
 function questionVisible(q,values) {
  return visible(q.visibility,values) &&
   (!q.countryField || (values[q.countryField] && values[q.countryField]!=='unknown'));
 }

 function sectionHasAnswers(section,values) {
  return !section.review && visible(section.visibility,values) &&
   expand(section).some(q=>questionVisible(q,values) && [].concat(values[q.id] ?? []).some(value=>String(value).trim()));
 }

 function questionNumbers(values) {
  const numbers=new Map();
  for (const section of sections) {
   if (section.review || !visible(section.visibility,values)) continue;
   for (const q of expand(section)) {
    const key=q.matrixGroup?.id || q.id;
    if (questionVisible(q,values) && !numbers.has(key)) numbers.set(key,numbers.size+1);
   }
  }
  return numbers;
 }

 const questionOrdinal = position => position===undefined ? '' : String(position).padStart(2,'0')+'.';

 function renderReview(values) {
  const title=el('p','Revisa tus respuestas antes de finalizar el cuestionario.');
  const toggle=el('button','Mostrar todas las respuestas',{
   type:'button',class:'button outline','aria-controls':'respuestas-revision','aria-expanded':'false',
  });
  const status=el('p','',{class:'sr-only',role:'status'});
  const results=el('div','',{id:'respuestas-revision',class:'review review-answers'});
  const groups=[];
  const numbers=questionNumbers(values);
  for (const section of sections) {
   if (section.review || !visible(section.visibility,values)) continue;
   const questions=expand(section).filter(q=>questionVisible(q,values));
   if (!questions.length) continue;
   const group=el('details','',{class:'review-section'});
   const list=el('dl');
   const matrixLists=new Map();
   for (const q of questions) {
    const choices=q.type==='country' ? [...countries,...q.options] : q.options || [];
    const answer=[].concat(values[q.id] || []).map(value=>{
     const option=choices.find(choice=>choice.id===value);
     const note=option && values[q.id+'__'+option.id];
     return (option?.label || value)+(note ? ' — '+note : '');
    }).join(', ');
    const label=q.countryField ? q.labels[values[q.countryField]] || q.labels.default : q.text;
    const term=el('dt');
    const matrix=q.matrixGroup;
    const value=el('dd',answer || 'Sin respuesta');
    if (matrix) {
     if (!matrixLists.has(matrix.id)) {
      const matrixTitle=el('dt');
      matrixTitle.append(el('strong',questionOrdinal(numbers.get(matrix.id)),{class:'iad-question-number'}),' ',questionPrompt(matrix));
      const items=el('dl');
      const body=el('dd');
      body.append(items);
      list.append(matrixTitle,body);
      matrixLists.set(matrix.id,items);
     }
     term.append(questionPrompt(q,label));
     matrixLists.get(matrix.id).append(term,value);
    } else {
     term.append(el('strong',questionOrdinal(numbers.get(q.id)),{class:'iad-question-number'}),' ',questionPrompt(q,label));
     list.append(term,value);
    }
   }
   group.append(el('summary',section.title),list);
   groups.push(group);
   results.append(group);
  }
  function updateToggle() {
   const expanded=groups.length>0 && groups.every(group=>group.open);
   toggle.setAttribute('aria-expanded',String(expanded));
   toggle.textContent=expanded ? 'Ocultar todas las respuestas' : 'Mostrar todas las respuestas';
  }
  results.addEventListener('toggle',updateToggle,true);
  toggle.addEventListener('click',()=>{
   const expandAll=groups.some(group=>!group.open);
   for (const group of groups) group.open=expandAll;
   updateToggle();
   status.textContent=expandAll ? 'Se han desplegado todas las categorías.' : 'Se han plegado todas las categorías.';
  });
  const organization=$('codigo-detalles');
  if (code==='E4.1') {
   organization.classList.add('iad-organization-review');
   if (!organization.closest('#campos')) organization.open=true;
   $('codigo-organizacion-hint').textContent='Si tu empresa u organización te ha dado un código, introdúcelo para vincular tus respuestas con ella. Si no tienes código, puedes enviar las respuestas igualmente.';
   $('campos').replaceChildren(organization,title,toggle,status,results);
  } else {
   $('campos').replaceChildren(title,toggle,status,results,...(consultation ? [] : [organization]));
  }
 }

 let fields=[];
 const matrixFields=new Map();
 function updateVisibility() {
  const values=consultation?formation:answers;
  const numbers=questionNumbers(values);
  for (const [id,{group,number}] of matrixFields) {
   const position=numbers.get(id);
   group.hidden=position===undefined;
   number.textContent=questionOrdinal(position);
  }
  for (const {q,wrapper,number,prompt} of fields) {
   const position=numbers.get(q.matrixGroup?.id || q.id);
   wrapper.hidden=position===undefined || !questionVisible(q,values);
   const ordinal=questionOrdinal(position);
   if (number.textContent!==ordinal) number.textContent=ordinal;
   if (q.countryField) {
    const label=q.labels[values[q.countryField]] || q.labels.default;
    if (prompt.textContent!==label) prompt.replaceChildren(el('strong',label));
   }
   for (const control of wrapper.querySelectorAll('input,select,textarea')) {
    control.disabled=Boolean(wrapper.hidden || control.closest('[hidden]'));
   }
  }
 }
 function renderSteps() {
  const values=consultation?formation:answers;
  const visibleSteps=sections.map((entry,i)=>({entry,i})).filter(({entry})=>visible(entry.visibility,values));
  const position=visibleSteps.findIndex(({i})=>i===index)+1;
  $('avance').textContent='Paso '+position+' de '+visibleSteps.length;
  const steps=visibleSteps.map(({entry,i},number)=>{
   const answered=sectionHasAnswers(entry,values);
   return {i,answered,label:(number+1)+'. '+entry.title};
  });
  stepRoute.replaceChildren(...steps.map(({i,answered,label})=>{
   const option=el('option',label,{value:String(i)});
   option.classList.toggle('has-answers',answered);
   option.disabled=i>furthest || Boolean(fixedRequest && i!==index);
   return option;
  }));
  stepRoute.value=String(index);
  $('pasos-cuestionario').replaceChildren(...steps.map(({i,answered,label})=>{
   const current=i===index;
   const step=el('li','',{class:current?'current':i<index?'done':''});
   step.classList.toggle('has-answers',answered);
   const button=el('button',label,{type:'button',class:'step-link'});
   if (answered) button.append(el('span',' (contiene respuestas)',{class:'sr-only'}));
   if (current) button.setAttribute('aria-current','step');
   button.disabled=i>furthest || Boolean(fixedRequest && !current);
   button.addEventListener('click',()=>navigateToStep(i));
   step.append(button);
   return step;
  }));
  $('anterior').hidden=index===0 && !consultation;
  $('siguiente').textContent=nextSection(1)<0 ? (consultation?'Enviar consulta voluntaria':'Enviar respuestas') : 'Continuar';
 }
 const stepRoute = $('iad-step-route');
 stepRoute.addEventListener('change',()=>navigateToStep(Number(stepRoute.value)));

 function navigateToStep(next) {
  if (sending || fixedRequest || next===index || (next>index && !validate())) {
   stepRoute.value=String(index);
   return;
  }
  index=next;
  clearRestoreNotice();
  render();
 }

 function render({focusQuestion=false,restoreFocusId=''}={}) {
  furthest=Math.max(furthest,index);
  const section=sections[index];
  const content=$('campos');
  const navigation=$('acciones-cuestionario');
  navigation.classList.toggle('wizard-action',Boolean(section.review));
  navigation.classList.toggle('is-review',Boolean(section.review));
  const actions=[$('error-respuesta'),$('estado-envio'),navigation];
  if (section.review) content.before(...actions);
  else $('formulario').append(...actions);
  $('titulo-bloque').textContent=section.title;
  renderSteps();
  const values=consultation?formation:answers;
  fields=[];
  matrixFields.clear();
  if (section.review) renderReview(values);
  else {
   const organizationDetails=$('codigo-detalles');
   if (organizationDetails.closest('#campos')) {
    if (organizationDetails.classList.contains('iad-organization-review')) {
     organizationDetails.classList.remove('iad-organization-review');
     $('codigo-organizacion-hint').textContent='Úsalo si te lo ha dado tu empresa u organización. Si no lo tienes, puedes continuar.';
    }
    $('inicio-cuestionario').prepend(organizationDetails);
   }
   fields=expand(section).map(q=>createControl(q,values));
   const blocks=(section.instructions || []).map(text=>el('p',text));
   for (const {q,wrapper} of fields) {
    const matrix=q.matrixGroup;
    if (!matrix) {blocks.push(wrapper);continue;}
    if (!matrixFields.has(matrix.id)) {
     const group=el('fieldset','',{class:'iad-question-group'});
     const legend=el('legend');
     const number=el('strong','',{class:'iad-question-number'});
     legend.append(number,' ',questionPrompt(matrix));
     group.append(legend,...(matrix.instructions || []).map(text=>el('p',text)));
     if (matrix.options.some(option=>Number.isInteger(option.score))) group.append(scaleKey(matrix.options));
     matrixFields.set(matrix.id,{group,number});
     blocks.push(group);
    }
    matrixFields.get(matrix.id).group.append(wrapper);
   }
   $('campos').replaceChildren(...blocks);
  }
  $('error-respuesta').textContent='';
  blockView('preguntas');
  updateVisibility();
  const firstQuestion = fields.find(({wrapper,controls})=>!wrapper.hidden && controls.some(({input})=>!input.disabled));
  const options = firstQuestion?.controls.filter(({input})=>!input.disabled) || [];
  const target = options.find(({input})=>input.checked)?.input || options[0]?.input || $('titulo-bloque');
  if (focusQuestion) {
   target.focus({preventScroll:true});
   (firstQuestion?.wrapper || target).scrollIntoView({block:'start',behavior:'instant'});
  } else if (restoreFocusId) {
   document.getElementById(restoreFocusId)?.focus({preventScroll:true});
  }
  saveDraft();
 }
 function questionError(q,values) {
  const selected=[].concat(values[q.id] || []);
  if (!selected.length && q.required===true) return 'Responde a esta pregunta.';
  if (q.maxSelections && selected.length>q.maxSelections) return 'Selecciona como máximo '+q.maxSelections+' opciones.';
  if (q.options?.some(option=>option.allowOtherText && selected.includes(option.id) &&
      !String(values[q.id+'__'+option.id] || '').trim())) return 'Especifica la opción seleccionada.';
  return '';
 }

 function validate() {
  const values=consultation?formation:answers;
  for (const {q,wrapper,controls,error,details} of fields) {
   if (wrapper.hidden) continue;
   const message=questionError(q,values);
   if (message) {
    error.textContent=message;
    const detail=[...details.values()].find(d=>!d.field.hidden && !d.input.value.trim());
    const input=detail?.input || controls[0].input;
    input.setAttribute('aria-invalid','true');
    input.focus();
    return false;
   }
  }
  return true;
 }

 function populateFinalResponses() {
  if (['E4.1','ET.3'].includes(code) && window.IADFichaResultados) {
   const includeConsultation=code==='ET.3' && consultation && Object.keys(formation).length>0;
   const responseSet=includeConsultation?{...answers,...formation}:answers;
   const extras=includeConsultation && instrument.optionalConsultation ? {sections:[instrument.optionalConsultation]} : undefined;
   window.IADFichaResultados.render({studyId:code,instrument,answers:responseSet,countries,extras});
   return;
  }
  const target=$('final-responses-content');
  const hasSavedAnswers=Object.keys(consultation?formation:answers).length>0;
  let source=$('respuestas-revision');
  // Al recuperar la pantalla de gracias tras recargar, la vista de revisión aún no existe.
  // Generarla desde el estado guardado permite consultar las respuestas también en ese caso.
  if (hasSavedAnswers && (!source || !source.querySelector(':scope > details'))) {
   renderReview(consultation?formation:answers);
   source=$('respuestas-revision');
  }
  const groups=source && hasSavedAnswers ? [...source.children].filter(node=>node.matches('details')).map(node=>{
   const clone=node.cloneNode(true); clone.open=false; return clone;
  }) : [];
  if (code==='E4.1' && organizationCode) {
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
  toggle.setAttribute('aria-expanded','false');
  toggle.textContent='Mostrar todas las respuestas';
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

 function finish(message,offer=false,recorded=false) {
  $('estado-borrador').textContent='';
  if (recorded && completedKey) {
   try {sessionStorage.setItem(completedKey,JSON.stringify({message,offer,answers:structuredClone(consultation?formation:answers),organizationCode}));} catch {}
  }
  populateFinalResponses();
  const repeat=$('repeat-completed');
  repeat.hidden=!endpoint || !read(completedKey,null);
  repeat.href='cuestionario.html?estudio='+encodeURIComponent(code)+'&repetir=1';
  storeState({view:'fin',message,offer});
  blockView('fin');
  $('confirmacion').textContent=message;
  $('oferta-formativa').hidden=!offer;
  for (const link of $('fin').querySelectorAll('[data-next-study]')) link.hidden=link.dataset.nextStudy===code;
  $('titulo-fin').focus();
 }
 function nextSection(direction) {
  const values=consultation?formation:answers;
  for (let next=index+direction;next>=0 && next<sections.length;next+=direction) {
   if (visible(sections[next].visibility,values)) return next;
  }
  return -1;
 }
 $('inicio-cuestionario').addEventListener('submit',event=>{
  event.preventDefault();
  if (sending) return;
  const consent=$('aceptar-cuestionario');
  $('error-consentimiento').textContent='';
  consent.removeAttribute('aria-invalid');
  if (!consent.checked) {
   $('error-consentimiento').textContent='Marca la casilla de participación voluntaria para comenzar.';
   consent.setAttribute('aria-invalid','true');
   consent.focus();
   return;
  }
  personalCode='';
  try {personalCode=JSON.parse(sessionStorage.getItem(personalStorage)) || '';} catch {}
  organizationCode=$('codigo-organizacion').value.trim();
  sections=questionnaireSections();
  index=0;
  furthest=0;
  render();
  timingTracker.start();
 });
 $('codigo-organizacion').addEventListener('input',()=>{
  organizationCode=$('codigo-organizacion').value.trim();
  if (!$('preguntas').hidden && !fixedRequest) saveDraft();
 });
 $('anterior').addEventListener('click',()=>{
  if (sending || fixedRequest) return;
  clearRestoreNotice();
  const previous=nextSection(-1);
  if (previous>=0) {index=previous;render();}
  else if (consultation) finish('Tus respuestas al estudio ya están registradas.');
  else {blockView('introduccion'); $('intro-titulo').focus();}
 });
 $('formulario').addEventListener('submit',async event=>{
  event.preventDefault();
  if (sending || (!fixedRequest && !validate())) return;
  clearRestoreNotice();
  const following=nextSection(1);
  if (!fixedRequest && following>=0) {index=following;render({focusQuestion:true});return;}
  if (!fixedRequest) {
   const values=consultation?formation:answers;
   const invalid=sections.findIndex(section=>!section.review && visible(section.visibility,values) &&
    expand(section).some(q=>questionVisible(q,values) && questionError(q,values)));
   if (invalid>=0) {index=invalid;render();validate();return;}
  }
  if (consultation && !['o01','o02'].includes(formation.C01)) {
   finish('Tus respuestas al estudio ya están registradas.');
   return;
  }
  sending=true;
  $('siguiente').disabled=true;
  $('error-respuesta').textContent='';
  $('formulario').setAttribute('aria-busy','true');
  $('estado-envio').hidden=false;
  try {
   const metadata=timingTracker.metadata();
   if (!fixedRequest && !consultation) {
    organizationCode=$('codigo-organizacion').value.trim();
    $('codigo-organizacion').removeAttribute('aria-invalid');
    $('error-inicio').textContent='';
    edition=(await send({kind:'edition',studyId:code,version:instrument.version})).edition;
   }
   fixedRequest ||= consultation ?
    {kind:'consulta-formativa',consultationId,studyId:code,version:instrument.version,consent:true,answers:structuredClone(formation),metadata} :
    {kind:'study',studyId:code,version:instrument.version,edition,submissionId,submissionProof,consent:true,
     personalCode,organizationCode,answers:structuredClone(answers),metadata};
   saveDraft();
   const result=await send(fixedRequest);
   fixedRequest=null;
   if (!consultation && result.personalCode) {
    try { sessionStorage.setItem(personalStorage,JSON.stringify(result.personalCode)); } catch {}
   }
   finish(consultation?'Consulta formativa guardada.':'Tus respuestas se han guardado correctamente.',!consultation && !!instrument.optionalConsultation,!consultation);
  } catch(error) {
   if (error.retryable===false) fixedRequest=null;
   if (error.message.startsWith('El código personal no es válido') && error.retryable===false) {
    personalCode='';
    try {sessionStorage.removeItem(personalStorage);} catch {}
    $('error-respuesta').textContent='La vinculación de esta pestaña ya no está disponible. Vuelve a pulsar «Enviar respuestas».';
   } else if (error.message.startsWith('El código de organización no es válido')) {
    $('codigo-detalles').open=true;
    $('codigo-organizacion').setAttribute('aria-invalid','true');
    $('error-inicio').textContent=error.message;
    $('codigo-organizacion').focus();
    saveDraft();
    return;
   } else $('error-respuesta').textContent=error.message;
   saveDraft();
   $('error-respuesta').focus();
  } finally {
   sending=false;
   $('siguiente').disabled=false;
   $('estado-envio').hidden=true;
   $('formulario').removeAttribute('aria-busy');
  }
 });
 $('abrir-consulta').addEventListener('click',()=>{
  consultation=true;
  sections=questionnaireSections();
  index=0;
  furthest=0;
  timingTracker.reset();
  render();
  timingTracker.start();
 });
 async function start() {
  if (!Object.prototype.hasOwnProperty.call(files,code)) throw new Error('El cuestionario solicitado no está disponible.');
  const [study,config,countryList,privacy]=await Promise.all([
   json('datos/'+files[code]),json('datos/config.json'),json('datos/paises.json'),json('datos/privacidad.json'),
  ]);
  instrument=study;
  const candidate=config.submitUrl;
  if(candidate==='/api/iad') endpoint=candidate;
  else {try {const url=new URL(candidate,location.href);endpoint=url.protocol==='https:'&&url.hostname==='script.google.com'&&/^\/macros\/s\/[\w-]+\/exec$/.test(url.pathname)?url.href:'';} catch {endpoint='';}}
  countries=countryList;
  if (!endpoint) { $('cuestionario-meta').textContent='Guardado no disponible'; $('modo').textContent='La participación está deshabilitada hasta que se configure el servicio de guardado.'; $('inicio-cuestionario').querySelector('button[type=submit]').disabled=true; return; }
  draftKey='iad:fase1:borrador:'+code+':'+study.version+':'+(endpoint?'guardado':'vista-previa');
  completedKey='iad:fase1:completado:'+code+':'+study.version;
  if (repeatRequested || resetRequested) {
   try {sessionStorage.removeItem(completedKey);sessionStorage.removeItem(draftKey);} catch {}
   params.delete('repetir'); params.delete('reiniciar');
   history.replaceState(null,'',location.pathname+(params.toString()?'?'+params:''));
  } else {
   previousCompletion=read(completedKey,null);
  }
  const title = code === 'E4.1' ? 'Organizaciones' : study.title;
  document.title = title + ' - Investigar Accesibilidad Digital';
  $('titulo').textContent = title;
  $('descripcion').textContent=study.description;
  $('cuestionario-miga').textContent=title;
  $('cuestionario-meta').textContent='Estudio activo · '+study.durationMinutes+' minutos estimados';
  const notice='Las respuestas se envían al sistema de investigación. No solicitamos tu nombre ni una cuenta de Google. Se genera un código personal seudónimo para vincular participaciones. Para analizar la participación también registramos la fecha y hora de inicio y fin, las duraciones, el tipo de dispositivo, la familia del navegador y el idioma del cuestionario. Los correos opcionales se guardan por separado y el Observatorio publica resultados agregados.';
  const contact=el('p',privacy.contactText);
  contact.append(el('a',privacy.contactLabel,{href:'mailto:'+privacy.contactEmail}),'.');
  $('cuestionario-privacidad').replaceChildren(el('p',notice),...privacy.paragraphs.map(text=>el('p',text)),contact);
  $('texto-consentimiento').textContent=privacy.consentDisplay.statement;
  $('instrucciones').replaceChildren(...(study.startInstructions || []).map(text=>el('p',text)));
  if (previousCompletion) {
   if (previousCompletion.answers) Object.assign(answers,previousCompletion.answers);
   organizationCode=previousCompletion.organizationCode || '';
   sections=questionnaireSections(); render();
   finish(previousCompletion.message || 'Tus respuestas se han guardado correctamente.',previousCompletion.offer===true);
   return;
  }
  if (!restoreState()) blockView('introduccion');
 }
 start().catch(error=>$('modo').textContent=error.message);
})();
