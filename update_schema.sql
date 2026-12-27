BEGIN;

-- 1. Permitir semanas sin partido (dia_partido = NULL)
ALTER TABLE semanas ALTER COLUMN dia_partido DROP NOT NULL;

-- 2. Ampliar los enfoques permitidos
ALTER TABLE sesiones_pesas DROP CONSTRAINT IF EXISTS sesiones_pesas_enfoque_check;
ALTER TABLE sesiones_pesas ADD CONSTRAINT sesiones_pesas_enfoque_check
  CHECK (enfoque IN (
    'full_body', 'tren_superior', 'fuerza_inferior',
    'fuerza_superior', 'potencia_bajo_vol', 'movilidad_activacion'
  ));

-- 3. Añadir bloque, series/reps por defecto y orden a ejercicios
ALTER TABLE ejercicios
  ADD COLUMN IF NOT EXISTS bloque VARCHAR(20),
  ADD COLUMN IF NOT EXISTS series_default SMALLINT DEFAULT 3,
  ADD COLUMN IF NOT EXISTS reps_default VARCHAR(30) DEFAULT '10',
  ADD COLUMN IF NOT EXISTS orden_default SMALLINT DEFAULT 1,
  ADD COLUMN IF NOT EXISTS activo BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE ejercicios DROP CONSTRAINT IF EXISTS ejercicios_bloque_check;
ALTER TABLE ejercicios ADD CONSTRAINT ejercicios_bloque_check
  CHECK (bloque IN ('empuje', 'tiron', 'piernas', 'core'));

ALTER TABLE ejercicios DROP CONSTRAINT IF EXISTS ejercicios_patron_movimiento_check;
ALTER TABLE ejercicios ALTER COLUMN patron_movimiento DROP NOT NULL;

-- 4. Reemplazar el catálogo de pruebas por tu equipamiento y rutina actual
TRUNCATE TABLE sesiones_pesas, ejercicios, equipamiento_usuario RESTART IDENTITY CASCADE;

INSERT INTO equipamiento_usuario (material, disponible, notas) VALUES
('mancuernas',      TRUE, 'Par de mancuernas de 10 kg'),
('banco_regulable', TRUE, 'Banco de musculación regulable'),
('peso_corporal',   TRUE, 'Sin material adicional');

INSERT INTO ejercicios
  (nombre, bloque, grupo_muscular, material_requerido, impacto_fatiga_pierna, series_default, reps_default, orden_default)
VALUES
  -- Empuje
  ('Press banca con mancuernas',              'empuje',  'pecho',      'mancuernas',      0, 3, '20',        1),
  ('Press de hombros sentado',                'empuje',  'hombro',     'mancuernas',      0, 3, '16',        2),
  ('Fondos en banco',                         'empuje',  'triceps',    'banco_regulable', 0, 3, '16',        3),
  ('Aperturas de pectoral tumbado en banco',  'empuje',  'pecho',      'mancuernas',      0, 3, '12',        4),
  ('Elevaciones laterales',                   'empuje',  'hombro',     'mancuernas',      0, 3, '10',        5),
  -- Tirón
  ('Remo a un brazo apoyado sobre banco',     'tiron',   'espalda',    'mancuernas',      0, 3, '12',        6),
  ('Curl martillo',                           'tiron',   'biceps',     'mancuernas',      0, 3, '20',        7),
  ('Remo inclinado con ambas mancuernas',     'tiron',   'espalda',    'mancuernas',      0, 3, '10',        8),
  -- Piernas
  ('Sentadilla goblet con ambas mancuernas',  'piernas', 'cuadriceps', 'mancuernas',      3, 3, '10',        9),
  ('Zancadas con mancuernas',                 'piernas', 'pierna',     'mancuernas',      3, 3, '10/pierna', 10),
  ('Peso muerto rumano con ambas mancuernas', 'piernas', 'isquios',    'mancuernas',      3, 3, '10',        11),
  -- Core
  ('Completo de abdominales variados',        'core',    'core',       'peso_corporal',   0, 1, '150 reps',  12);

COMMIT;