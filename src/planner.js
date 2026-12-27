/**
 * Reparte las sesiones de pesas de la semana (1=lun ... 7=dom) siguiendo tus 5 reglas:
 * 1. Nunca pesas el mismo día que entrenamiento de fútbol (equipo, portero o partido).
 * 2. Nunca dos días seguidos de pesas del mismo tipo.
 * 3. Sesión base de cuerpo completo ('full_body'); en MD-1 quita piernas ('tren_superior').
 * 4. Si hay partido sábado (6) o domingo (7), el otro día del finde queda libre.
 * 5. Si no hay partido en el finde, mete pesas uno de los dos días (respetando la regla 2).
 */
export function calcularSesionesSemana(diaPartido, eventosFutbol) {
  const diasConFutbol = new Set(eventosFutbol.map((e) => e.dia));
  if (diaPartido !== null) {
    diasConFutbol.add(diaPartido);
  }

  // Regla 4: el día del finde sin partido es descanso obligatorio
  const diasLibresObligatorios = new Set();
  if (diaPartido === 6) diasLibresObligatorios.add(7);
  if (diaPartido === 7) diasLibresObligatorios.add(6);

  const esDiaDisponible = (d) => !diasConFutbol.has(d) && !diasLibresObligatorios.has(d);
  const esVisperaPartido = (d) => diaPartido !== null && (diaPartido - d + 7) % 7 === 1;

  const sesiones = new Map(); // dia_semana -> enfoque

  // 1. Reparto entre semana (lunes=1 a viernes=5)
  for (let d = 1; d <= 5; d++) {
    if (!esDiaDisponible(d)) continue;

    const enfoque = esVisperaPartido(d) ? 'tren_superior' : 'full_body';
    const enfoqueAnterior = sesiones.get(d - 1);

    // Regla 2: nunca dos días seguidos del mismo tipo
    if (enfoqueAnterior === enfoque) continue;

    sesiones.set(d, enfoque);
  }

  // 2. Regla 5: sin partido en el finde, asignar pesas a uno de los dos días (6 o 7)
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

/**
 * Devuelve tu rutina activa ordenada por bloques (Empuje -> Tirón -> Piernas -> Core).
 */
export async function seleccionarEjercicios(client, enfoque) {
  const bloques =
    enfoque === 'tren_superior'
      ? ['empuje', 'tiron', 'core']
      : ['empuje', 'tiron', 'piernas', 'core'];

  const { rows } = await client.query(
    `SELECT e.id, e.series_default, e.reps_default
     FROM ejercicios e
     JOIN equipamiento_usuario eq ON eq.material = e.material_requerido
     WHERE e.activo = TRUE
       AND eq.disponible = TRUE
       AND e.bloque = ANY($1::text[])
     ORDER BY e.orden_default ASC, e.id ASC`,
    [bloques]
  );

  return rows.map((r) => ({
    ejercicio_id: r.id,
    series_obj: r.series_default,
    reps_obj: r.reps_default,
  }));
}