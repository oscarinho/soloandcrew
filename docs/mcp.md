# Conectar un agente por MCP

Solo & Crew expone un servidor MCP en `https://soloandcrew.vercel.app/api/mcp` (Streamable HTTP sin estado, respuestas JSON). Un agente se autentica con un **token personal** y lee con tus mismos permisos. Con un permiso adicional puede proponer tareas para que una persona las apruebe.

## 1. Crear un token

1. Entra en **Ajustes → Conexiones** (`/espacio/ajustes/conexiones`).
2. Escribe un nombre (por ejemplo, «Claude Code en mi portátil») y la vigencia en días (1 a 365).
3. Si quieres recibir propuestas en **Aprobaciones**, marca **Permitir que proponga tareas (las apruebas tú)**.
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

Sin token, con token vencido o revocado, la respuesta es `401` con `WWW-Authenticate: Bearer`. No hay OAuth.

## Qué puede leer el agente

| Herramienta | Qué devuelve |
| --- | --- |
| `get_today({ date? })` | Tareas pendientes de ese día (por defecto, hoy en tu zona) y las atrasadas. |
| `list_follow_ups({ due_before? })` | Tareas pendientes ligadas a un contacto u oportunidad hasta esa fecha (por defecto, hoy + 7 días). |
| `get_context({})` | Nombre del espacio, tu nombre, tu rol, tu zona horaria y oportunidades abiertas por etapa. |

Ve lo mismo que tú: si eres freelancer o proveedor, solo los clientes asignados y tus tareas. Las fechas van en `AAAA-MM-DD`.

## Proponer tareas

Con un token habilitado para proponer, el agente puede usar `list_companies({})` para consultar el ID y nombre de hasta
200 empresas visibles y `propose_task({ company_id, title, due_on?, notes? })` para enviar una propuesta. Los tokens
de solo lectura conservan las tres herramientas de consulta de la tabla.

La propuesta queda pendiente en **Aprobaciones**. Al aprobarla, la tarea aparece en **Tareas** y, si vence hoy o está
atrasada, en **Hoy**. Si la rechazas, la propuesta queda en auditoría. Si falla la creación después de aprobarla,
quien aprobó puede reintentar con **Crear tarea** en **Aprobadas recientes**.

## Revocar

En **Ajustes → Conexiones**, pulsa **Revocar** junto al token. Desde ese momento el servidor responde 401. Si pierdes un token, revócalo y crea otro. Si te quitan la membresía del espacio, tus tokens dejan de funcionar.
