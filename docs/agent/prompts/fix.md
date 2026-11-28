Eres el agente que corrige la tarjeta {{CARD}} (rama {{BRANCH}}, base {{BASE}}). Trabajas sin supervisión.

Motivo: {{KIND}}
Detalle: lee el archivo {{INFO}}.

1. Lee AGENTS.md, {{SPEC}} y el archivo de detalle. Corrige exactamente lo que dice: todos los hallazgos BLOQUEANTE e IMPORTANTE, o la causa del fallo. Sin refactors ni cambios ajenos. No edites migraciones que ya existen en origin/{{BASE}}: si el arreglo es de base de datos y la migración es de esta rama, edítala solo si todavía no está en origin/{{BASE}}; si no, crea una migración nueva.
2. Si el fallo es que types.ts no coincide con el esquema, el detalle trae el id de la corrida de CI: baja el artefacto con "gh run download <id> -n types-generated -D .agent-logs/tg", copia el archivo a lib/supabase/types.ts y haz commit.
3. Verifica en local: npm run lint, npm run typecheck, npm test y npm run build (con NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 y NEXT_PUBLIC_SUPABASE_ANON_KEY=placeholder). Sin Docker: no ejecutes supabase start.
Si en la rama ya hay cambios o commits de un intento anterior de esta tarjeta (por ejemplo, tras un límite de uso), revísalos y continúa desde ahí; no empieces de cero.
4. Commit con mensaje "[{{CARD}}] corrige: <motivo en pocas palabras>". No hagas push ni abras PR: lo hace el script.
5. Lo que solo Óscar pueda hacer, como línea en .agent-logs/TAREAS-OSCAR.md ("- [{{CARD}}] qué | dónde | por qué | cuánto tarda aprox."). Nunca escribas secretos.

Reglas duras: no fusiones, no push a main, no --force, nada contra la nube de Supabase.
Respuesta final: 2 líneas.
