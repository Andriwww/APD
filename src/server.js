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
             'orden', se.orden,
             'nombre', e.nombre,
             'bloque', e.bloque,
             'material', e.material_requerido,
             'series', se.series_obj,
             'reps', se.reps_obj
           ) ORDER BY se.orden
         ) FILTER (WHERE se.id IS NOT NULL),
         '[]'
       ) AS ejercicios
     FROM sesiones_pesas sp
     LEFT JOIN sesion_ejercicios se ON se.sesion_id = sp.id
     LEFT JOIN ejercicios e ON e.id = se.ejercicio_id
     WHERE sp.semana_id = $1
     GROUP BY sp.id
     ORDER BY sp.dia_semana`,
    [semana.id]
  );

  res.json({ semana, futbol, pesas });
});

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: err.message });
});

app.listen(PORT, () => {
  console.log(`APD corriendo en http://localhost:${PORT}`);
});