/* Ficha individual descriptiva para los estudios IAD. Lee el JSON y las respuestas de la sesión. */
(() => {
 'use strict';

 const CONFIG = {
  'E3.1': {
   title:'Perfil profesional',
   note:'Este resumen describe las respuestas que has declarado. No es una evaluación ni una certificación de tus competencias.',
   blocks:[
    {title:'Identificación del perfil',icon:'user',items:[['P02','Situación profesional'],['P04','Sector de actividad'],['P08','País'],['P06','Papel de la accesibilidad digital']]},
    {title:'Indicadores destacados',icon:'chart',items:[['P09','Experiencia profesional'],['P10','Tiempo de aprendizaje'],['P11','Dedicación semanal'],['P22','Conocimientos percibidos']]},
    {title:'Actividad profesional',icon:'brief',items:[['P03','Áreas de actividad'],['P05','Tareas relacionadas con la accesibilidad'],['P12','Métodos y herramientas de evaluación']]},
    {title:'Formación y aprendizaje',icon:'grad',items:[['P14','Principal vía de aprendizaje'],['P13','Otras vías de aprendizaje'],['P15','Temáticas de formación'],['P16','Modalidades de formación'],['P17','Actividades prácticas'],['P18','Métodos de evaluación del aprendizaje'],['P19','Certificaciones y titulaciones'],['P20','Certificación profesional vigente']]},
    {title:'Recursos y motivación',icon:'book',items:[['P21','Recursos de consulta'],['P23','Satisfacción con las tareas'],['P24','Disfrute con las tareas']]},
   ],
  },
  'E4.1': {
   title:'Situación de la organización',
   note:'Ficha descriptiva basada en las respuestas de la persona participante. No calcula una puntuación ni asigna un nivel de madurez.',
   blocks:[
    {title:'Características de la organización',icon:'building',items:[['P01','Tipo de organización'],['P02','Sector de actividad'],['P03','Tamaño'],['P04','País'],['P05','Funciones de quien responde'],['P06','Responsabilidad']]},
    {title:'Integración de la accesibilidad digital',icon:'check',items:[['P10','Importancia atribuida'],['P11','Prioridad actual'],['P14','Apoyo de la dirección'],['P15','Desde cuándo se considera'],['P16','Situación actual'],['P17','Recursos y compromisos existentes']]},
    {title:'Procesos y práctica organizacional',icon:'brief',items:[['P07','Recursos digitales de la organización'],['P18','Actuaciones de los últimos 12 meses']]},
    {title:'Formación y competencias',icon:'grad',items:[['P08','Conocimientos de quien responde'],['P09','Conocimientos de la organización']]},
    {title:'Seguimiento y mejora',icon:'chart',items:[['P19','Cambio de prioridad'],['P20','Evolución prevista de recursos'],['P21','Dificultades'],['P22','Apoyos útiles'],['P23','Actuaciones previstas'],['P24','Interés en profundizar'],['P25','Cambio considerado necesario']]},
   ],
  },
  'ET.3': {
   title:'IA y accesibilidad digital',
   note:'Los conocimientos y niveles son autodeclarados. La diferencia entre nivel actual y deseado es descriptiva; no mide objetivamente la competencia.',
   stages:[
    {title:'Bloque común',blocks:[
     {title:'Perfil de uso de IA',icon:'user',items:[['P01','Ámbitos de actividad'],['P02','Relación con la accesibilidad'],['P03','Frecuencia de uso'],['P04','Herramientas utilizadas']]},
     {title:'Experiencia y objetivos',icon:'brief',items:[['P05','Conocimientos declarados'],['P06','Objetivos formativos'],['P07','Objetivo principal']]},
    ]},
    {title:'Bloque avanzado',blocks:[
     {title:'Competencias y necesidades',icon:'chart',items:[['P10','Ámbitos prioritarios']],comparison:{current:'P08',desired:'P09'}},
     {title:'Prácticas, verificación y riesgos',icon:'check',items:[['P18A','Tareas de accesibilidad realizadas con IA'],['P11','Comprobación de resultados'],['P12','Confianza en los resultados'],['P13','Dificultades'],['P14','Necesidades de formación responsable']]},
     {title:'Preferencias formativas',icon:'grad',items:[['P15','Profundidad técnica'],['P16','Dedicación preferida'],['P17','Actividades preferidas'],['P18','Acceso a herramientas'],['P19','Problema que desea resolver'],['P20','Solución que desea aprender'],['P25','Soluciones que desea construir']]},
    ]},
   ],
  },
 };

 const ICONS={
  user:'<circle cx="10" cy="8" r="4"/><path d="M3 21v-2a7 7 0 0 1 14 0v2M19 8v6m-3-3h6"/>',
  brief:'<rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V4h8v3M3 13h18M10 13v2h4v-2"/>',
  grad:'<path d="m2 8 10-5 10 5-10 5-10-5zM6 10v6c4 3 8 3 12 0v-6M22 8v7"/>',
  book:'<path d="M12 5c-3-2-6-2-9-1v15c3-1 6-1 9 1 3-2 6-2 9-1V4c-3-1-6-1-9 1v15"/>',
  chart:'<path d="M4 20V10m5 10V4m5 16v-7m5 7V7M2 20h20"/>',
  check:'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="m8 11 2.5 2.5L16 8m-8 9h8"/>',
  building:'<path d="M3 21h18M5 21V5l7-3 7 3v16M9 8h1m4 0h1m-6 4h1m4 0h1m-6 4h1m4 0h1"/>',
 };
 const own=(object,key)=>Object.prototype.hasOwnProperty.call(object||{},key);
 const populated=value=>{
  if(Array.isArray(value))return value.length>0;
  if(value===undefined||value===null||String(value).trim()==='')return false;
  if(typeof value==='string'&&value.trim().startsWith('[')){try{return JSON.parse(value).length>0;}catch{}}
  return true;
 };
 function valuesOf(value){if(Array.isArray(value))return value;if(typeof value==='string'&&value.trim().startsWith('[')){try{const parsed=JSON.parse(value);if(Array.isArray(parsed))return parsed;}catch{}}return populated(value)?[value]:[];}
 function conditionMatches(rule,answers){
  if(!rule)return true;
  const selected=valuesOf(answers[rule.question]);
  const matches=selected.some(value=>(rule.optionIds||[]).includes(value));
  return ['notContains','notContainsAny'].includes(rule.operator)?!matches:matches;
 }
 function answerLabel(question,value,countries=[]){
  if(value==='not_applicable')return 'No aplica';
  if(value===null||value===undefined||value==='')return '';
  if(question.type==='country'){
   if(value==='other')return answersOther(question,value) || 'Otro';
   const entry=(Array.isArray(countries)?countries:[]).find(item=>item?.id===value||item?.code===value);
   return entry?.label||entry?.name||question.labels?.[value]||String(value);
  }
  const option=(question.options||[]).find(item=>item.id===value);
  return option?.label||String(value);
 }
 function answersOther(question,value){return question.allowOtherText?value:'';}
 function responseFor(question,answers,countries=[]){
  if(question.type==='matrix'){
   const rows=(question.rows||[]).map(row=>{
    const raw=answers[question.id+'__'+row.id];
    return {id:row.id,label:row.text,value:populated(raw)?answerLabel({...question,type:'single'},raw,countries):'',raw,answered:populated(raw)};
   });
   return {id:question.id,text:question.text,type:'matrix',rows,answered:rows.filter(row=>row.answered).length,required:question.required===true};
  }
  const raw=answers[question.id];
  const selected=valuesOf(raw);
  const answer=question.type==='multiple'
   ? selected.map(value=>({id:value,label:answerLabel(question,value,countries),other:answers[question.id+'__'+value]||''}))
   : question.type==='country' && selected[0]==='other'
    ? String(answers[question.id+'__other']||question.labels?.other||'Otro')
    : question.type==='text' ? String(raw||'')
    : selected.length ? answerLabel(question,selected[0],countries)+(answers[question.id+'__'+selected[0]]?' — '+answers[question.id+'__'+selected[0]]:'') : '';
  const answered=question.type==='multiple'?selected.length>0:populated(raw);
  return {id:question.id,text:question.text,type:question.type,answer,raw,answered,required:question.required===true,visibility:question.visibility};
 }
 function normalizeSections(instrument,answers,countries=[],extras){
  const all=[...(instrument.sections||[])];
  if(extras?.sections?.length)all.push(...extras.sections);
  const result=[];
  for(const section of all){
   if(!conditionMatches(section.visibility,answers))continue;
   const questions=[];let count=0;
   for(const question of section.questions||[]){
    const row=responseFor(question,answers,countries);
    const isVisible=conditionMatches(question.visibility,answers);
    const explicitlyNotApplicable=question.visibility?.whenHidden==='not_applicable'&&answers[question.id]==='not_applicable';
    if(!isVisible&&!explicitlyNotApplicable)continue;
    if(!row.answered&&row.type==='matrix'&&!row.rows.some(item=>item.answered)){
      row.rows=row.rows.map(item=>({...item,answerText:question.required===true?'Sin respuesta':'Sin respuesta (opcional)'}));
    }
    if(row.type==='matrix'){
     for(const cell of row.rows)if(!cell.answered)cell.answerText=question.required===true?'Sin respuesta':'Sin respuesta (opcional)';
     count+=row.answered;
    }else{
     if(!row.answered)row.answer=question.required===true?'Sin respuesta':'Sin respuesta (opcional)';
     count+=row.answered?1:0;
    }
    questions.push(row);
   }
   if(count>0)result.push({id:section.id,title:section.title,questions,count});
  }
  return result;
 }
 function matrixScores(question,answers){
  const scores=new Map((question?.options||[]).filter(option=>Number.isFinite(option.score)).map(option=>[option.id,option.score]));
  return new Map((question?.rows||[]).map(row=>[row.id,{row,value:answers[question.id+'__'+row.id],score:scores.get(answers[question.id+'__'+row.id]),label:answerLabel({...question,type:'single'},answers[question.id+'__'+row.id])}]));
 }
 function buildModel({studyId,instrument,answers={},countries=[],extras}={}){
  const config=CONFIG[studyId];if(!config||!instrument)return {studyId,config:null,sections:[],stages:[],total:0};
  const allSections=[...(instrument.sections||[]),...(extras?.sections||[])];
  const sections=normalizeSections(instrument,answers,countries,extras);
  const questionMap=new Map(allSections.flatMap(section=>(section.questions||[]).map(question=>[question.id,question])));
  const stages=config.stages?.map(stage=>({...stage,blocks:stage.blocks.map(block=>({...block,items:block.items.map(([id,label])=>({id,label,question:questionMap.get(id)})),comparison:block.comparison||null}))}))||[];
  const blocks=config.blocks?.map(block=>({...block,items:block.items.map(([id,label])=>({id,label,question:questionMap.get(id)}))}))||[];
  const currentQuestion=questionMap.get('P08'),desiredQuestion=questionMap.get('P09');
  const comparison=currentQuestion&&desiredQuestion?(()=>{
   const current=matrixScores(currentQuestion,answers),desired=matrixScores(desiredQuestion,answers);
   return [...current.keys()].map(id=>{const a=current.get(id),b=desired.get(id);return {id,label:a.row.text,current:a.label||'',desired:b?.label||'',currentScore:a.score,desiredScore:b?.score,difference:Number.isFinite(a.score)&&Number.isFinite(b?.score)?b.score-a.score:null,answered:populated(a.value)||populated(b?.value)};}).filter(item=>item.answered);
  })():[];
  return {studyId,config,sections,blocks,stages,comparison,total:sections.reduce((sum,section)=>sum+section.count,0)};
 }
 function element(tag,className,text){const node=document.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=String(text);return node;}
 function addIcon(parent,name){const wrapper=element('span','iad-ficha-icon');wrapper.setAttribute('aria-hidden','true');const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('focusable','false');const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d',ICONS[name]||ICONS.book);svg.append(path);wrapper.append(svg);parent.append(wrapper);}
 function labelFor(question,value,countries){return answerLabel(question,value,countries);}
 function renderEntry(parent,entry,answers,countries,headingLevel=5){
  const question=entry.question;if(!question)return;
  if(question.type==='matrix'){
   const lines=(question.rows||[]).map(row=>({row,value:answers[question.id+'__'+row.id]})).filter(item=>populated(item.value));
   if(!lines.length)return;
   const group=element('div','iad-ficha-fact iad-ficha-matrix-fact');group.append(element('h'+headingLevel,'',entry.label));const list=element('ul','iad-ficha-tags');
   for(const item of lines){const li=element('li','iad-ficha-tag');li.append(element('span','iad-ficha-tag-label',item.row.text),element('span','iad-ficha-tag-value',labelFor({...question,type:'single'},item.value,countries)));list.append(li);}group.append(list);parent.append(group);return;
  }
  const raw=answers[question.id],values=valuesOf(raw);if(!populated(raw))return;
  const group=element('div','iad-ficha-fact');group.append(element('h'+headingLevel,'',entry.label));
  if(question.type==='multiple'){
   const list=element('ul','iad-ficha-tags');for(const value of values){const text=labelFor(question,value,countries);const other=answers[question.id+'__'+value];const li=element('li','iad-ficha-tag',other?text+' — '+other:text);list.append(li);}group.append(list);
  }else if(question.type==='text')group.append(element('p','iad-ficha-open-answer',raw));
  else if(question.type==='country'&&values[0]==='other')group.append(element('p','iad-ficha-answer',String(answers[question.id+'__other']||'Otro')));
  else group.append(element('p','iad-ficha-answer',labelFor(question,values[0],countries)));
  parent.append(group);
 }
 function renderComparison(parent,rows){
  if(!rows.length)return;
  const figure=element('figure','iad-ficha-comparison');figure.append(element('figcaption','', 'Nivel actual declarado y nivel deseado declarado. La diferencia es descriptiva y no representa una medida objetiva de competencia.'));
  const wrap=element('div','iad-ficha-table-wrap');wrap.tabIndex=0;wrap.setAttribute('aria-label','Tabla de competencias actuales y deseadas. Desplázate horizontalmente si no cabe en pantalla.');const table=document.createElement('table');table.className='iad-ficha-table';table.append(element('caption','', 'Comparación de competencias actuales y deseadas'));
  const thead=document.createElement('thead'),head=document.createElement('tr');for(const title of ['Competencia','Nivel actual','Nivel deseado','Diferencia declarada']){const th=element('th','',title);th.scope='col';head.append(th);}thead.append(head);table.append(thead);
  const body=document.createElement('tbody');for(const row of rows){const tr=document.createElement('tr');const th=element('th','',row.label);th.scope='row';tr.append(th);
   const current=document.createElement('td');current.append(element('span','iad-ficha-scale-label',row.current||'Sin respuesta'));const currentBar=element('span','iad-ficha-bars');currentBar.setAttribute('aria-hidden','true');const currentFill=element('span','iad-ficha-bar iad-ficha-bar-current');currentFill.style.width=Number.isFinite(row.currentScore)?(row.currentScore*20)+'%':'0%';currentBar.append(currentFill);current.append(currentBar);tr.append(current);
   const desired=document.createElement('td');desired.append(element('span','iad-ficha-scale-label',row.desired||'Sin respuesta'));const desiredBar=element('span','iad-ficha-bars');desiredBar.setAttribute('aria-hidden','true');const desiredFill=element('span','iad-ficha-bar iad-ficha-bar-desired');desiredFill.style.width=Number.isFinite(row.desiredScore)?(row.desiredScore*20)+'%':'0%';desiredBar.append(desiredFill);desired.append(desiredBar);tr.append(desired);
   tr.append(element('td','',row.difference===null?'No comparable':(row.difference>0?'+'+row.difference:String(row.difference)+' niveles')));body.append(tr);
  }table.append(body);wrap.append(table);figure.append(wrap);parent.append(figure);
 }
 function renderBlock(parent,block,model,answers,countries,level=4){
  const card=element('article','iad-ficha-card');const heading=element('div','iad-ficha-card-heading');addIcon(heading,block.icon);heading.append(element('h'+level,'',block.title));card.append(heading);
  let hasContent=false;
  for(const item of block.items||[]){const before=card.childElementCount;renderEntry(card,item,answers,countries,level+1);if(card.childElementCount>before)hasContent=true;}
  if(block.comparison){renderComparison(card,model.comparison);hasContent=hasContent||model.comparison.length>0;}
  if(hasContent)parent.append(card);
 }
 function renderSummary(model,answers,countries){
  const root=document.getElementById('iad-individual-summary');if(!root)return;
  root.replaceChildren();if(!model.config||model.total===0){root.hidden=true;return;}root.hidden=false;
  root.append(element('p','iad-ficha-note',model.config.note));
  if(model.stages.length){
   for(const stage of model.stages){const blocks=element('section','iad-ficha-stage');let count=0;for(const block of stage.blocks){const holder=document.createDocumentFragment();renderBlock(holder,block,model,answers,countries,5);if(holder.childNodes.length){blocks.append(holder);count++;}}if(count){blocks.prepend(element('h4','iad-ficha-stage-title',stage.title));root.append(blocks);}}
  }else for(const block of model.blocks){renderBlock(root,block,model,answers,countries);}
 }
 function valueNodes(parent,item){
  if(item.type==='matrix'){
   const wrap=element('div','iad-ficha-table-wrap');wrap.tabIndex=0;wrap.setAttribute('aria-label','Tabla de respuestas de '+item.id+'. Desplázate horizontalmente si no cabe en pantalla.');const table=document.createElement('table');table.className='iad-ficha-table';table.append(element('caption','',item.text));const thead=document.createElement('thead'),head=document.createElement('tr');
   for(const title of ['Elemento', 'Respuesta']){const th=element('th','',title);th.scope='col';head.append(th);}thead.append(head);table.append(thead);const body=document.createElement('tbody');
   for(const row of item.rows){const tr=document.createElement('tr');const th=element('th','',row.id+' · '+row.label);th.scope='row';tr.append(th);tr.append(element('td','',row.answered?row.value:row.answerText||'Sin respuesta'));body.append(tr);}table.append(body);wrap.append(table);parent.append(wrap);return;
  }
  const wrapper=element('div','iad-ficha-answer-row');const dt=element('dt','');dt.append(element('span','iad-ficha-question-id',item.id),document.createTextNode(' '+item.text));const dd=document.createElement('dd');
  if(item.type==='multiple'&&Array.isArray(item.answer)){const ul=document.createElement('ul');for(const selected of item.answer){const li=element('li','',selected.other?selected.label+' — '+selected.other:selected.label);ul.append(li);}dd.append(ul);}
  else if(item.type==='text')dd.textContent=item.answer;
  else dd.textContent=item.answer||'Sin respuesta';
  wrapper.append(dt,dd);parent.append(wrapper);
 }
 function renderDetails(model){
  const destination=document.getElementById('final-responses-content');if(!destination)return;
  destination.replaceChildren();const countNode=document.getElementById('final-responses-count');
  const dimensions=[];
  for(const section of model.sections){const details=element('details','iad-ficha-dimension');const summary=document.createElement('summary');summary.append(element('span','',section.title),element('span','iad-ficha-count',section.count+' '+(section.count===1?'respuesta':'respuestas')));details.append(summary);
   for(const item of section.questions)valueNodes(details,item);dimensions.push(details);destination.append(details);}
  if(countNode)countNode.textContent=model.total+' '+(model.total===1?'respuesta contestada':'respuestas contestadas')+' en '+dimensions.length+' '+(dimensions.length===1?'dimensión':'dimensiones')+'.';
  const section=document.getElementById('final-responses-section');if(section)section.hidden=dimensions.length===0;
  const oldToggle=document.getElementById('final-responses-toggle');if(oldToggle)oldToggle.hidden=true;
  const controls=document.getElementById('iad-ficha-detail-controls');if(controls)controls.hidden=dimensions.length===0;
  const expand=document.getElementById('iad-ficha-expand-all'),collapse=document.getElementById('iad-ficha-collapse-all');
  if(expand)expand.onclick=()=>{for(const details of dimensions)details.open=true;const status=document.getElementById('final-responses-status');if(status)status.textContent='Se han desplegado todas las dimensiones de respuestas.';};
  if(collapse)collapse.onclick=()=>{for(const details of dimensions)details.open=false;const status=document.getElementById('final-responses-status');if(status)status.textContent='Se han plegado todas las dimensiones de respuestas.';};
 }
 function render(options){
  const model=buildModel(options);const answers=options?.answers||{};const countries=options?.countries||[];
  const section=document.getElementById('iad-individual-results');if(section)section.hidden=!model.config||model.total===0;
  const nav=document.getElementById('iad-individual-nav');if(nav)nav.hidden=!model.config||model.total===0;
  renderSummary(model,answers,countries);renderDetails(model);
  const detailsSection=document.getElementById('final-responses-section');if(detailsSection&&model.config)detailsSection.hidden=model.sections.length===0;
  return model;
 }
 window.IADFichaResultados={buildModel,render};
})();
