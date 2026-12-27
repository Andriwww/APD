-- Equipamiento disponible en casa
INSERT INTO equipamiento_usuario (material, disponible, notas) VALUES
('peso_corporal', TRUE,  'Siempre disponible'),
('mancuernas',    TRUE,  'Mancuernas ajustables'),
('gomas',         TRUE,  'Bandas elásticas de resistencia'),
('barra',         FALSE, 'Activar si añades barra olímpica')
ON CONFLICT (material) DO NOTHING;

-- Catálogo inicial enfocado a portero
INSERT INTO ejercicios (nombre, patron_movimiento, grupo_muscular, material_requerido, impacto_fatiga_pierna) VALUES
('Sentadilla búlgara con mancuernas',      'dominante_rodilla', 'cuadriceps', 'mancuernas',    3),
('Sentadilla goblet',                      'dominante_rodilla', 'cuadriceps', 'mancuernas',    2),
('Peso muerto rumano con mancuernas',      'dominante_cadera',  'isquios',    'mancuernas',    3),
('Puente de glúteo a una pierna',          'dominante_cadera',  'gluteos',    'peso_corporal', 2),
('Saltos con contramovimiento (CMJ)',      'pliometria',        'pierna',     'peso_corporal', 2),
('Saltos laterales de portero',            'pliometria',        'pierna',     'peso_corporal', 2),
('Press de pecho con mancuernas en suelo', 'empuje_horiz',      'pecho',      'mancuernas',    0),
('Flexiones explosivas',                   'empuje_horiz',      'pecho',      'peso_corporal', 0),
('Press militar con mancuernas',           'empuje_vert',       'hombro',     'mancuernas',    0),
('Remo unilateral con mancuerna',          'traccion',          'espalda',    'mancuernas',    0),
('Remo sentado con goma',                  'traccion',          'espalda',    'gomas',         0),
('Rotación externa de hombro con goma',    'hombro_prehab',     'manguito',   'gomas',         0),
('Face pull con goma',                     'hombro_prehab',     'manguito',   'gomas',         0),
('Press Pallof con goma',                  'core_antirrot',     'core',       'gomas',         0),
('Plancha con toque de hombros',           'core_antirrot',     'core',       'peso_corporal', 0),
('Movilidad de cadera 90/90',              'movilidad',         'cadera',     'peso_corporal', 0),
('Estiramiento dinámico global (WGS)',     'movilidad',         'movilidad',  'peso_corporal', 0);