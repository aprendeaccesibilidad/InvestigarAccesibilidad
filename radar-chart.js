/* Componente SVG reutilizable para radares descriptivos con tabla equivalente. */
(() => {
 'use strict';
 let sequence=0;
 const SVG='http://www.w3.org/2000/svg';
 const el=(name,className,text)=>{const node=document.createElement(name);if(className)node.className=className;if(text!==undefined)node.textContent=String(text);return node;};
 const svgEl=(name,attrs={})=>{const node=document.createElementNS(SVG,name);for(const [key,value] of Object.entries(attrs))node.setAttribute(key,String(value));return node;};
 const number=value=>Number.isFinite(value)?value:null;
 function render({target,title,description,min=0,max=5,axes=[],series=[]}={}){
  const parent=typeof target==='string'?document.getElementById(target):target;
  if(!parent||!Array.isArray(axes)||axes.length<3||!Array.isArray(series)||!series.length)return null;
  const visibleAxes=axes.map(axis=>({...axis,value:number(axis.value)}));
  if(!visibleAxes.some(axis=>series.some(item=>number(item.values?.[axis.id])!==null)))return null;
  const id='iad-radar-'+(++sequence),titleId=id+'-title',descId=id+'-desc';
  const figure=el('figure','iad-radar');
  const caption=el('figcaption','iad-radar-caption');caption.append(el('strong','iad-radar-title',title));if(description)caption.append(el('span','iad-radar-description',description));figure.append(caption);
  const width=520,height=500,cx=260,cy=250,radius=174,labelRadius=222;
  const svg=svgEl('svg',{viewBox:`0 0 ${width} ${height}`,role:'img','aria-labelledby':`${titleId} ${descId}`,class:'iad-radar-svg'});
  const titleNode=svgEl('title',{id:titleId});titleNode.textContent=title;svg.append(titleNode);
  const descNode=svgEl('desc',{id:descId});descNode.textContent=description||'Gráfico radar. Consulta la tabla equivalente para ver los valores exactos.';svg.append(descNode);
  const point=(index,r)=>{const angle=(-Math.PI/2)+(Math.PI*2*index/visibleAxes.length);return {x:cx+Math.cos(angle)*r,y:cy+Math.sin(angle)*r};};
  const span=max-min;
  const divisions=Number.isInteger(span)&&span>0&&span<=10?span:4;
  for(let ring=1;ring<=divisions;ring++){
   const fraction=ring/divisions,coords=visibleAxes.map((_,index)=>{const p=point(index,radius*fraction);return `${p.x},${p.y}`;}).join(' ');
   svg.append(svgEl('polygon',{points:coords,class:'iad-radar-grid'}));
   const tick=svgEl('text',{x:cx+7,y:cy-radius*fraction,class:'iad-radar-scale-label','text-anchor':'start','dominant-baseline':'middle'});
   tick.textContent=String(Number((min+span*fraction).toFixed(2)));svg.append(tick);
  }
  const zeroTick=svgEl('text',{x:cx+7,y:cy-6,class:'iad-radar-scale-label','text-anchor':'start','dominant-baseline':'middle'});
  zeroTick.textContent=String(min);svg.append(zeroTick);
  visibleAxes.forEach((axis,index)=>{
   const end=point(index,radius),label=point(index,labelRadius);
   svg.append(svgEl('line',{x1:cx,y1:cy,x2:end.x,y2:end.y,class:'iad-radar-axis'}));
   const text=svgEl('text',{x:label.x,y:label.y,class:'iad-radar-axis-label','text-anchor':Math.abs(label.x-cx)<18?'middle':label.x<cx?'end':'start','dominant-baseline':label.y<cy-8?'auto':label.y>cy+8?'hanging':'middle'});
   text.textContent=axis.label;svg.append(text);
  });
  const renderedSeries=[];
  series.forEach((item,index)=>{
   const values=visibleAxes.map((axis,axisIndex)=>number(item.values?.[axis.id]));
   const complete=values.every(value=>value!==null&&value>=min&&value<=max);
   const points=values.map((value,axisIndex)=>value===null||value<min||value>max?null:point(axisIndex,((value-min)/(max-min||1))*radius));
   const color=item.color||['#830051','#174e69','#805500'][index%3];
   if(complete){svg.append(svgEl('polygon',{points:points.map(p=>`${p.x},${p.y}`).join(' '),class:'iad-radar-series',fill:color,stroke:color,'stroke-dasharray':item.dash||'none'}));}
   else points.forEach((from,index)=>{const to=points[(index+1)%points.length];if(!from||!to)return;svg.append(svgEl("path",{d:"M"+cx+","+cy+" L"+from.x+","+from.y+" L"+to.x+","+to.y+" Z",class:"iad-radar-partial-area",fill:color}));});
   points.forEach((p,axisIndex)=>{if(!p)return;const marker=index%2?svgEl('rect',{x:p.x-4,y:p.y-4,width:8,height:8,rx:1}):svgEl('circle',{cx:p.x,cy:p.y,r:4.5});marker.setAttribute('class','iad-radar-point');marker.setAttribute('fill',color);svg.append(marker);});
   renderedSeries.push({...item,color,values,complete});
  });
  figure.append(svg);
  const legend=el('ul','iad-radar-legend');renderedSeries.forEach((item,index)=>{const li=el('li','iad-radar-legend-item');const marker=el('span','iad-radar-legend-marker');marker.style.setProperty('--radar-series-color',item.color);if(index%2)marker.classList.add('is-square');li.append(marker,el('span','',item.label+(item.complete?'':' (con valores ausentes)')));legend.append(li);});figure.append(legend);
  if(renderedSeries.some(item=>!item.complete))figure.append(el('p','iad-radar-missing','Hay valores ausentes o fuera de escala. Se rellenan solo las áreas entre ejes consecutivos con datos; los huecos no se conectan ni se cierran artificialmente. La tabla conserva los valores disponibles.'));
  const wrap=el('div','iad-ficha-table-wrap');wrap.tabIndex=0;wrap.setAttribute('aria-label','Tabla de datos del gráfico '+title+'. Desplázate horizontalmente si no cabe en pantalla.');
  const table=document.createElement('table');table.className='iad-ficha-table iad-radar-table';table.append(el('caption','',`${title}. Escala de ${min} a ${max}.`));
  const thead=document.createElement('thead'),head=document.createElement('tr');const dimension=el('th','', 'Dimensión');dimension.scope='col';head.append(dimension);for(const item of renderedSeries){const th=el('th','',item.label);th.scope='col';head.append(th);}thead.append(head);table.append(thead);
  const body=document.createElement('tbody');visibleAxes.forEach((axis,index)=>{const tr=document.createElement('tr'),th=el('th','',axis.tableLabel||axis.description||axis.label);th.scope='row';tr.append(th);renderedSeries.forEach(item=>{const value=item.values[index];tr.append(el('td','',value===null?'Sin respuesta':value));});body.append(tr);});table.append(body);wrap.append(table);figure.append(wrap);
  parent.append(figure);return {figure,values:renderedSeries.map(item=>({id:item.id,label:item.label,complete:item.complete,values:item.values}))};
 }
 window.IADRadarChart={render};
})();
