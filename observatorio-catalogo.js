(async () => {
  const status = document.getElementById('observatory-status');
  const error = document.getElementById('observatory-error');
  const cards = document.getElementById('observatory-cards');
  const summaries = cards.querySelectorAll('[data-observatory-study]');
  const format = new Intl.NumberFormat('es-ES');
  const panels = cards.querySelectorAll('[data-results-study]');
  const instruments = {
    'E4.1':'E4.1_Perfil_Organizacion.json',
    'ET.3':'ET.3_IA_Accesibilidad.json',
  };

  function element(tag, value) {
    const node = document.createElement(tag);
    node.textContent = value;
    return node;
  }

  async function loadJson(url) {
    const response = await fetch(url,{signal:AbortSignal.timeout(20000)});
    if (!response.ok) throw new Error('Respuesta no disponible');
    return response.json();
  }

  async function renderResults(panel, snapshot) {
    const id = panel.dataset.resultsStudy;
    const message = panel.querySelector('.observatory-results-status');
    const content = panel.querySelector('.observatory-results-content');
    const result = snapshot?.studies?.[id];
    if (!Number.isSafeInteger(result?.total) || result.total < 1) {
      message.textContent = result ? 'Resultados reservados o con datos insuficientes.' : 'Sin resultados publicados.';
      return;
    }
    message.textContent = 'Cargando el detalle de los resultados…';
    content.setAttribute('aria-busy','true');
    try {
      const instrument = await loadJson('datos/' + instruments[id]);
      const countries = id === 'E4.1' ? await loadJson('datos/paises.json') : [];
      const sections = [];
      for (const section of instrument.sections) {
        const group = document.createElement('section');
        group.append(element('h4',section.title));
        for (const question of section.questions) {
          if (question.type === 'text') continue;
          const items = question.rows
            ? question.rows.map(row => ({id:question.id+'__'+row.id,label:question.text+' '+row.text}))
            : [{id:question.id,label:question.text}];
          const options = question.type === 'country'
            ? [...countries,...(question.options || [])] : question.options || [];
          for (const item of items) {
            const summary = result.questions?.[item.id];
            if (!summary) continue;
            const list = document.createElement('ul');
            for (const option of options) {
              if (Object.hasOwn(summary.counts || {},option.id)) {
                list.append(element('li',option.label+' · '+format.format(summary.counts[option.id])));
              }
            }
            group.append(element('h5',item.label),element('p',format.format(summary.n)+' respuestas a esta pregunta.'));
            if (Number.isFinite(summary.mean)) group.append(element('p','Media de la escala: '+format.format(summary.mean)+'.'));
            if (list.childElementCount) group.append(list);
            if (summary.partial) group.append(element('p','Algunas categorías se reservan para proteger la privacidad.'));
          }
        }
        if (group.childElementCount > 1) sections.push(group);
      }
      content.replaceChildren(...sections);
      message.textContent = format.format(result.total)+' respuestas en el agregado.'
        + (sections.length ? '' : ' Sin desglose publicado por pregunta.');
    } catch {
      message.textContent = 'No se pudo cargar el detalle de los resultados. Recarga la página para volver a intentar.';
    } finally {
      content.removeAttribute('aria-busy');
    }
  }

  status.textContent = 'Cargando resultados…';
  cards.setAttribute('aria-busy','true');
  let published;
  let loadFailed = false;
  try {
    const requestOptions = {cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(20000)};
    const configResponse = await fetch('datos/config.json',requestOptions);
    if (!configResponse.ok) throw new Error('No se pudo leer la configuración del servicio.');
    const {submitUrl} = await configResponse.json();
    let resultsUrl;
    if (submitUrl === '/api/iad') resultsUrl = '/api/observatorio';
    else {
      resultsUrl = new URL(submitUrl,location.href);
      if (resultsUrl.protocol !== 'https:' || resultsUrl.hostname !== 'script.google.com' ||
          !/^\/macros\/s\/[\w-]+\/exec$/.test(resultsUrl.pathname)) throw new Error('URL de servicio no válida.');
      resultsUrl.searchParams.set('action','observatorio');
      resultsUrl.searchParams.set('_',Date.now().toString());
    }
    const response = await fetch(resultsUrl,requestOptions);
    if (!response.ok) throw new Error('No se pudieron consultar los resultados.');
    const snapshot = await response.json();
    if (snapshot.ok !== true) {
      status.textContent = 'Todavía no hay resultados publicados.';
      for (const summary of summaries) {
        if (summary.dataset.preparation === 'false') summary.textContent = 'Sin resultados publicados.';
      }
      return;
    }
    published = snapshot;
    for (const summary of summaries) {
      const result = snapshot.studies?.[summary.dataset.observatoryStudy];
      if (Number.isSafeInteger(result?.total) && result.total > 0) {
        summary.textContent = result.total === 1 ? '1 respuesta en el agregado.' : format.format(result.total) + ' respuestas en el agregado.';
      } else if (result) {
        summary.textContent = 'Resultados reservados o con datos insuficientes.';
      } else if (summary.dataset.preparation === 'false') {
        summary.textContent = 'Sin resultados publicados.';
      }
    }
    status.textContent = 'Resultados publicados del Observatorio.';
  } catch {
    loadFailed = true;
    status.textContent = '';
    error.textContent = 'No se pudieron cargar los resultados. Recarga la página para volver a intentar.';
  } finally {
    cards.removeAttribute('aria-busy');
    for (const panel of panels) {
      const openResults = () => {
        if (!panel.open) return;
        panel.removeEventListener('toggle',openResults);
        if (loadFailed) {
          panel.querySelector('.observatory-results-status').textContent = 'No se pudieron consultar los resultados.';
        } else {
          void renderResults(panel,published);
        }
      };
      panel.addEventListener('toggle',openResults);
      openResults();
    }
  }
})();
