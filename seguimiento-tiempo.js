(() => {
 'use strict';
 const IDLE_LIMIT_MS = 60000;

 function create({root, enabled, getSegment = () => '', onTick = () => {}}) {
  let state = {startedAt:null,activeMs:0,caseMs:{}};
  let lastSample = null;
  let lastInteraction = null;
  let timer = null;

  function measure(now = performance.now()) {
   if (lastSample === null || lastInteraction === null) return;
   const elapsed = Math.max(0,Math.min(now,lastInteraction + IDLE_LIMIT_MS)-lastSample);
   state.activeMs += elapsed;
   const segment = getSegment();
   if (segment) state.caseMs[segment] = (state.caseMs[segment] || 0) + elapsed;
   lastSample = now;
  }

  function interact() {
   if (!state.startedAt || !enabled() || document.hidden || !document.hasFocus()) return;
   const now = performance.now();
   measure(now);
   lastSample = now;
   lastInteraction = now;
  }

  function pause() {
   measure();
   lastSample = null;
   lastInteraction = null;
  }

  for (const event of ['pointerdown','keydown','input','wheel','touchmove','play']) {
   root.addEventListener(event,interact,{capture:true,passive:true});
  }
  window.addEventListener('blur',pause);
  window.addEventListener('focus',interact);
  window.addEventListener('pagehide',pause);
  window.addEventListener('pageshow',interact);
  document.addEventListener('visibilitychange',() => document.hidden ? pause() : interact());
  timer = setInterval(() => {
   if (!state.startedAt || lastSample === null) return;
   measure();
   onTick();
  },10000);

  function start(startedAt) {
   state.startedAt ||= startedAt || new Date().toISOString();
   interact();
  }

  function restore(value) {
   pause();
   state = {
    startedAt:typeof value?.startedAt === 'string' ? value.startedAt : null,
    activeMs:Number.isFinite(value?.activeMs) && value.activeMs >= 0 ? value.activeMs : 0,
    caseMs:value?.caseMs && typeof value.caseMs === 'object' && !Array.isArray(value.caseMs) ? {...value.caseMs} : {},
   };
  }

  function reset() {
   pause();
   state = {startedAt:null,activeMs:0,caseMs:{}};
  }

  function serialized() {
   measure();
   return {startedAt:state.startedAt,activeMs:state.activeMs,caseMs:{...state.caseMs}};
  }

  function metadata() {
   measure();
   const agent = navigator.userAgent;
   const browser = [
    ['Edge',/Edg(?:A|iOS)?\//], ['Opera',/OPR\/|OPiOS\//], ['Samsung Internet',/SamsungBrowser\//],
    ['Firefox',/Firefox\/|FxiOS\//], ['Chrome',/Chrome\/|CriOS\//], ['Safari',/Safari\//]
   ].find(([,pattern])=>pattern.test(agent))?.[0] || 'Otro';
   const tablet = /iPad|Tablet/i.test(agent) || /Android/i.test(agent) && !/Mobile/i.test(agent) ||
    /Macintosh/i.test(agent) && navigator.maxTouchPoints > 1;
   const device = tablet ? 'Tableta' : /Mobi|iPhone|iPod|Android/i.test(agent) ? 'Móvil' :
    /Windows|Macintosh|Linux|CrOS/i.test(agent) ? 'Ordenador' : 'Otro';
   const finishedAt = new Date().toISOString();
   return {
    startedAt:state.startedAt,
    finishedAt,
    activeSeconds:Math.floor(state.activeMs / 1000),
    caseSeconds:Object.fromEntries(Object.entries(state.caseMs).map(([key,ms])=>[key,Math.floor(ms/1000)])),
    device,browser,language:document.documentElement.lang
   };
  }

  return {start,pause,interact,restore,reset,serialized,metadata};
 }

 window.IADSeguimientoTiempo = Object.freeze({create});
})();
