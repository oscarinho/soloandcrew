# Conectar un agente por MCP

Solo & Crew expone un servidor MCP en `https://soloandcrew.vercel.app/api/mcp` (Streamable HTTP sin estado, respuestas JSON). Un agente se conecta por OAuth o con un **token personal** y lee dentro del alcance de tu membresía en un solo espacio. Puedes activar permisos adicionales para proponer tareas, crearlas, guardar borradores o capturar ideas.

## Conectar Claude (web o Desktop)

1. Una vez desplegado el cambio y aplicada la migración, en Supabase abre **Authentication → OAuth Server**, activa el servidor OAuth 2.1, configura `/oauth/consent` como ruta de autorización y activa el registro dinámico.
2. En Claude, abre **Ajustes → Conectores → Añadir conector personalizado** e introduce `https://soloandcrew.vercel.app/api/mcp` o la URL MCP de tu instalación.
3. Inicia sesión en Solo & Crew, comprueba el cliente y el dominio de retorno, y elige el espacio. Marca solo los permisos que quieras conceder y pulsa **Permitir**. El consentimiento admite los dominios exactos `claude.ai`, `claude.com` y `localhost`.
4. Pregunta «¿qué tengo hoy?» para comprobar la conexión.

La autorización de Solo & Crew vence a los 90 días. Para volver a conceder acceso, revoca la conexión en **Ajustes → Conexiones** y conéctala de nuevo en Claude. Cada cliente OAuth actúa en un solo espacio por usuario.

### Si Claude dice que no puede autenticarse

Pasa tras vencer o revocar una conexión: Supabase Auth puede recordar el consentimiento anterior, saltarse la pantalla de Solo & Crew y entregar un token sin concesión, así que el MCP responde 401 una y otra vez. Para reconectar:

1. Entra en **Ajustes → Conexiones** y pulsa **Revocar** en la conexión OAuth, también si ya figura como vencida. Esto revoca la concesión y el consentimiento guardado en Auth.
2. Vuelve a **Conectar** el conector en Claude. Aparecerá de nuevo la pantalla de consentimiento.

Al pulsar **Permitir**, primero se aprueba la autorización y después se guarda la concesión; solo si ambas cosas salen bien vuelves a Claude. Si la aprobación falla, tu conexión anterior sigue igual. Si falla al guardar la concesión, no se devuelve nada a Claude (el código caduca solo) y la pantalla te pide repetir la conexión.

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
| `list_companies({})` | ID y nombre de hasta 200 empresas visibles. Solo aparece si la conexión puede proponer, crear tareas, crear borradores o capturar ideas. |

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

Cada permiso habilita solo su herramienta, más `list_companies` para elegir el cliente (`create_task` exige `company_id`; en contenido es opcional). Las tres acciones se auditan como acciones del agente. El agente nunca publica, aprueba, modifica piezas, envía mensajes ni contacta a nadie. Para contenido puedes indicar una empresa, un perfil de marca y un instante planificado en ISO 8601 con zona, según los permisos de tu membresía.

## Errores

Las herramientas responden con un texto en español, sin detalles internos de la base de datos:

- **Sin permiso** (la conexión no tiene el permiso o la empresa no está visible): «No tienes permiso para esto, o la empresa no está visible para tu conexión. Usa list_companies y revisa los permisos de la conexión».
- **Datos no válidos**: «Datos no válidos: revisa título (1–200), notas (máx. 2000), fecha AAAA-MM-DD, canal y zona horaria». Si el error está en los argumentos, el mensaje indica el campo.
- Credencial no válida, vencida o revocada: `401`.
- Cualquier otro fallo: un mensaje genérico para reintentar.

## Revocar

En **Ajustes → Conexiones**, pulsa **Revocar** junto al token o a la conexión OAuth. La siguiente llamada al MCP devuelve 401. Si pierdes un token, revócalo y crea otro. Si te quitan la membresía del espacio, tus tokens dejan de funcionar.
