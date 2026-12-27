import express from 'express';
import { pool } from './db.js';
import { calcularSesionesSemana, seleccionarEjercicios } from './planner.js';

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static('public'));

app.get('/api/health', async (req, res) => {
  const { rows } = await pool.query('SELECT NOW() AS hora_servidor');
  res.json({ ok: true, db_time: rows[0].hora_servidor });
});

// Catálogo de ejercicios activos en la BBDD (incluye peso_default)
app.get('/api/ejercicios', async (req, res) => {
  const { rows } = await pool.query(
    `SELECT id, nombre, bloque, grupo_muscular, material_requerido,
            peso_default, series_default, reps_default, orden_default
     FROM ejercicios
     WHERE activo = TRUE
     ORDER BY orden_default ASC, id ASC`
  );
  res.json(rows);
});

app.post('/api/semanas', async (req, res) => {
  const { fecha_lunes, dia_partido = null, dias_futbol = [] } = req.body;

  if (!fecha_lunes) {
    return res.status(400).json({ error: 'Falta fecha_lunes' });
  }

  const diaPartidoNorm =
    dia_partido === null || dia_partido === '' ? null : Number(dia_partido);

  if (
    diaPartidoNorm !== null &&
    (!Number.isInteger(diaPartidoNorm) || diaPartidoNorm < 1 || diaPartidoNorm > 7)
  ) {
    return res.status(400).json({ error: 'dia_partido debe estar entre 1 y 7 o ser null' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows: [semana] } = await client.query(
      `INSERT INTO semanas (fecha_lunes, dia_partido)
       VALUES ($1, $2)
       ON CONFLICT (fecha_lunes)
       DO UPDATE SET dia_partido = EXCLUDED.dia_partido
       RETURNING id, fecha_lunes, dia_partido`,
      [fecha_lunes, diaPartidoNorm]
    );

    await client.query('DELETE FROM eventos_futbol WHERE semana_id = $1', [semana.id]);
    await client.query('DELETE FROM sesiones_pesas WHERE semana_id = $1', [semana.id]);

    const eventos = [...dias_futbol];
    if (diaPartidoNorm !== null) {
      eventos.push({ dia: diaPartidoNorm, tipo: 'partido' });
    }

    for (const ev of eventos) {
      await client.query(
        `INSERT INTO eventos_futbol (semana_id, dia_semana, tipo)
         VALUES ($1, $2, $3)
         ON CONFLICT DO NOTHING`,
        [semana.id, ev.dia, ev.tipo]
      );
    }

    const sesionesPlan = calcularSesionesSemana(diaPartidoNorm, dias_futbol);

    for (const s of sesionesPlan) {
      const { rows: [sesion] } = await client.query(
        `INSERT INTO sesiones_pesas (semana_id, dia_semana, enfoque)
         VALUES ($1, $2, $3)
         RETURNING id`,
        [semana.id, s.dia_semana, s.enfoque]
      );

      const ejercicios = await seleccionarEjercicios(client, s.enfoque);
      for (let i = 0; i < ejercicios.length; i++) {
        const ej = ejercicios[i];
        await client.query(
          `INSERT INTO sesion_ejercicios (sesion_id, ejercicio_id, orden, series_obj, reps_obj)
           VALUES ($1, $2, $3, $4, $5)`,
          [sesion.id, ej.ejercicio_id, i + 1, ej.series_obj, ej.reps_obj]
        );
      }
    }

    await client.query('COMMIT');
    res.status(201).json({ ok: true, semana_id: semana.id, fecha_lunes });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
});

app.get('/api/semanas/:fechaLunes', async (req, res) => {
  const { fechaLunes } = req.params;

  const { rows: [semana] } = await pool.query(
    'SELECT id, fecha_lunes, dia_partido FROM semanas WHERE fecha_lunes = $1',
    [fechaLunes]
  );

  if (!semana) {
    return res.status(404).json({ error: 'Semana no encontrada' });
  }

  const { rows: futbol } = await pool.query(
    'SELECT dia_semana, tipo FROM eventos_futbol WHERE semana_id = $1 ORDER BY dia_semana',
    [semana.id]
  );

  const { rows: pesas } = await pool.query(
    `SELECT
       sp.id AS sesion_id,
       sp.dia_semana,
       sp.enfoque,
       sp.completada,
       COALESCE(
         json_agg(
           json_build_object(
             'sesion_ejercicio_id', se.id,
             'ejercicio_id', e.id,
             'orden', se.orden,
             'nombre', e.nombre,
             'bloque', e.bloque,
             'material', e.material_requerido,
             'peso_default', e.peso_default,
             'series', se.series_obj,
             'reps', se.reps_obj,
             'registradas', COALESCE(sr_agg.series, '[]'::json)
           ) ORDER BY se.orden
         ) FILTER (WHERE se.id IS NOT NULL),
         '[]'
       ) AS ejercicios
     FROM sesiones_pesas sp
     LEFT JOIN sesion_ejercicios se ON se.sesion_id = sp.id
     LEFT JOIN ejercicios e ON e.id = se.ejercicio_id
     LEFT JOIN LATERAL (
       SELECT json_agg(
         json_build_object(
           'id', sr.id,
           'num_serie', sr.num_serie,
           'peso_kg', sr.peso_kg,
           'repeticiones', sr.repeticiones,
           'rir', sr.rir
         ) ORDER BY sr.num_serie ASC, sr.id ASC
       ) AS series
       FROM series_registradas sr
       WHERE sr.sesion_ejercicio_id = se.id
     ) sr_agg ON TRUE
     WHERE sp.semana_id = $1
     GROUP BY sp.id
     ORDER BY sp.dia_semana`,
    [semana.id]
  );

  res.json({ semana, futbol, pesas });
});

// Registrar una nueva serie (bloquea si ya alcanzó las series_obj del ejercicio)
app.post('/api/sesion-ejercicios/:id/series', async (req, res) => {
  const sesionEjercicioId = Number(req.params.id);
  const pesoKg = Number(req.body.peso_kg);
  const repeticiones = Number(req.body.repeticiones);
  const rirRaw = req.body.rir;
  const rir = rirRaw === '' || rirRaw === null || rirRaw === undefined ? null : Number(rirRaw);

  if (!Number.isInteger(sesionEjercicioId) || sesionEjercicioId <= 0) {
    return res.status(400).json({ error: 'sesion_ejercicio_id no válido' });
  }
  if (Number.isNaN(pesoKg) || pesoKg < 0) {
    return res.status(400).json({ error: 'peso_kg debe ser mayor o igual que 0' });
  }
  if (!Number.isInteger(repeticiones) || repeticiones <= 0) {
    return res.status(400).json({ error: 'repeticiones debe ser un entero positivo' });
  }
  if (rir !== null && (!Number.isInteger(rir) || rir < 0 || rir > 5)) {
    return res.status(400).json({ error: 'rir debe estar entre 0 y 5' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows: [se] } = await client.query(
      'SELECT id, series_obj FROM sesion_ejercicios WHERE id = $1 FOR UPDATE',
      [sesionEjercicioId]
    );

    if (!se) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Ejercicio de sesión no encontrado' });
    }

    const { rows: [conteo] } = await client.query(
      'SELECT COUNT(*)::int AS hechas FROM series_registradas WHERE sesion_ejercicio_id = $1',
      [sesionEjercicioId]
    );

    if (conteo.hechas >= se.series_obj) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        error: `Ya has completado el máximo de series marcadas (${se.series_obj}) para este ejercicio`,
      });
    }

    const { rows: [serie] } = await client.query(
      `INSERT INTO series_registradas (sesion_ejercicio_id, num_serie, peso_kg, repeticiones, rir)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, sesion_ejercicio_id, num_serie, peso_kg, repeticiones, rir, registrado_en`,
      [sesionEjercicioId, conteo.hechas + 1, pesoKg, repeticiones, rir]
    );

    await client.query('COMMIT');
    res.status(201).json(serie);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
});

// Eliminar una serie, renumerar las restantes y desmarcar la sesión si estaba completada
app.delete('/api/series/:id', async (req, res) => {
  const serieId = Number(req.params.id);
  if (!Number.isInteger(serieId) || serieId <= 0) {
    return res.status(400).json({ error: 'ID de serie no válido' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows: [borrada] } = await client.query(
      'DELETE FROM series_registradas WHERE id = $1 RETURNING id, sesion_ejercicio_id',
      [serieId]
    );

    if (!borrada) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Serie no encontrada' });
    }

    await client.query(
      `WITH ordenadas AS (
         SELECT id, ROW_NUMBER() OVER (ORDER BY num_serie ASC, id ASC) AS nuevo_num
         FROM series_registradas
         WHERE sesion_ejercicio_id = $1
       )
       UPDATE series_registradas sr
       SET num_serie = o.nuevo_num
       FROM ordenadas o
       WHERE sr.id = o.id`,
      [borrada.sesion_ejercicio_id]
    );

    await client.query(
      `UPDATE sesiones_pesas
       SET completada = FALSE
       WHERE id = (SELECT sesion_id FROM sesion_ejercicios WHERE id = $1)`,
      [borrada.sesion_ejercicio_id]
    );

    await client.query('COMMIT');
    res.json({ ok: true, id: borrada.id });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
});

// Guardar en una sola transacción la lista final y el orden de ejercicios de una sesión
app.put('/api/sesiones/:id/ejercicios', async (req, res) => {
  const sesionId = Number(req.params.id);
  const { ejercicio_ids } = req.body;

  if (!Number.isInteger(sesionId) || sesionId <= 0) {
    return res.status(400).json({ error: 'ID de sesión no válido' });
  }
  if (
    !Array.isArray(ejercicio_ids) ||
    !ejercicio_ids.every((id) => Number.isInteger(id) && id > 0)
  ) {
    return res.status(400).json({ error: 'ejercicio_ids debe ser un array de IDs enteros positivos' });
  }
  if (new Set(ejercicio_ids).size !== ejercicio_ids.length) {
    return res.status(400).json({ error: 'ejercicio_ids no puede contener duplicados' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows: [sesion] } = await client.query(
      'SELECT id FROM sesiones_pesas WHERE id = $1 FOR UPDATE',
      [sesionId]
    );
    if (!sesion) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Sesión no encontrada' });
    }

    const { rows: actuales } = await client.query(
      'SELECT id, ejercicio_id FROM sesion_ejercicios WHERE sesion_id = $1 FOR UPDATE',
      [sesionId]
    );
    const mapaActuales = new Map(actuales.map((r) => [r.ejercicio_id, r.id]));

    if (ejercicio_ids.length === 0) {
      await client.query('DELETE FROM sesion_ejercicios WHERE sesion_id = $1', [sesionId]);
      await client.query('UPDATE sesiones_pesas SET completada = FALSE WHERE id = $1', [sesionId]);
      await client.query('COMMIT');
      return res.json({ ok: true });
    }

    const nuevosIds = ejercicio_ids.filter((id) => !mapaActuales.has(id));
    const mapaNuevos = new Map();

    if (nuevosIds.length > 0) {
      const { rows: cat } = await client.query(
        'SELECT id, series_default, reps_default FROM ejercicios WHERE id = ANY($1::int[]) AND activo = TRUE',
        [nuevosIds]
      );
      for (const row of cat) mapaNuevos.set(row.id, row);

      if (mapaNuevos.size !== nuevosIds.length) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Algún ejercicio seleccionado no existe o está inactivo' });
      }
    }

    // 1. Eliminar solo los ejercicios quitados en el borrador
    await client.query(
      'DELETE FROM sesion_ejercicios WHERE sesion_id = $1 AND NOT (ejercicio_id = ANY($2::int[]))',
      [sesionId, ejercicio_ids]
    );

    // 2. Pasar a negativo el orden actual para evitar colisiones con UNIQUE (sesion_id, orden)
    await client.query('UPDATE sesion_ejercicios SET orden = -orden WHERE sesion_id = $1', [
      sesionId,
    ]);

    // 3. Reordenar los mantenidos e insertar los nuevos en su posición final
    for (let i = 0; i < ejercicio_ids.length; i++) {
      const ejId = ejercicio_ids[i];
      const orden = i + 1;

      if (mapaActuales.has(ejId)) {
        await client.query('UPDATE sesion_ejercicios SET orden = $1 WHERE id = $2', [
          orden,
          mapaActuales.get(ejId),
        ]);
      } else {
        const ej = mapaNuevos.get(ejId);
        await client.query(
          `INSERT INTO sesion_ejercicios (sesion_id, ejercicio_id, orden, series_obj, reps_obj)
           VALUES ($1, $2, $3, $4, $5)`,
          [sesionId, ej.id, orden, ej.series_default, ej.reps_default]
        );
      }
    }

    // Si se añadió algún ejercicio nuevo, la sesión deja de estar completada
    if (nuevosIds.length > 0) {
      await client.query('UPDATE sesiones_pesas SET completada = FALSE WHERE id = $1', [sesionId]);
    }

    await client.query('COMMIT');
    res.json({ ok: true });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
});

// Marcar o desmarcar sesión (solo permite completada = true si todos los ejercicios están terminados)
app.patch('/api/sesiones/:id/completada', async (req, res) => {
  const sesionId = Number(req.params.id);
  const { completada } = req.body;

  if (!Number.isInteger(sesionId) || sesionId <= 0) {
    return res.status(400).json({ error: 'ID de sesión no válido' });
  }
  if (typeof completada !== 'boolean') {
    return res.status(400).json({ error: 'completada debe ser booleano' });
  }

  if (completada) {
    const { rows: [estado] } = await pool.query(
      `SELECT
         COUNT(se.id)::int AS total_ejercicios,
         COUNT(se.id) FILTER (WHERE COALESCE(sr.hechas, 0) < se.series_obj)::int AS pendientes
       FROM sesiones_pesas sp
       LEFT JOIN sesion_ejercicios se ON se.sesion_id = sp.id
       LEFT JOIN (
         SELECT sesion_ejercicio_id, COUNT(*)::int AS hechas
         FROM series_registradas
         GROUP BY sesion_ejercicio_id
       ) sr ON sr.sesion_ejercicio_id = se.id
       WHERE sp.id = $1
       GROUP BY sp.id`,
      [sesionId]
    );

    if (!estado) {
      return res.status(404).json({ error: 'Sesión no encontrada' });
    }
    if (estado.total_ejercicios === 0 || estado.pendientes > 0) {
      return res.status(400).json({
        error: 'Completa todas las series de todos los ejercicios antes de cerrar el día',
      });
    }
  }

  const { rows: [sesion] } = await pool.query(
    `UPDATE sesiones_pesas
     SET completada = $1
     WHERE id = $2
     RETURNING id, completada`,
    [completada, sesionId]
  );

  if (!sesion) {
    return res.status(404).json({ error: 'Sesión no encontrada' });
  }

  res.json(sesion);
});

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: err.message });
});

app.listen(PORT, () => {
  console.log(`APD corriendo en http://localhost:${PORT}`);
});