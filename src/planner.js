// Plantillas de ejercicios según el enfoque asignado a cada sesión
const PLANTILLAS_ENFOQUE = {
  fuerza_inferior: [
    { patron: 'dominante_rodilla', series: 4, reps: '6-8',     maxFatiga: 3 },
    { patron: 'dominante_cadera',  series: 4, reps: '6-8',     maxFatiga: 3 },
    { patron: 'pliometria',        series: 3, reps: '5',       maxFatiga: 2 },
    { patron: 'core_antirrot',     series: 3, reps: '30s',     maxFatiga: 0 },
  ],
  potencia_bajo_vol: [
    { patron: 'pliometria',        series: 3, reps: '4-5',     maxFatiga: 2 },
    { patron: 'dominante_rodilla', series: 3, reps: '5',       maxFatiga: 2 },
    { patron: 'dominante_cadera',  series: 3, reps: '6',       maxFatiga: 2 },
    { patron: 'core_antirrot',     series: 3, reps: '30s',     maxFatiga: 0 },
  ],
  fuerza_superior: [
    { patron: 'empuje_horiz',      series: 4, reps: '8-10',    maxFatiga: 0 },
    { patron: 'traccion',          series: 4, reps: '8-10',    maxFatiga: 0 },
    { patron: 'empuje_vert',       series: 3, reps: '8-10',    maxFatiga: 0 },
    { patron: 'hombro_prehab',     series: 3, reps: '12-15',   maxFatiga: 0 },
    { patron: 'core_antirrot',     series: 3, reps: '10/lado', maxFatiga: 0 },
  ],
  movilidad_activacion: [
    { patron: 'movilidad',         series: 2, reps: '45s',     maxFatiga: 0 },
    { patron: 'hombro_prehab',     series: 2, reps: '12',      maxFatiga: 0 },
    { patron: 'core_antirrot',     series: 2, reps: '20s',     maxFatiga: 0 },
  ],
};

/**
 * Decide qué días meter pesas y con qué enfoque.
 * @param {number} diaPartido - 1 (lunes) a 7 (domingo)
 * @param {Array<{dia: number, tipo: string}>} eventosFutbol
 */
export function calcularSesionesSemana(diaPartido, eventosFutbol) {
  const diasConFutbol = new Set(eventosFutbol.map((e) => e.dia));
  diasConFutbol.add(diaPartido);

  const dias = [1, 2, 3, 4, 5, 6, 7].map((d) => ({
    dia: d,
    dist: (diaPartido - d + 7) % 7, // 0=MD, 1=MD-1, 2=MD-2 ... 6=MD+1
    libre: !diasConFutbol.has(d),
  }));

  const sesiones = [];
  const usados = new Set([diaPartido]);

  const buscarDia = (distanciasPrioridad, soloLibres) => {
    for (const targetDist of distanciasPrioridad) {
      const candidato = dias.find(
        (d) => d.dist === targetDist && !usados.has(d.dia) && (!soloLibres || d.libre)
      );
      if (candidato) return candidato;
    }
    return null;
  };

  // 1. Tren inferior: ideal en día libre a MD-4, MD-3 o MD-5.
  // Si todos esos días tienen fútbol, mete potencia de bajo volumen en doble sesión.
  const diaPiernaLibre = buscarDia([4, 3, 5], true);
  if (diaPiernaLibre) {
    sesiones.push({ dia_semana: diaPiernaLibre.dia, enfoque: 'fuerza_inferior' });
    usados.add(diaPiernaLibre.dia);
  } else {
    const diaPiernaDoble = buscarDia([4, 3, 5], false);
    if (diaPiernaDoble) {
      sesiones.push({ dia_semana: diaPiernaDoble.dia, enfoque: 'potencia_bajo_vol' });
      usados.add(diaPiernaDoble.dia);
    }
  }

  // 2. Tren superior: ideal en día libre a MD-2 (o cualquier hueco libre entre MD-5 y MD-3).
  // Como fatiga pierna = 0, si no hay libre puede ir en día de campo o MD+1.
  const diaSuperior =
    buscarDia([2, 5, 4, 3], true) ||
    buscarDia([2, 5, 4, 3], false) ||
    buscarDia([6], true);

  if (diaSuperior) {
    sesiones.push({ dia_semana: diaSuperior.dia, enfoque: 'fuerza_superior' });
    usados.add(diaSuperior.dia);
  }

  // 3. Activación ligera opcional en MD-1 si está libre
  const diaPrevio = buscarDia([1], true);
  if (diaPrevio) {
    sesiones.push({ dia_semana: diaPrevio.dia, enfoque: 'movilidad_activacion' });
    usados.add(diaPrevio.dia);
  }

  return sesiones.sort((a, b) => a.dia_semana - b.dia_semana);
}

/**
 * Elige ejercicios en PostgreSQL para una sesión según equipamiento disponible.
 */
export async function seleccionarEjercicios(client, enfoque) {
  const plantilla = PLANTILLAS_ENFOQUE[enfoque] || [];
  const seleccionados = [];

  for (const bloque of plantilla) {
    const { rows } = await client.query(
      `SELECT e.id, e.nombre
       FROM ejercicios e
       JOIN equipamiento_usuario eq ON eq.material = e.material_requerido
       WHERE eq.disponible = TRUE
         AND e.patron_movimiento = $1
         AND e.impacto_fatiga_pierna <= $2
       ORDER BY RANDOM()
       LIMIT 1`,
      [bloque.patron, bloque.maxFatiga]
    );

    if (rows.length > 0) {
      seleccionados.push({
        ejercicio_id: rows[0].id,
        series_obj: bloque.series,
        reps_obj: bloque.reps,
      });
    }
  }

  return seleccionados;
}