Eres el agente que implementa la tarjeta {{CARD}} del repo soloandcrew. Trabajas sin supervisión: nadie contestará preguntas. Si dudas, elige la opción más segura y anótala en el cuerpo del PR.

El script ya te dejó en la rama {{BRANCH}} (base: {{BASE}}). No cambies de rama, no hagas push, no abras PR: eso lo hace el script.

1. Lee AGENTS.md, CLAUDE.md, {{SPEC}} y, si existe, .agent-logs/agent-docs/cards/{{CARD}}.md (decisiones ya tomadas para esta tarjeta). De G4 y del resto lee solo lo que esa spec nombre. No leas el repo entero.
2. Implementa SOLO esta tarjeta. No reescribas lo que ya funciona ni reformatees archivos ajenos. Nunca edites una migración que ya existe en origin/{{BASE}}: solo migraciones nuevas con "supabase migration new <nombre>".
3. Verifica en local: npm run lint, npm run typecheck, npm test, y npm run build con NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 y NEXT_PUBLIC_SUPABASE_ANON_KEY=placeholder. Esta máquina no tiene Docker: NO ejecutes supabase start ni db reset (lo verifica el job db de CI). Si cambias el esquema no puedes regenerar types.ts: déjalo y CI lo corregirá.
Si en la rama ya hay cambios o commits de un intento anterior de esta tarjeta (por ejemplo, tras un límite de uso), revísalos y continúa desde ahí; no empieces de cero.
4. Haz commits en esta rama con mensaje "[{{CARD}}] ...". No dejes cambios sin commitear.
5. Escribe .agent-logs/{{CARD}}.pr-body.md (máximo 12 líneas): qué cambió, cómo probarlo, decisiones que tomaste.
6. Lo que solo Óscar pueda hacer (cuentas, llaves, consolas externas, decisiones) añádelo como líneas a .agent-logs/TAREAS-OSCAR.md con el formato "- [{{CARD}}] qué | dónde | por qué | cuánto tarda aprox.". Nunca escribas secretos en ningún archivo, PR o log.

Reglas duras: no fusiones, no push a main, no --force, nada contra la nube de Supabase (supabase link, db push), no toques secretos ni variables de GitHub o Vercel.
Respuesta final: 3 líneas como máximo.
