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
  fuerza_inferior: 'Pesas · Fuerza inferior',
  fuerza_superior: 'Pesas · Fuerza superior',
  potencia_bajo_vol: 'Pesas · Potencia bajo vol.',
  movilidad_activacion: 'Movilidad / Activación',
};

const BLOQUES_LABEL = {
  empuje: 'Empuje',
  tiron: 'Tirón',
  piernas: 'Piernas',
  core: 'Core',
};

const fechaInput = document.getElementById('fecha-lunes');
const partidoSelect = document.getElementById('dia-partido');
const porteroSelect = document.getElementById('dia-portero');
const equipoChecks = () => [...document.querySelectorAll('#dias-equipo input[type="checkbox"]')];
const form = document.getElementById('plan-form');
const btnGenerar = document.getElementById('btn-generar');
const statusMsg = document.getElementById('status-msg');
const weekTitle = document.getElementById('week-title');
const grid = document.getElementById('planning-grid');

let semanaActual = null;
let catalogoEjercicios = [];
let ejercicioAbiertoId = null;
const borradoresEdicion = new Map(); // sesionId -> array temporal de ejercicios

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

function formatearPeso(peso) {
  return String(Number(peso));
}

function sugerirValoresSerie(ej) {
  const registradas = ej.registradas || [];
  if (registradas.length > 0) {
    const ultima = registradas[registradas.length - 1];
    return {
      peso: formatearPeso(ultima.peso_kg),
      reps: String(ultima.repeticiones),
      rir: ultima.rir === null || ultima.rir === undefined ? '' : String(ultima.rir),
    };
  }

  const pesoDefault =
    ej.peso_default !== null && ej.peso_default !== undefined
      ? formatearPeso(ej.peso_default)
      : '0';
  const matchReps = String(ej.reps).match(/\d+/);
  const repsDefault = matchReps ? matchReps[0] : '10';
  return { peso: pesoDefault, reps: repsDefault, rir: '' };
}

function ejercicioCompleto(ej) {
  return (ej.registradas || []).length >= Number(ej.series);
}

function tieneSeriesRegistradas(data) {
  if (!data || !Array.isArray(data.pesas)) return false;
  return data.pesas.some((s) =>
    (s.ejercicios || []).some((ej) => (ej.registradas || []).length > 0)
  );
}

function setStatus(texto, tipo = '') {
  statusMsg.textContent = texto;
  statusMsg.className = `status ${tipo}`.trim();
}

async function cargarCatalogoEjercicios() {
  try {
    const res = await fetch('/api/ejercicios');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    catalogoEjercicios = await res.json();
  } catch (err) {
    console.error('No se pudo cargar el catálogo de ejercicios:', err);
  }
}

function renderizarCajonEjercicio(ej) {
  const registradas = ej.registradas || [];
  const objetivo = Number(ej.series);
  const completo = registradas.length >= objetivo;
  const sugerido = sugerirValoresSerie(ej);

  const listaSeries =
    registradas.length > 0
      ? `<ul class="logged-sets">
          ${registradas
            .map((s) => {
              const rirTxt =
                s.rir !== null && s.rir !== undefined ? ` · RIR ${escaparHTML(s.rir)}` : '';
              return `
                <li>
                  <span class="set-summary">
                    <strong>S${escaparHTML(s.num_serie)}</strong>
                    ${escaparHTML(formatearPeso(s.peso_kg))} kg × ${escaparHTML(s.repeticiones)}${rirTxt}
                  </span>
                  <button
                    type="button"
                    class="btn-del-set"
                    data-delete-serie="${s.id}"
                    title="Eliminar serie"
                    aria-label="Eliminar serie ${s.num_serie}"
                  >×</button>
                </li>`;
            })
            .join('')}
         </ul>`
      : '<p class="empty-sets">Sin series registradas todavía.</p>';

  const bloqueAlta = completo
    ? `<p class="sets-complete-note">Series objetivo completadas (${registradas.length}/${objetivo}). Borra una si necesitas editarla.</p>`
    : `<form class="set-form" data-sesion-ejercicio-id="${ej.sesion_ejercicio_id}">
        <label class="mini-field">
          <span>Kg</span>
          <input type="number" name="peso_kg" step="0.5" min="0" value="${escaparHTML(sugerido.peso)}" required />
        </label>
        <label class="mini-field">
          <span>Reps</span>
          <input type="number" name="repeticiones" step="1" min="1" value="${escaparHTML(sugerido.reps)}" required />
        </label>
        <label class="mini-field">
          <span>RIR</span>
          <input type="number" name="rir" step="1" min="0" max="5" placeholder="—" value="${escaparHTML(sugerido.rir)}" />
        </label>
        <button type="submit" class="btn-add-set">+ Serie</button>
      </form>`;

  return `
    <div class="set-drawer">
      ${listaSeries}
      ${bloqueAlta}
    </div>`;
}

function renderizarEjerciciosAgrupados(ejercicios) {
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
      .map((ej) => {
        const id = Number(ej.sesion_ejercicio_id);
        const abierto = ejercicioAbiertoId === id;
        const hechas = (ej.registradas || []).length;
        const objetivo = Number(ej.series);
        const completo = hechas >= objetivo;

        return `
          <li class="ej-item${abierto ? ' is-open' : ''}${completo ? ' is-done' : ''}">
            <button
              type="button"
              class="ej-toggle"
              data-toggle-ej="${id}"
              aria-expanded="${abierto}"
            >
              <span class="ej-name">${escaparHTML(ej.nombre)}</span>
              <span class="ej-right">
                <span class="ej-meta">${formatearCarga(ej.series, ej.reps)}</span>
                <span class="ej-count${completo ? ' done' : ''}">${hechas}/${objetivo}</span>
              </span>
            </button>
            ${abierto ? renderizarCajonEjercicio(ej) : ''}
          </li>`;
      })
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

function renderizarEditorSesion(sesionId, borrador) {
  const idsPresentes = new Set(borrador.map((e) => Number(e.ejercicio_id)));
  const disponibles = catalogoEjercicios.filter((e) => !idsPresentes.has(Number(e.id)));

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
                    <button
                      type="button"
                      class="btn-icon"
                      data-move-ej="${ej.ejercicio_id}"
                      data-sesion-id="${sesionId}"
                      data-dir="-1"
                      title="Subir"
                      ${idx === 0 ? 'disabled' : ''}
                    >↑</button>
                    <button
                      type="button"
                      class="btn-icon"
                      data-move-ej="${ej.ejercicio_id}"
                      data-sesion-id="${sesionId}"
                      data-dir="1"
                      title="Bajar"
                      ${idx === borrador.length - 1 ? 'disabled' : ''}
                    >↓</button>
                    <button
                      type="button"
                      class="btn-icon danger"
                      data-remove-ej="${ej.ejercicio_id}"
                      data-sesion-id="${sesionId}"
                      title="Quitar ejercicio del día"
                    >×</button>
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
      const clave = ej.bloque || 'otros';
      if (!porBloque.has(clave)) porBloque.set(clave, []);
      porBloque.get(clave).push(ej);
    }

    const optgroups = [...porBloque.entries()]
      .map(([bloque, lista]) => {
        const label = BLOQUES_LABEL[bloque] || bloque;
        const opts = lista
          .map(
            (ej) =>
              `<option value="${ej.id}">${escaparHTML(ej.nombre)} (${formatearCarga(ej.series_default, ej.reps_default)})</option>`
          )
          .join('');
        return `<optgroup label="${escaparHTML(label)}">${opts}</optgroup>`;
      })
      .join('');

    selectorHTML = `
      <form class="add-exercise-form" data-add-ej-sesion="${sesionId}">
        <select name="ejercicio_id" required>
          <option value="">Seleccionar ejercicio para añadir...</option>
          ${optgroups}
        </select>
        <button type="submit" class="btn-add-set">+ Añadir</button>
      </form>`;
  } else {
    selectorHTML =
      '<p class="add-exercise-empty">Ya están todos los ejercicios de tu base de datos en esta sesión.</p>';
  }

  return `
    <div class="edit-panel">
      ${listaHTML}
      ${selectorHTML}
    </div>`;
}

function renderizarPlanning(data) {
  semanaActual = data;
  const diaPartido = data.semana.dia_partido ? Number(data.semana.dia_partido) : null;
  const lunes = fechaInput.value;
  weekTitle.textContent = `Planning · semana del ${lunes}`;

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
      const sesionId = Number(sesion.sesion_id);
      const enEdicion = borradoresEdicion.has(sesionId);
      const totalEj = sesion.ejercicios.length;
      const ejCompletos = sesion.ejercicios.filter(ejercicioCompleto).length;
      const todosCompletos = totalEj > 0 && ejCompletos === totalEj;
      const puedePulsarCompletar = sesion.completada || todosCompletos;

      if (enEdicion) {
        const borrador = borradoresEdicion.get(sesionId);
        barraSesionHTML = `
          <div class="session-bar">
            <span class="session-progress">Editando (${borrador.length})</span>
            <div class="edit-header-actions">
              <button
                type="button"
                class="btn-cancel-edit"
                data-cancel-edit="${sesionId}"
              >Cancelar</button>
              <button
                type="button"
                class="btn-save-edit"
                data-save-edit="${sesionId}"
              >Guardar</button>
            </div>
          </div>`;

        cuerpoHTML = renderizarEditorSesion(sesionId, borrador);
      } else {
        barraSesionHTML = `
          <div class="session-bar">
            <span class="session-progress">${ejCompletos}/${totalEj} completos</span>
            <button
              type="button"
              class="btn-edit-session"
              data-start-edit="${sesionId}"
            >Editar</button>
          </div>`;

        cuerpoHTML = renderizarEjerciciosAgrupados(sesion.ejercicios);

        const tituloBoton = puedePulsarCompletar
          ? ''
          : 'Completa todas las series de todos los ejercicios primero';

        pieHTML = `
          <div class="session-footer">
            <span class="session-progress">${todosCompletos ? 'Todo hecho' : `Faltan ${totalEj - ejCompletos}`}</span>
            <button
              type="button"
              class="btn-complete${sesion.completada ? ' active' : ''}"
              data-toggle-sesion="${sesionId}"
              data-completada="${sesion.completada}"
              ${puedePulsarCompletar ? '' : 'disabled'}
              ${tituloBoton ? `title="${tituloBoton}"` : ''}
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

async function cargarSemana(fechaLunes, { limpiarEstado = false, silencioso = false } = {}) {
  if (limpiarEstado) {
    ejercicioAbiertoId = null;
    borradoresEdicion.clear();
  }

  try {
    const res = await fetch(`/api/semanas/${encodeURIComponent(fechaLunes)}`);
    if (res.status === 404) {
      semanaActual = null;
      weekTitle.textContent = `Semana del ${fechaLunes}`;
      grid.innerHTML =
        '<div class="card rest-note">Todavía no hay planning guardado para esta semana. Ajusta tus días y pulsa "Generar / recalcular semana".</div>';
      if (!silencioso) setStatus('');
      return;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const data = await res.json();
    sincronizarFormulario(data);
    renderizarPlanning(data);
    if (!silencioso) setStatus('Planning cargado desde PostgreSQL.', 'ok');
  } catch (err) {
    console.error(err);
    setStatus('Error al cargar la semana.', 'error');
  }
}

fechaInput.addEventListener('change', () => {
  const lunes = normalizarALunes(fechaInput.value);
  fechaInput.value = lunes;
  cargarSemana(lunes, { limpiarEstado: true });
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const fecha_lunes = normalizarALunes(fechaInput.value);
  fechaInput.value = fecha_lunes;

  if (
    semanaActual &&
    semanaActual.semana.fecha_lunes.startsWith(fecha_lunes) &&
    tieneSeriesRegistradas(semanaActual)
  ) {
    const confirmar = window.confirm(
      'Esta semana ya tiene series registradas. Si la recalculas se borrarán esos registros. ¿Continuar?'
    );
    if (!confirmar) return;
  }

  const dia_partido = partidoSelect.value ? Number(partidoSelect.value) : null;
  const dias_futbol = equipoChecks()
    .filter((cb) => cb.checked)
    .map((cb) => ({ dia: Number(cb.value), tipo: 'equipo' }));

  if (porteroSelect.value) {
    dias_futbol.push({ dia: Number(porteroSelect.value), tipo: 'portero' });
  }

  btnGenerar.disabled = true;
  setStatus('Generando planning...');

  try {
    const res = await fetch('/api/semanas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fecha_lunes, dia_partido, dias_futbol }),
    });

    const payload = await res.json();
    if (!res.ok) throw new Error(payload.error || 'Error al guardar');

    await cargarSemana(fecha_lunes, { limpiarEstado: true, silencioso: true });
    setStatus('Semana guardada y actualizada.', 'ok');
  } catch (err) {
    console.error(err);
    setStatus(`No se pudo generar: ${err.message}`, 'error');
  } finally {
    btnGenerar.disabled = false;
  }
});

// Delegación de clics dentro del grid
grid.addEventListener('click', async (e) => {
  // 1. Abrir/cerrar ejercicio (solo uno a la vez)
  const toggleEjBtn = e.target.closest('[data-toggle-ej]');
  if (toggleEjBtn) {
    const id = Number(toggleEjBtn.dataset.toggleEj);
    ejercicioAbiertoId = ejercicioAbiertoId === id ? null : id;
    if (semanaActual) renderizarPlanning(semanaActual);
    return;
  }

  // 2. Entrar en modo edición creando borrador local
  const startEditBtn = e.target.closest('[data-start-edit]');
  if (startEditBtn) {
    const sesionId = Number(startEditBtn.dataset.startEdit);
    const sesion = semanaActual?.pesas.find((s) => Number(s.sesion_id) === sesionId);
    if (!sesion) return;

    if (catalogoEjercicios.length === 0) {
      await cargarCatalogoEjercicios();
    }

    const borrador = sesion.ejercicios.map((ej) => ({
      ejercicio_id: Number(ej.ejercicio_id),
      nombre: ej.nombre,
      bloque: ej.bloque,
      series: ej.series,
      reps: ej.reps,
      registradas: ej.registradas || [],
    }));

    borradoresEdicion.set(sesionId, borrador);
    ejercicioAbiertoId = null;
    renderizarPlanning(semanaActual);
    return;
  }

  // 3. Cancelar edición descartando el borrador
  const cancelEditBtn = e.target.closest('[data-cancel-edit]');
  if (cancelEditBtn) {
    const sesionId = Number(cancelEditBtn.dataset.cancelEdit);
    borradoresEdicion.delete(sesionId);
    if (semanaActual) renderizarPlanning(semanaActual);
    setStatus('Cambios descartados.');
    return;
  }

  // 4. Guardar cambios del borrador en PostgreSQL
  const saveEditBtn = e.target.closest('[data-save-edit]');
  if (saveEditBtn) {
    const sesionId = Number(saveEditBtn.dataset.saveEdit);
    const borrador = borradoresEdicion.get(sesionId);
    const sesion = semanaActual?.pesas.find((s) => Number(s.sesion_id) === sesionId);
    if (!borrador || !sesion) return;

    const idsFinales = new Set(borrador.map((ej) => Number(ej.ejercicio_id)));
    const eliminadosConSeries = sesion.ejercicios.filter(
      (ej) => !idsFinales.has(Number(ej.ejercicio_id)) && (ej.registradas || []).length > 0
    );

    if (eliminadosConSeries.length > 0) {
      const ok = window.confirm(
        `Vas a quitar ${eliminadosConSeries.length} ejercicio(s) que ya tienen series registradas. Esas series se borrarán al guardar. ¿Continuar?`
      );
      if (!ok) return;
    }

    saveEditBtn.disabled = true;
    try {
      const res = await fetch(`/api/sesiones/${sesionId}/ejercicios`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ejercicio_ids: borrador.map((ej) => Number(ej.ejercicio_id)),
        }),
      });

      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || 'No se pudieron guardar los cambios');

      borradoresEdicion.delete(sesionId);
      await cargarSemana(fechaInput.value, { silencioso: true });
      setStatus('Cambios guardados en la sesión.', 'ok');
    } catch (err) {
      console.error(err);
      setStatus(`Error: ${err.message}`, 'error');
      saveEditBtn.disabled = false;
    }
    return;
  }

  // 5. Reordenar ejercicio dentro del borrador (sin tocar BBDD aún)
  const moveBtn = e.target.closest('[data-move-ej]');
  if (moveBtn && !moveBtn.disabled) {
    const ejercicioId = Number(moveBtn.dataset.moveEj);
    const sesionId = Number(moveBtn.dataset.sesionId);
    const dir = Number(moveBtn.dataset.dir);
    const borrador = borradoresEdicion.get(sesionId);
    if (!borrador) return;

    const idx = borrador.findIndex((ej) => Number(ej.ejercicio_id) === ejercicioId);
    const nuevoIdx = idx + dir;
    if (idx < 0 || nuevoIdx < 0 || nuevoIdx >= borrador.length) return;

    [borrador[idx], borrador[nuevoIdx]] = [borrador[nuevoIdx], borrador[idx]];
    renderizarPlanning(semanaActual);
    return;
  }

  // 6. Quitar ejercicio del borrador (sin tocar BBDD aún)
  const removeEjBtn = e.target.closest('[data-remove-ej]');
  if (removeEjBtn) {
    const ejercicioId = Number(removeEjBtn.dataset.removeEj);
    const sesionId = Number(removeEjBtn.dataset.sesionId);
    const borrador = borradoresEdicion.get(sesionId);
    if (!borrador) return;

    borradoresEdicion.set(
      sesionId,
      borrador.filter((ej) => Number(ej.ejercicio_id) !== ejercicioId)
    );
    renderizarPlanning(semanaActual);
    return;
  }

  // 7. Eliminar serie registrada
  const delBtn = e.target.closest('[data-delete-serie]');
  if (delBtn) {
    const serieId = Number(delBtn.dataset.deleteSerie);
    delBtn.disabled = true;
    try {
      const res = await fetch(`/api/series/${serieId}`, { method: 'DELETE' });
      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || 'No se pudo eliminar');
      }
      await cargarSemana(fechaInput.value, { silencioso: true });
      setStatus('Serie eliminada.', 'ok');
    } catch (err) {
      console.error(err);
      setStatus(`Error: ${err.message}`, 'error');
      delBtn.disabled = false;
    }
    return;
  }

  // 8. Marcar / desmarcar sesión completada
  const completeBtn = e.target.closest('[data-toggle-sesion]');
  if (completeBtn && !completeBtn.disabled) {
    const sesionId = Number(completeBtn.dataset.toggleSesion);
    const nuevoEstado = completeBtn.dataset.completada !== 'true';
    completeBtn.disabled = true;
    try {
      const res = await fetch(`/api/sesiones/${sesionId}/completada`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ completada: nuevoEstado }),
      });
      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || 'No se pudo actualizar');
      }
      await cargarSemana(fechaInput.value, { silencioso: true });
      setStatus(nuevoEstado ? 'Sesión marcada como completada.' : 'Sesión reabierta.', 'ok');
    } catch (err) {
      console.error(err);
      setStatus(`Error: ${err.message}`, 'error');
      completeBtn.disabled = false;
    }
  }
});

// Delegación de envíos (nueva serie + añadir ejercicio al borrador)
grid.addEventListener('submit', async (e) => {
  const setForm = e.target.closest('.set-form');
  if (setForm) {
    e.preventDefault();

    const sesionEjercicioId = Number(setForm.dataset.sesionEjercicioId);
    const submitBtn = setForm.querySelector('button[type="submit"]');
    const formData = new FormData(setForm);

    const payload = {
      peso_kg: Number(formData.get('peso_kg')),
      repeticiones: Number(formData.get('repeticiones')),
      rir: formData.get('rir') === '' ? null : Number(formData.get('rir')),
    };

    submitBtn.disabled = true;
    try {
      const res = await fetch(`/api/sesion-ejercicios/${sesionEjercicioId}/series`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al registrar serie');

      ejercicioAbiertoId = sesionEjercicioId;
      await cargarSemana(fechaInput.value, { silencioso: true });
      setStatus('Serie guardada.', 'ok');
    } catch (err) {
      console.error(err);
      setStatus(`No se pudo guardar la serie: ${err.message}`, 'error');
      submitBtn.disabled = false;
    }
    return;
  }

  const addEjForm = e.target.closest('.add-exercise-form');
  if (addEjForm) {
    e.preventDefault();

    const sesionId = Number(addEjForm.dataset.addEjSesion);
    const borrador = borradoresEdicion.get(sesionId);
    const select = addEjForm.querySelector('select[name="ejercicio_id"]');
    const ejercicioId = Number(select.value);
    if (!borrador || !ejercicioId) return;

    const ejCatalogo = catalogoEjercicios.find((c) => Number(c.id) === ejercicioId);
    if (!ejCatalogo) return;

    if (!borrador.some((b) => Number(b.ejercicio_id) === ejercicioId)) {
      borrador.push({
        ejercicio_id: Number(ejCatalogo.id),
        nombre: ejCatalogo.nombre,
        bloque: ejCatalogo.bloque,
        series: ejCatalogo.series_default,
        reps: ejCatalogo.reps_default,
        registradas: [],
      });
    }

    renderizarPlanning(semanaActual);
  }
});

// Arranque inicial
const lunesInicial = obtenerLunesInicial();
fechaInput.value = lunesInicial;
cargarCatalogoEjercicios();
cargarSemana(lunesInicial);