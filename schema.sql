-- 1. Catálogo de ejercicios y material en casa
CREATE TABLE equipamiento_usuario (
    material    VARCHAR(50) PRIMARY KEY,   -- 'peso_corporal', 'mancuernas', 'barra', 'gomas'
    disponible  BOOLEAN NOT NULL DEFAULT TRUE,
    notas       TEXT
);

CREATE TABLE ejercicios (
    id                      SERIAL PRIMARY KEY,
    wger_id                 INTEGER UNIQUE,
    nombre                  VARCHAR(120) NOT NULL,
    patron_movimiento       VARCHAR(40) NOT NULL CHECK (patron_movimiento IN (
        'dominante_rodilla', 'dominante_cadera', 'empuje_horiz', 'empuje_vert',
        'traccion', 'core_antirrot', 'hombro_prehab', 'pliometria', 'movilidad'
    )),
    grupo_muscular          VARCHAR(50),
    material_requerido      VARCHAR(50) NOT NULL REFERENCES equipamiento_usuario(material),
    impacto_fatiga_pierna   SMALLINT NOT NULL CHECK (impacto_fatiga_pierna BETWEEN 0 AND 3)
);

-- 2. Planificación semanal (MVP)
CREATE TABLE semanas (
    id              SERIAL PRIMARY KEY,
    fecha_lunes     DATE NOT NULL UNIQUE,
    dia_partido     SMALLINT NOT NULL CHECK (dia_partido BETWEEN 1 AND 7),
    CHECK (EXTRACT(ISODOW FROM fecha_lunes) = 1)
);

CREATE TABLE eventos_futbol (
    id          SERIAL PRIMARY KEY,
    semana_id   INTEGER NOT NULL REFERENCES semanas(id) ON DELETE CASCADE,
    dia_semana  SMALLINT NOT NULL CHECK (dia_semana BETWEEN 1 AND 7),
    tipo        VARCHAR(20) NOT NULL CHECK (tipo IN ('equipo', 'portero', 'partido')),
    UNIQUE (semana_id, dia_semana, tipo)
);

CREATE TABLE sesiones_pesas (
    id          SERIAL PRIMARY KEY,
    semana_id   INTEGER NOT NULL REFERENCES semanas(id) ON DELETE CASCADE,
    dia_semana  SMALLINT NOT NULL CHECK (dia_semana BETWEEN 1 AND 7),
    enfoque     VARCHAR(30) NOT NULL CHECK (enfoque IN (
        'fuerza_inferior', 'fuerza_superior', 'full_body_ligero',
        'potencia_bajo_vol', 'movilidad_activacion'
    )),
    completada  BOOLEAN NOT NULL DEFAULT FALSE,
    UNIQUE (semana_id, dia_semana)
);

CREATE TABLE sesion_ejercicios (
    id            SERIAL PRIMARY KEY,
    sesion_id     INTEGER NOT NULL REFERENCES sesiones_pesas(id) ON DELETE CASCADE,
    ejercicio_id  INTEGER NOT NULL REFERENCES ejercicios(id),
    orden         SMALLINT NOT NULL,
    series_obj    SMALLINT NOT NULL CHECK (series_obj > 0),
    reps_obj      VARCHAR(20) NOT NULL,
    UNIQUE (sesion_id, orden)
);

-- 3. Registro de cargas (Fase 2) y dieta/peso (Fase 3)
CREATE TABLE series_registradas (
    id                   SERIAL PRIMARY KEY,
    sesion_ejercicio_id  INTEGER NOT NULL REFERENCES sesion_ejercicios(id) ON DELETE CASCADE,
    num_serie            SMALLINT NOT NULL CHECK (num_serie > 0),
    peso_kg              NUMERIC(6,2) NOT NULL CHECK (peso_kg >= 0),
    repeticiones         SMALLINT NOT NULL CHECK (repeticiones > 0),
    rir                  SMALLINT CHECK (rir BETWEEN 0 AND 5),
    registrado_en        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE registros_diarios_nutricion (
    fecha                DATE PRIMARY KEY,
    peso_kg              NUMERIC(5,2) CHECK (peso_kg > 0),
    calorias_consumidas  INTEGER CHECK (calorias_consumidas >= 0),
    proteina_g           INTEGER CHECK (proteina_g >= 0),
    notas                TEXT
);

-- Vistas de evolución para gráficas
CREATE VIEW v_1rm_estimado AS
SELECT
    e.id AS ejercicio_id,
    e.nombre,
    DATE(sr.registrado_en) AS fecha,
    ROUND(MAX(sr.peso_kg * (1 + sr.repeticiones / 30.0)), 1) AS one_rm_est_kg
FROM series_registradas sr
JOIN sesion_ejercicios se ON se.id = sr.sesion_ejercicio_id
JOIN ejercicios e ON e.id = se.ejercicio_id
WHERE sr.repeticiones <= 12
GROUP BY e.id, e.nombre, DATE(sr.registrado_en);

CREATE VIEW v_peso_media_movil AS
SELECT
    fecha,
    peso_kg,
    ROUND(AVG(peso_kg) OVER (
        ORDER BY fecha
        ROWS BETWEEN 6 PRECEDING AND CURRENT ROW
    ), 2) AS media_7d_kg
FROM registros_diarios_nutricion
WHERE peso_kg IS NOT NULL;