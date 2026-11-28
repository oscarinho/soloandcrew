# M1b — Servidor MCP de solo lectura y pantalla de conexiones

- Módulo: MCP/API
- Agente / modelo: Claude Code / sonnet (corrida larga)
- Depende de: M1a
- Te necesita: solo fusionar

## Objetivo

Un agente compatible con MCP se conecta a `https://soloandcrew.vercel.app/api/mcp` con un token personal y pregunta «qué tengo hoy» o «mis seguimientos».

## Alcance

- Dependencias: `@modelcontextprotocol/sdk@1.32.2` y `zod` (versión exacta en `package.json`).
- `app/api/mcp/route.ts`, Streamable HTTP sin estado:
  - `McpServer` de `@modelcontextprotocol/sdk/server/mcp.js` y `WebStandardStreamableHTTPServerTransport` de `@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js` con `sessionIdGenerator: undefined` y `enableJsonResponse: true`. Un servidor y un transporte nuevos por petición; `POST` devuelve `transport.handleRequest(request)`.
  - `GET` y `DELETE` responden 405.
  - `Authorization: Bearer <token>` es obligatorio. Sin token o con token inválido: 401 con `WWW-Authenticate: Bearer`.
  - `runtime = 'nodejs'` y sin caché.
- Herramientas `get_today({ date? })`, `list_follow_ups({ due_before? })` y `get_context({})`. Cada una llama a la RPC de M1a con el token y devuelve el JSON como texto. Descripciones claras en español.
- Cliente de Supabase en el servidor con la URL y la anon key públicas existentes, sin sesión ni cookies. Ni service role ni variables nuevas.
- La lógica va en `lib/mcp/server.ts` y recibe por parámetro una función `rpc`, para poder probarla sin red.
- `/espacio/ajustes/conexiones`:
  - Lista mis `agent_grant` (nombre, creado, vence, revocado).
  - «Crear token» (nombre y días) muestra el token una sola vez con instrucciones para copiarlo y el comando `claude mcp add --transport http soloandcrew https://soloandcrew.vercel.app/api/mcp --header "Authorization: Bearer <token>"`.
  - «Revocar» pone `revoked_at` (política existente).
- `docs/mcp.md`: cómo conectar Claude Code y otros clientes, qué puede leer el agente y cómo revocar.

## Fuera de alcance

OAuth, herramientas de escritura o `propose_change`, sesiones SSE, límites de uso, REST `/v1`.

## Criterios de aceptación (criterio de terminado)

`initialize`, `tools/list` (3 herramientas) y `tools/call` responden según el protocolo. Un token revocado devuelve 401. Lint, typecheck, test y build en verde.

## Pruebas obligatorias

Unitarias de `lib/mcp/server.ts` con `rpc` simulado:

1. Sin token, 401.
2. `initialize` devuelve `serverInfo`.
3. `tools/list` lista las 3 herramientas.
4. `tools/call get_today` pasa el token y la fecha y devuelve el contenido.
5. Un error `28000` de la RPC se convierte en 401.

En el job `db`, una prueba de integración que llame al handler con un token real creado con `create_personal_token`.
