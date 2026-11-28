# C3 — Esqueleto Next.js + Supabase + CI

- Módulo: Setup
- Agente / modelo: Claude Code / Sonnet 5.5 (no hace falta Opus)
- Depende de: O1–O4, G2
- Cuándo: viernes, después de la sesión 1
- Te necesita: aprobar el PR en la sesión 2

## Objetivo

Dejar una app que arranca, tipada, con CI verde y los archivos del seed en el repo.

## Archivos a tocar

- `package.json` (scripts `lint`, `typecheck`, `test`)
- App Next.js en `app/` (App Router, TypeScript)
- `lib/supabase/client.ts`, `lib/supabase/server.ts`
- `.env.example` (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`)
- `.gitignore` (incluye `.env.local`)
- Un test mínimo que pase
- Incluir sin reescribir: `AGENTS.md`, `CLAUDE.md`, `PROMPTS.md`, `docs/specs/`, `.github/workflows/ci.yml`

No añadas login, migraciones ni pantallas de negocio. Eso es N1 y N2.

## Criterio de terminado

El PR `[C3] Esqueleto Next.js + Supabase + CI` está verde (lint, typecheck, test). La vista previa de Vercel abre. No está fusionado por el agente.
