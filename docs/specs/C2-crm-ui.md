# C2 — CRM: pantallas de Personas

- Módulo: CRM y tareas
- Agente / modelo: Claude Code / sonnet (corrida larga)
- Depende de: C1
- Te necesita: solo fusionar

## Objetivo

Ver, buscar, crear y editar contactos, empresas y oportunidades desde `/espacio/personas`.

## Alcance

- `/espacio/personas` con pestañas Contactos, Empresas y Oportunidades. Cada lista tiene búsqueda por `?q=` (nombre, correo o empresa, con `ilike` y el texto escapado) y paginación simple de 50.
- Alta y edición de cada entidad con Server Actions. Validación en servidor con funciones puras en `lib/crm/validation.ts`. Errores comprensibles en español, sin detalles internos.
- Ficha de contacto `/espacio/personas/[id]`: datos, empresa, oportunidades y conversaciones en orden cronológico inverso.
- Oportunidades agrupadas por etapa en columnas (Contacto, Conversación, Propuesta, Ganada, Perdida), con un selector para cambiar la etapa. Pasar a Perdida pide motivo. Muestra importe con su moneda; nunca suma monedas distintas.
- Lo que el usuario no puede hacer no aparece: el viewer no ve botones de alta ni edición, y el contractor no ve «Nueva empresa». La RLS es la autoridad; la UI solo evita botones inútiles.
- Todas las consultas con la sesión del usuario (`lib/supabase/server.ts`).
- `lib/nav.ts`: Personas pasa a `ready: true`.

## Fuera de alcance

Arrastrar tarjetas, registrar conversaciones (C4), tareas (C3b), importación (I1), borrar en bloque.

## Criterios de aceptación (criterio de terminado)

El owner crea una empresa, un contacto en ella y una oportunidad, los encuentra por búsqueda y cambia la etapa. El viewer solo lee. Lint, typecheck, test y build en verde.

## Pruebas obligatorias

- Unitarias de `lib/crm/validation.ts`: nombre obligatorio, correo válido y en minúsculas, moneda de 3 letras si hay importe, motivo obligatorio en Perdida.
- Unitarias del escape del término de búsqueda (`%`, `_` y comas no rompen el filtro).
- Una prueba de base de datos que ejecute la búsqueda como contractor y no devuelva filas fuera de su alcance.
