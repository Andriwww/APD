const STORAGE_KEY = 'apd_offline_semanas_v1';

const DIAS_NOMBRE = {
  1: 'Lunes',
  2: 'Martes',
  3: 'Miércoles',
  4: 'Jueves',
  5: 'Viernes',
  6: 'Sábado',
  7: 'Domingo',
};

const ENFOQUES_LABEL = {
  full_body: 'Pesas · Cuerpo completo',
  tren_superior: 'Pesas · Tren superior (MD-1)',
};

const BLOQUES_LABEL = {
  empuje: 'Empuje',
  tiron: 'Tirón',
  piernas: 'Piernas',
  core: 'Core',
};

// Tu catálogo fijo (banco regulable + mancuernas de 10 kg)
const EJERCICIOS_BASE = [
  // Empuje
  { id: 1,  nombre: 'Press banca con mancuernas',              bloque: 'empuje',  series: 3, reps: '20' },
  { id: 2,  nombre: 'Press de hombros sentado',                bloque: 'empuje',  series: 3, reps: '16' },
  { id: 3,  nombre: 'Fondos en banco',                         bloque: 'empuje',  series: 3, reps: '16' },
  { id: 4,  nombre: 'Aperturas de pectoral tumbado en banco',  bloque: 'empuje',  series: 3, reps: '12' },
  { id: 5,  nombre: 'Elevaciones laterales',                   bloque: 'empuje',  series: 3, reps: '10' },
  // Tirón
  { id: 6,  nombre: 'Remo a un brazo apoyado sobre banco',     bloque: 'tiron',   series: 3, reps: '12' },
  { id: 7,  nombre: 'Curl martillo',                           bloque: 'tiron',   series: 3, reps: '20' },
  { id: 8,  nombre: 'Remo inclinado con ambas mancuernas',     bloque: 'tiron',   series: 3, reps: '10' },
  // Piernas
  { id: 9,  nombre: 'Sentadilla goblet con ambas mancuernas',  bloque: 'piernas', series: 3, reps: '10' },
  { id: 10, nombre: 'Zancadas con mancuernas',                 bloque: 'piernas', series: 3, reps: '10/pierna' },
  { id: 11, nombre: 'Peso muerto rumano con ambas mancuernas', bloque: 'piernas', series: 3, reps: '10' },
  // Core
  { id: 12, nombre: 'Completo de abdominales variados',        bloque: 'core',    series: 1, reps: '150 reps' },
];

const fechaInput = document.getElementById('fecha-lunes');
const partidoSelect = document.getElementById('dia-partido');
const porteroSelect = document.getElementById('dia-portero');
const equipoChecks = () => [...document.querySelectorAll('#dias-equipo input[type="checkbox"]')];
const form = document.getElementById('plan-form');
const statusMsg = document.getElementById('status-msg');
const weekTitle = document.getElementById('week-title');
const grid = document.getElementById('planning-grid');

let semanaActual = null;
const borradoresEdicion = new Map(); // dia_semana -> array temporal de ejercicios

// --- Persistencia local ---
function leerSemanasGuardadas() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
  } catch {
    return {};
  }
}

function guardarSemanaLocal(fechaLunes, data) {
  const todas = leerSemanasGuardadas();
  todas[fechaLunes] = data;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(todas));
}

// --- Algoritmo de planificación (mismas 5 reglas que src/planner.js) ---
function calcularSesionesSemana(diaPartido, eventosFutbol) {
  const diasConFutbol = new Set(eventosFutbol.map((e) => e.dia));
  if (diaPartido !== null) diasConFutbol.add(diaPartido);

  const diasLibresObligatorios = new Set();
  if (diaPartido === 6) diasLibresObligatorios.add(7);
  if (diaPartido === 7) diasLibresObligatorios.add(6);

  const esDiaDisponible = (d) => !diasConFutbol.has(d) && !diasLibresObligatorios.has(d);
  const esVisperaPartido = (d) => diaPartido !== null && (diaPartido - d + 7) % 7 === 1;

  const sesiones = new Map();

  for (let d = 1; d <= 5; d++) {
    if (!esDiaDisponible(d)) continue;
    const enfoque = esVisperaPartido(d) ? 'tren_superior' : 'full_body';
    if (sesiones.get(d - 1) === enfoque) continue;
    sesiones.set(d, enfoque);
  }

  const hayPartidoFinde = diaPartido === 6 || diaPartido === 7;
  if (!hayPartidoFinde) {
    const sabLibre = esDiaDisponible(6);
    const domLibre = esDiaDisponible(7);
    const enfoqueViernes = sesiones.get(5);

    const enfoqueSab = esVisperaPartido(6) ? 'tren_superior' : 'full_body';
    const enfoqueDom = esVisperaPartido(7) ? 'tren_superior' : 'full_body';

    if (sabLibre && enfoqueViernes !== enfoqueSab) {
      sesiones.set(6, enfoqueSab);
    } else if (domLibre) {
      sesiones.set(7, enfoqueDom);
    }
  }

  return [...sesiones.entries()]
    .map(([dia_semana, enfoque]) => ({ dia_semana, enfoque }))
    .sort((a, b) => a.dia_semana - b.dia_semana);
}

function seleccionarEjercicios(enfoque) {
  const bloques =
    enfoque === 'tren_superior'
      ? ['empuje', 'tiron', 'core']
      : ['empuje', 'tiron', 'piernas', 'core'];

  return EJERCICIOS_BASE
    .filter((ej) => bloques.includes(ej.bloque))
    .map((ej) => ({
      ejercicio_id: ej.id,
      nombre: ej.nombre,
      bloque: ej.bloque,
      series: ej.series,
      reps: ej.reps,
      hecho: false,
    }));
}

// --- Utilidades de fecha y formato ---
function aISO(fecha) {
  const y = fecha.getFullYear();
  const m = String(fecha.getMonth() + 1).padStart(2, '0');
  const d = String(fecha.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function obtenerLunesInicial() {
  const hoy = new Date();
  const f = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  const dow = f.getDay();
  const diff = dow === 0 ? 1 : 1 - dow;
  f.setDate(f.getDate() + diff);
  return aISO(f);
}

function normalizarALunes(isoStr) {
  if (!isoStr) return obtenerLunesInicial();
  const [y, m, d] = isoStr.split('-').map(Number);
  const f = new Date(y, m - 1, d);
  const dow = f.getDay();
  const diff = dow === 0 ? -6 : 1 - dow;
  f.setDate(f.getDate() + diff);
  return aISO(f);
}

function etiquetaMD(dia, diaPartido) {
  if (!diaPartido) return '';
  const dist = (diaPartido - dia + 7) % 7;
  if (dist === 0) return 'MD';
  if (dist === 6) return 'MD+1';
  return `MD-${dist}`;
}

function escaparHTML(texto) {
  const div = document.createElement('div');
  div.textContent = texto ?? '';
  return div.innerHTML;
}

function formatearCarga(series, reps) {
  if (Number(series) === 1 && String(reps).includes('reps')) {
    return escaparHTML(reps);
  }
  return `${escaparHTML(series)}×${escaparHTML(reps)}`;
}

function setStatus(texto, tipo = '') {
  statusMsg.textContent = texto;
  statusMsg.className = `status ${tipo}`.trim();
}

// --- Renderizado ---
function renderizarEjerciciosAgrupados(diaSemana, ejercicios) {
  if (ejercicios.length === 0) {
    return '<div class="rest-note">No hay ejercicios en esta sesión. Pulsa "Editar" para añadir.</div>';
  }

  const grupos = [];
  for (const ej of ejercicios) {
    const clave = ej.bloque || 'otros';
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.bloque === clave) {
      ultimo.items.push(ej);
    } else {
      grupos.push({ bloque: clave, items: [ej] });
    }
  }

  let html = '<div class="exercise-groups">';
  for (const grupo of grupos) {
    const titulo = BLOQUES_LABEL[grupo.bloque] || grupo.bloque;
    const items = grupo.items
      .map((ej) => `
        <li class="ej-item${ej.hecho ? ' is-done' : ''}">
          <button
            type="button"
            class="ej-toggle"
            data-check-dia="${diaSemana}"
            data-check-ej="${ej.ejercicio_id}"
            aria-pressed="${ej.hecho}"
          >
            <span class="ej-left">
              <span class="ej-check${ej.hecho ? ' checked' : ''}">${ej.hecho ? '✓' : ''}</span>
              <span class="ej-name">${escaparHTML(ej.nombre)}</span>
            </span>
            <span class="ej-meta">${formatearCarga(ej.series, ej.reps)}</span>
          </button>
        </li>`)
      .join('');

    html += `
      <div class="exercise-group">
        <div class="ej-group-title">${escaparHTML(titulo)}</div>
        <ul class="exercises">${items}</ul>
      </div>`;
  }
  html += '</div>';
  return html;
}

function renderizarEditorSesion(diaSemana, borrador) {
  const idsPresentes = new Set(borrador.map((e) => Number(e.ejercicio_id)));
  const disponibles = EJERCICIOS_BASE.filter((e) => !idsPresentes.has(Number(e.id)));

  const listaHTML =
    borrador.length > 0
      ? `<ul class="edit-list">
          ${borrador
            .map((ej, idx) => {
              const bloqueTxt = BLOQUES_LABEL[ej.bloque] || ej.bloque || '';
              return `
                <li class="edit-item">
                  <div class="edit-info">
                    <span class="edit-bloque">${escaparHTML(bloqueTxt)}</span>
                    <span class="edit-name">${escaparHTML(ej.nombre)}</span>
                  </div>
                  <div class="edit-actions">
                    <button type="button" class="btn-icon" data-move-ej="${ej.ejercicio_id}" data-dia="${diaSemana}" data-dir="-1" title="Subir" ${idx === 0 ? 'disabled' : ''}>↑</button>
                    <button type="button" class="btn-icon" data-move-ej="${ej.ejercicio_id}" data-dia="${diaSemana}" data-dir="1" title="Bajar" ${idx === borrador.length - 1 ? 'disabled' : ''}>↓</button>
                    <button type="button" class="btn-icon danger" data-remove-ej="${ej.ejercicio_id}" data-dia="${diaSemana}" title="Quitar ejercicio">×</button>
                  </div>
                </li>`;
            })
            .join('')}
        </ul>`
      : '<p class="empty-sets">Sin ejercicios asignados a este día.</p>';

  let selectorHTML = '';
  if (disponibles.length > 0) {
    const porBloque = new Map();
    for (const ej of disponibles) {
      if (!porBloque.has(ej.bloque)) porBloque.set(ej.bloque, []);
      porBloque.get(ej.bloque).push(ej);
    }

    const optgroups = [...porBloque.entries()]
      .map(([bloque, lista]) => {
        const label = BLOQUES_LABEL[bloque] || bloque;
        const opts = lista
          .map(
            (ej) =>
              `<option value="${ej.id}">${escaparHTML(ej.nombre)} (${formatearCarga(ej.series, ej.reps)})</option>`
          )
          .join('');
        return `<optgroup label="${escaparHTML(label)}">${opts}</optgroup>`;
      })
      .join('');

    selectorHTML = `
      <form class="add-exercise-form" data-add-dia="${diaSemana}">
        <select name="ejercicio_id" required>
          <option value="">Seleccionar ejercicio para añadir...</option>
          ${optgroups}
        </select>
        <button type="submit" class="btn-add-set">+ Añadir</button>
      </form>`;
  } else {
    selectorHTML = '<p class="add-exercise-empty">Ya están todos tus ejercicios en esta sesión.</p>';
  }

  return `<div class="edit-panel">${listaHTML}${selectorHTML}</div>`;
}

function renderizarPlanning(data) {
  semanaActual = data;
  const diaPartido = data.semana.dia_partido ? Number(data.semana.dia_partido) : null;
  weekTitle.textContent = `Planning · semana del ${data.semana.fecha_lunes}`;

  const futbolPorDia = new Map();
  for (const ev of data.futbol) {
    if (!futbolPorDia.has(ev.dia_semana)) futbolPorDia.set(ev.dia_semana, []);
    futbolPorDia.get(ev.dia_semana).push(ev.tipo);
  }

  const pesasPorDia = new Map();
  for (const s of data.pesas) {
    pesasPorDia.set(s.dia_semana, s);
  }

  grid.innerHTML = '';

  for (let d = 1; d <= 7; d++) {
    const eventos = futbolPorDia.get(d) || [];
    const sesion = pesasPorDia.get(d);
    const esPartido = diaPartido !== null && d === diaPartido;
    const md = etiquetaMD(d, diaPartido);

    const card = document.createElement('article');
    card.className = `day-card${esPartido ? ' is-match' : ''}${sesion?.completada ? ' is-completed' : ''}`;

    const badgesHTML = [];
    if (eventos.includes('equipo')) badgesHTML.push('<span class="badge equipo">Equipo</span>');
    if (eventos.includes('portero')) badgesHTML.push('<span class="badge portero">Portero</span>');
    if (eventos.includes('partido')) badgesHTML.push('<span class="badge partido">Partido</span>');
    if (sesion) {
      const txt = ENFOQUES_LABEL[sesion.enfoque] || sesion.enfoque;
      badgesHTML.push(`<span class="badge pesas">${escaparHTML(txt)}</span>`);
    }

    let barraSesionHTML = '';
    let cuerpoHTML = '';
    let pieHTML = '';

    if (sesion) {
      const enEdicion = borradoresEdicion.has(d);
      const totalEj = sesion.ejercicios.length;
      const ejHechos = sesion.ejercicios.filter((ej) => ej.hecho).length;
      const todosCompletos = totalEj > 0 && ejHechos === totalEj;
      const puedeCompletar = sesion.completada || todosCompletos;

      if (enEdicion) {
        const borrador = borradoresEdicion.get(d);
        barraSesionHTML = `
          <div class="session-bar">
            <span class="session-progress">Editando (${borrador.length})</span>
            <div class="edit-header-actions">
              <button type="button" class="btn-cancel-edit" data-cancel-edit="${d}">Cancelar</button>
              <button type="button" class="btn-save-edit" data-save-edit="${d}">Guardar</button>
            </div>
          </div>`;
        cuerpoHTML = renderizarEditorSesion(d, borrador);
      } else {
        barraSesionHTML = `
          <div class="session-bar">
            <span class="session-progress">${ejHechos}/${totalEj} hechos</span>
            <button type="button" class="btn-edit-session" data-start-edit="${d}">Editar</button>
          </div>`;
        cuerpoHTML = renderizarEjerciciosAgrupados(d, sesion.ejercicios);
        pieHTML = `
          <div class="session-footer">
            <span class="session-progress">${todosCompletos ? 'Todo hecho' : `Faltan ${totalEj - ejHechos}`}</span>
            <button
              type="button"
              class="btn-complete${sesion.completada ? ' active' : ''}"
              data-toggle-sesion="${d}"
              ${puedeCompletar ? '' : 'disabled'}
              ${puedeCompletar ? '' : 'title="Marca todos los ejercicios antes de completar el día"'}
            >
              ${sesion.completada ? '✓ Completada' : 'Marcar completada'}
            </button>
          </div>`;
      }
    } else if (eventos.length === 0) {
      cuerpoHTML = '<div class="rest-note">Día libre</div>';
    }

    card.innerHTML = `
      <div class="day-top">
        <span class="day-name">${DIAS_NOMBRE[d]}</span>
        ${md ? `<span class="md-tag">${md}</span>` : ''}
      </div>
      <div class="badges">${badgesHTML.join('')}</div>
      ${barraSesionHTML}
      ${cuerpoHTML}
      ${pieHTML}
    `;

    grid.appendChild(card);
  }
}

function sincronizarFormulario(data) {
  partidoSelect.value = data.semana.dia_partido ? String(data.semana.dia_partido) : '';
  const diasEquipo = new Set(
    data.futbol.filter((e) => e.tipo === 'equipo').map((e) => String(e.dia_semana))
  );
  const porteroEv = data.futbol.find((e) => e.tipo === 'portero');
  porteroSelect.value = porteroEv ? String(porteroEv.dia_semana) : '';

  for (const cb of equipoChecks()) {
    cb.checked = diasEquipo.has(cb.value);
  }
}

function cargarSemana(fechaLunes) {
  borradoresEdicion.clear();
  const guardadas = leerSemanasGuardadas();
  const data = guardadas[fechaLunes];

  if (!data) {
    semanaActual = null;
    weekTitle.textContent = `Semana del ${fechaLunes}`;
    grid.innerHTML =
      '<div class="card rest-note">Todavía no hay planning para esta semana. Ajusta tus días y pulsa "Generar / recalcular semana".</div>';
    setStatus('');
    return;
  }

  sincronizarFormulario(data);
  renderizarPlanning(data);
  setStatus('Planning cargado (modo offline).', 'ok');
}

function persistirYRenderizar() {
  if (!semanaActual) return;
  guardarSemanaLocal(semanaActual.semana.fecha_lunes, semanaActual);
  renderizarPlanning(semanaActual);
}

// --- Eventos del formulario principal ---
fechaInput.addEventListener('change', () => {
  const lunes = normalizarALunes(fechaInput.value);
  fechaInput.value = lunes;
  cargarSemana(lunes);
});

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const fecha_lunes = normalizarALunes(fechaInput.value);
  fechaInput.value = fecha_lunes;

  const dia_partido = partidoSelect.value ? Number(partidoSelect.value) : null;
  const dias_futbol = equipoChecks()
    .filter((cb) => cb.checked)
    .map((cb) => ({ dia: Number(cb.value), tipo: 'equipo' }));

  if (porteroSelect.value) {
    dias_futbol.push({ dia: Number(porteroSelect.value), tipo: 'portero' });
  }

  const futbol = dias_futbol.map((ev) => ({ dia_semana: ev.dia, tipo: ev.tipo }));
  if (dia_partido !== null) {
    futbol.push({ dia_semana: dia_partido, tipo: 'partido' });
  }

  const pesas = calcularSesionesSemana(dia_partido, dias_futbol).map((s) => ({
    dia_semana: s.dia_semana,
    enfoque: s.enfoque,
    completada: false,
    ejercicios: seleccionarEjercicios(s.enfoque),
  }));

  borradoresEdicion.clear();
  semanaActual = {
    semana: { fecha_lunes, dia_partido },
    futbol,
    pesas,
  };

  persistirYRenderizar();
  setStatus('Semana generada y guardada en el dispositivo.', 'ok');
});

// --- Eventos dentro del grid ---
grid.addEventListener('click', (e) => {
  // 1. Tachar / destachar ejercicio
  const checkBtn = e.target.closest('[data-check-ej]');
  if (checkBtn && semanaActual) {
    const dia = Number(checkBtn.dataset.checkDia);
    const ejId = Number(checkBtn.dataset.checkEj);
    const sesion = semanaActual.pesas.find((s) => s.dia_semana === dia);
    const ej = sesion?.ejercicios.find((x) => x.ejercicio_id === ejId);
    if (!ej) return;

    ej.hecho = !ej.hecho;
    if (!ej.hecho) sesion.completada = false;
    persistirYRenderizar();
    return;
  }

  // 2. Completar / reabrir sesión
  const completeBtn = e.target.closest('[data-toggle-sesion]');
  if (completeBtn && !completeBtn.disabled && semanaActual) {
    const dia = Number(completeBtn.dataset.toggleSesion);
    const sesion = semanaActual.pesas.find((s) => s.dia_semana === dia);
    if (!sesion) return;

    sesion.completada = !sesion.completada;
    persistirYRenderizar();
    setStatus(sesion.completada ? 'Sesión completada.' : 'Sesión reabierta.', 'ok');
    return;
  }

  // 3. Entrar en edición (crea borrador)
  const startEditBtn = e.target.closest('[data-start-edit]');
  if (startEditBtn && semanaActual) {
    const dia = Number(startEditBtn.dataset.startEdit);
    const sesion = semanaActual.pesas.find((s) => s.dia_semana === dia);
    if (!sesion) return;

    borradoresEdicion.set(
      dia,
      sesion.ejercicios.map((ej) => ({ ...ej }))
    );
    renderizarPlanning(semanaActual);
    return;
  }

  // 4. Cancelar edición
  const cancelBtn = e.target.closest('[data-cancel-edit]');
  if (cancelBtn && semanaActual) {
    borradoresEdicion.delete(Number(cancelBtn.dataset.cancelEdit));
    renderizarPlanning(semanaActual);
    setStatus('Cambios descartados.');
    return;
  }

  // 5. Guardar edición
  const saveBtn = e.target.closest('[data-save-edit]');
  if (saveBtn && semanaActual) {
    const dia = Number(saveBtn.dataset.saveEdit);
    const borrador = borradoresEdicion.get(dia);
    const sesion = semanaActual.pesas.find((s) => s.dia_semana === dia);
    if (!borrador || !sesion) return;

    sesion.ejercicios = borrador;
    if (borrador.length === 0 || borrador.some((ej) => !ej.hecho)) {
      sesion.completada = false;
    }

    borradoresEdicion.delete(dia);
    persistirYRenderizar();
    setStatus('Ejercicios del día actualizados.', 'ok');
    return;
  }

  // 6. Mover ejercicio en el borrador
  const moveBtn = e.target.closest('[data-move-ej]');
  if (moveBtn && !moveBtn.disabled) {
    const dia = Number(moveBtn.dataset.dia);
    const ejId = Number(moveBtn.dataset.moveEj);
    const dir = Number(moveBtn.dataset.dir);
    const borrador = borradoresEdicion.get(dia);
    if (!borrador) return;

    const idx = borrador.findIndex((ej) => ej.ejercicio_id === ejId);
    const nuevoIdx = idx + dir;
    if (idx < 0 || nuevoIdx < 0 || nuevoIdx >= borrador.length) return;

    [borrador[idx], borrador[nuevoIdx]] = [borrador[nuevoIdx], borrador[idx]];
    renderizarPlanning(semanaActual);
    return;
  }

  // 7. Quitar ejercicio del borrador
  const removeBtn = e.target.closest('[data-remove-ej]');
  if (removeBtn) {
    const dia = Number(removeBtn.dataset.dia);
    const ejId = Number(removeBtn.dataset.removeEj);
    const borrador = borradoresEdicion.get(dia);
    if (!borrador) return;

    borradoresEdicion.set(
      dia,
      borrador.filter((ej) => ej.ejercicio_id !== ejId)
    );
    renderizarPlanning(semanaActual);
  }
});

grid.addEventListener('submit', (e) => {
  const addForm = e.target.closest('.add-exercise-form');
  if (!addForm) return;
  e.preventDefault();

  const dia = Number(addForm.dataset.addDia);
  const borrador = borradoresEdicion.get(dia);
  const select = addForm.querySelector('select[name="ejercicio_id"]');
  const ejId = Number(select.value);
  if (!borrador || !ejId) return;

  const base = EJERCICIOS_BASE.find((x) => x.id === ejId);
  if (!base || borrador.some((b) => b.ejercicio_id === ejId)) return;

  borrador.push({
    ejercicio_id: base.id,
    nombre: base.nombre,
    bloque: base.bloque,
    series: base.series,
    reps: base.reps,
    hecho: false,
  });

  renderizarPlanning(semanaActual);
});

// Arranque inicial
const lunesInicial = obtenerLunesInicial();
fechaInput.value = lunesInicial;
cargarSemana(lunesInicial);