# N2 — Entrar con Google, workspace automático y layout base

- Módulo: Núcleo
- Agente / modelo: Codex / GPT-6.1 Sol (Cloud)
- Depende de: N1, y el cliente OAuth de Google (Óscar, sesión 2)
- Cuándo: sábado, en paralelo o justo después de N1
- Te necesita: crear el cliente OAuth en Google Cloud, pegarlo en Supabase Auth, y aprobar el PR

## Objetivo

En la vista previa, Óscar entra con Google y ve su espacio vacío (layout base). El primer login crea `workspace` + `membership` de `owner` si no existen.

## Archivos a tocar

- `app/` rutas de login y callback de Supabase Auth (Google)
- Layout autenticado mínimo (cabecera, salida, contenedor vacío)
- `lib/auth/` o equivalente: sesión y creación del workspace
- Middleware de sesión si hace falta

No toques migraciones, RLS ni la bandeja de aprobaciones.

## Criterio de terminado

En la vista previa del PR entras con Google y ves tu espacio vacío. Lint, typecheck y pruebas verdes. El agente no fusiona.
