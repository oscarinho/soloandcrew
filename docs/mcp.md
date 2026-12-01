# Conectar un agente por MCP

Solo & Crew expone un servidor MCP en `https://soloandcrew.vercel.app/api/mcp` (Streamable HTTP sin estado, respuestas JSON). Un agente se conecta por OAuth o con un **token personal** y lee dentro del alcance de tu membresía en un solo espacio. Puedes activar permisos adicionales para proponer tareas, crearlas, guardar borradores o capturar ideas.

## Conectar Claude (web o Desktop)

1. Una vez desplegado el cambio y aplicada la migración, en Supabase abre **Authentication → OAuth Server**, activa el servidor OAuth 2.1, configura `/oauth/consent` como ruta de autorización y activa el registro dinámico.
2. En Claude, abre **Ajustes → Conectores → Añadir conector personalizado** e introduce `https://soloandcrew.vercel.app/api/mcp` o la URL MCP de tu instalación.
3. Inicia sesión en Solo & Crew, comprueba el cliente y el dominio de retorno, y elige el espacio. Marca solo los permisos que quieras conceder y pulsa **Permitir**. El consentimiento admite los dominios exactos `claude.ai`, `claude.com` y `localhost`.
4. Pregunta «¿qué tengo hoy?» para comprobar la conexión.

La autorización de Solo & Crew vence a los 90 días. Para volver a conceder acceso, revoca la conexión en **Ajustes → Conexiones** y conéctala de nuevo en Claude. Cada cliente OAuth actúa en un solo espacio por usuario.

## 1. Crear un token

1. Entra en **Ajustes → Conexiones** (`/espacio/ajustes/conexiones`).
2. Escribe un nombre (por ejemplo, «Claude Code en mi portátil») y la vigencia en días (1 a 365).
3. Marca los permisos opcionales que quieras conceder. Las casillas parten apagadas.
4. Copia el token en ese momento: **no se vuelve a mostrar**. Solo se guarda su huella (sha256).

Trátalo como una contraseña. No lo pegues en issues, chats ni repositorios.

## 2. Conectar Grok Bot

En la pantalla de conectores MCP de Grok Bot, añade un conector HTTP con la URL `https://<tu-dominio>/api/mcp`
y el encabezado HTTP `Authorization: Bearer <token>`. Usa el dominio de tu instalación de Solo & Crew.

## 3. Conectar Claude Code

```bash
claude mcp add --transport http soloandcrew https://soloandcrew.vercel.app/api/mcp --header "Authorization: Bearer <token>"
```

Luego pregunta, por ejemplo, «¿qué tengo hoy?» o «¿cuáles son mis seguimientos?».

## 4. Otros clientes MCP

Cualquier cliente compatible con Streamable HTTP sirve. Configura:

- URL: `https://soloandcrew.vercel.app/api/mcp`
- Cabecera: `Authorization: Bearer <token>`
- Transporte: HTTP (Streamable HTTP). No hay SSE ni sesiones: solo `POST`; `GET` y `DELETE` devuelven 405.

Sin credencial válida el MCP devuelve `401`. Para clientes OAuth, `WWW-Authenticate` incluye la URL de los metadatos del recurso protegido.

## Qué puede leer el agente

| Herramienta | Qué devuelve |
| --- | --- |
| `get_today({ date? })` | Tareas pendientes de ese día (por defecto, hoy en tu zona) y las atrasadas. |
| `list_follow_ups({ due_before? })` | Tareas pendientes ligadas a un contacto u oportunidad hasta esa fecha (por defecto, hoy + 7 días). |
| `get_context({})` | Nombre del espacio, tu nombre, tu rol, tu zona horaria y oportunidades abiertas por etapa. |

Ve lo mismo que tú: si eres freelancer o proveedor, solo los clientes asignados y tus tareas. Las fechas van en `AAAA-MM-DD`.

## Proponer tareas

Con un token habilitado para proponer, el agente puede usar `list_companies({})` para consultar el ID y nombre de hasta
200 empresas visibles y `propose_task({ company_id, title, due_on?, notes? })` para enviar una propuesta. Con solo lectura, el catálogo contiene las tres herramientas de consulta de la tabla.

La propuesta queda pendiente en **Aprobaciones**. Al aprobarla, la tarea aparece en **Tareas** y, si vence hoy o está
atrasada, en **Hoy**. Si la rechazas, la propuesta queda en auditoría. Si falla la creación después de aprobarla,
quien aprobó puede reintentar con **Crear tarea** en **Aprobadas recientes**.

## Crear registros con permiso directo

| Herramienta | Permiso y efecto |
| --- | --- |
| `create_task` | `task.create_direct`. Crea una tarea del cliente indicado directamente en Tareas. |
| `create_content_draft` | `content.draft`. Crea una pieza nueva en estado Borrador. |
| `capture_idea` | `content.idea`. Crea una pieza nueva en estado Idea. |

Cada permiso habilita solo su herramienta. Las tres acciones se auditan como acciones del agente. El agente nunca publica, aprueba, modifica piezas, envía mensajes ni contacta a nadie. Para contenido puedes indicar una empresa, un perfil de marca y un instante planificado en ISO 8601 con zona, según los permisos de tu membresía.

## Revocar

En **Ajustes → Conexiones**, pulsa **Revocar** junto al token o a la conexión OAuth. La siguiente llamada al MCP devuelve 401. Si pierdes un token, revócalo y crea otro. Si te quitan la membresía del espacio, tus tokens dejan de funcionar.
