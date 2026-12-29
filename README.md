# APD · Planificador Semanal (Portero + Pesas)

Aplicación *mobile-first* diseñada para organizar la carga semanal de entrenamiento combinando **fútbol** (entrenamientos de equipo, específico de portero y partido) con **entrenamiento de fuerza en casa** con equipamiento limitado (banco regulable y mancuernas de 10 kg).

El proyecto nació con una arquitectura cliente-servidor (**Node.js + Express + PostgreSQL**) y cuenta con una versión **100 % offline** (`localStorage`) empaquetada como aplicación nativa de Android (`.apk`) mediante **Capacitor**.

---

## Reglas de periodización

El algoritmo de reparto semanal calcula automáticamente qué días entrenar pesas y qué enfoque aplicar según la cercanía al día de partido (`MD`):

1. **Sin dobles sesiones:** nunca programa pesas el mismo día que hay entrenamiento con el equipo, específico de portero o partido.
2. **Sin fatiga acumulada:** nunca coloca dos días seguidos de pesas del mismo tipo.
3. **Rutina base de cuerpo completo:** orientada a material doméstico (*Empuje, Tirón, Piernas y Core*). Si una sesión cae en víspera de partido (`MD-1`), elimina automáticamente el bloque de piernas y la adapta a **Tren superior**.
4. **Descanso en fin de semana con partido:** si hay partido el sábado o el domingo, el otro día del fin de semana queda libre por defecto.
5. **Fin de semana sin partido:** si no hay competición, asigna automáticamente una sesión de pesas a uno de los dos días respetando la regla de no encadenar sesiones iguales.

---

## Funcionalidades principales

* **Generador semanal dinámico:** selección de fecha (ajustada automáticamente al lunes), día de partido (o semana sin partido), día de específico de portero y días de equipo.
* **Etiquetas de microciclo:** cálculo automático de `MD`, `MD-1`, `MD+1`, etc., en cada tarjeta diaria.
* **Seguimiento diario:** lista de ejercicios agrupada por bloques (*Empuje, Tirón, Piernas, Core*) con marcado rápido y bloqueo de cierre de sesión hasta completar todos los ejercicios del día.
* **Editor de sesión con borrador:** permite reordenar (`↑ / ↓`), eliminar o añadir ejercicios desde el catálogo base con confirmación (**Guardar / Cancelar**) antes de aplicar cambios.
* **100 % Offline en Android:** persistencia en `localStorage` sin necesidad de conexión ni servidor encendido.
* **Icono adaptativo y monocromo:** soporte para iconos temáticos de Android 13+ (incluyendo paquetes monocromo como Nothing OS).

---

## Stack tecnológico

* **Frontend:** HTML5, CSS3 (diseño *mobile-first* de ficha deportiva), JavaScript Vanilla.
* **Empaquetado móvil:** [Capacitor](https://capacitorjs.com/) + Android Studio (Gradle) + `@capacitor/assets`.
* **Backend (rama `main`):** Node.js, Express y PostgreSQL (para registro histórico de series, pesos y RIR).

---

## Próximas mejoras

* [ ] Formulario de configuración plegable y vista rápida centrada en el día de hoy.
* [ ] Gestión del catálogo base de ejercicios (añadir/editar series y repeticiones) directamente desde el móvil.
* [ ] Temporizador de descanso integrado con vibración.
* [ ] Exportación e importación de la configuración en JSON.
