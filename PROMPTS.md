# Prompts para pegar

Copia el bloque de tu tarjeta tal cual. Sustituye `#<n>` solo si ya existe la issue. Arranca una sesión limpia por tarjeta.

## Hoy viernes — Claude Code — C3 (esqueleto y CI)

```
Lee AGENTS.md, CLAUDE.md y docs/specs/C3-esqueleto-ci.md.

Crea la rama card/C3-esqueleto-ci desde main (o desde el estado actual si main aún no tiene app).

Implementa SOLO C3: app Next.js (App Router) + TypeScript, cliente de Supabase (server y browser), .env.example sin secretos, scripts npm run lint, typecheck y test, y un test mínimo que pase. Incluye en el PR AGENTS.md, CLAUDE.md, PROMPTS.md, docs/specs/ y .github/workflows/ci.yml si aún no están en la rama.

No reescribas lo que ya está bien. Lee solo los archivos que nombra la spec. Planifica en 5 líneas y luego edita.

Al terminar: corre lint, typecheck y pruebas, abre un PR titulando "[C3] Esqueleto Next.js + Supabase + CI" con cómo probarlo. No fusiones. Responde corto: qué cambió, cómo probarlo y la URL del PR.
```

En la terminal, antes de pegar: `/model sonnet` (volumen; no hace falta Opus para el esqueleto). [costs](https://code.claude.com/docs/en/costs)

## Sábado — Claude Code — N1 (después de fusionar C3)

```
/model opusplan
Lee AGENTS.md y docs/specs/N1-migracion-nucleo.md. Crea la rama card/N1-migracion-nucleo desde main actualizado.

Implementa SOLO N1. Usa supabase migration new. No escribas aún las políticas RLS de N1b. Lee solo los archivos que nombra la spec. Planifica en 5 líneas y luego edita.

Al terminar: supabase db reset debe pasar, lint, typecheck y pruebas en verde. Abre el PR "[N1] Migración núcleo multiusuario" con Closes #<n> si hay issue. No fusiones. Responde corto.
```

## Sábado, sesión 2 — Codex Cloud — N2 (siguiente tarjeta de Codex; after fusionar C3 y N1, y con el cliente OAuth de Google)

```
Lee AGENTS.md y docs/specs/N2-login-google.md. Crea la rama card/N2-login-google desde main actualizado.

Implementa SOLO N2: login con Google (Supabase Auth), workspace automático para el dueño al primer acceso, y layout base. No toques migraciones ni políticas RLS.

Lee solo los archivos que nombra la spec. No reescribas lo que ya funciona. Planifica en 5 líneas y luego edita.

Al terminar: lint, typecheck y pruebas en verde. Abre el PR "[N2] Login con Google y layout base" con Closes #<n> si hay issue. No fusiones. Responde corto: qué cambió, cómo probarlo y la URL del PR.
```

## Otros prompts del sábado (por si los lanzas en el día)

N1b, Claude Code, después de fusionar N1:

```
/model opusplan
Lee AGENTS.md, docs/specs/N1b-rls-por-rol.md y docs/specs/G4-matriz-permisos.md. Rama card/N1b-rls-por-rol desde main. Implementa SOLO las funciones y políticas RLS. No reescribas la migración de N1: añade una migración nueva. Lint, typecheck y pruebas. PR "[N1b] RLS por rol". No fusiones.
```

N3, Claude Code, noche del sábado (tras fusionar N1b):

```
/model sonnet
Lee AGENTS.md y docs/specs/N3-bandeja-aprobaciones.md. Rama card/N3-bandeja-aprobaciones desde main. Implementa SOLO la bandeja y el flujo de aprobar o rechazar (dueño o delegado). PR "[N3] Bandeja de Aprobaciones". No fusiones.
```

N4, Codex Cloud, noche del sábado (en paralelo o tras N1b; no reescribe políticas, solo pruebas):

```
Lee AGENTS.md, docs/specs/N4-pruebas-rls.md y docs/specs/G4-matriz-permisos.md. Rama card/N4-pruebas-rls desde main. Escribe SOLO las pruebas de la matriz G4. No cambies políticas ni migraciones salvo un ajuste mínimo de seed si una prueba no puede correr. PR "[N4] Pruebas RLS por rol". No fusiones.
```

## Consejos de ahorro, con fuente oficial

Consultados el 27 nov 2026.

1. Una tarjeta, una sesión. En Claude Code, `/clear` al cambiar de trabajo no relacionado (el contexto viejo se cobra en cada mensaje siguiente). Puedes `/rename` antes para recuperarla. [Manage costs](https://code.claude.com/docs/en/costs). En Codex CLI, `/clear` empieza un chat nuevo. [Slash commands](https://learn.chatgpt.com/docs/developer-commands?surface=cli)
2. Si el hilo se alarga, `/compact` (Claude Code y Codex CLI) resume y libera ventana. [Commands](https://code.claude.com/docs/en/commands), [Slash commands](https://learn.chatgpt.com/docs/developer-commands?surface=cli)
3. Elige el modelo barato que baste. Claude: Sonnet para volumen, `opusplan` u Opus solo para esquema y RLS; no uses Fable si pide créditos extra. [costs](https://code.claude.com/docs/en/costs), [model-config](https://code.claude.com/docs/en/model-config). Codex: las tareas Cloud gastan más que las locales; Luna rinde más mensajes que Sol en Plus (rangos, no garantías). Si el uso va alto, un modelo más pequeño o un alcance más estrecho. [Codex pricing](https://developers.openai.com/codex/pricing)
4. Mira el cupo antes de lanzar otra tarjeta. Claude Code: `/usage` (barras del plan) y `/status`. [costs](https://code.claude.com/docs/en/costs), [Pro usage](https://support.claude.com/en/articles/11145838). Codex: `/usage` o `/status` en la CLI, o el [dashboard](https://chatgpt.com/codex/settings/usage). [pricing](https://developers.openai.com/codex/pricing)
5. Prompts cortos y pocos archivos: OpenAI pide limitar el material fuente y reducir el tamaño de `AGENTS.md`; cada servidor MCP suma contexto. [pricing](https://developers.openai.com/codex/pricing). Anthropic: `CLAUDE.md` de más de 200 líneas consume más contexto y puede cumplirse peor; esta carpeta lo mantiene corto. [memory](https://code.claude.com/docs/en/memory)
6. No dejes `ANTHROPIC_API_KEY` en el entorno si quieres gastar el plan Pro y no la API. [Pro usage](https://support.claude.com/en/articles/11145838)
