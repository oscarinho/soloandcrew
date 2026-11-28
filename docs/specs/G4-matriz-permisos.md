# G4 — Matriz de permisos por rol

- Módulo: Núcleo
- Agente / modelo: Grok Bot
- Depende de: G1
- Cuándo: sábado temprano (esta spec ya sirve a N1, N1b y N4)
- Te necesita: no

## Objetivo

Definir rol × tabla × acción para el Núcleo, más los casos de prueba que N4 debe automatizar.

## Archivos a tocar

Solo esta spec. N1, N1b y N4 la implementan y testean; no la reescriban.

## Roles y estados

| Rol en la app | Valor en `membership.role` | Ve | Puede | No puede |
|---|---|---|---|---|
| Dueño | `owner` | Todo el espacio | Todo; invitar, cambiar roles, quitar acceso, delegar aprobaciones | — |
| Empleado | `employee` | Todo salvo Caja, salvo que el dueño lo habilite | Crear y editar; aprobar solo lo delegado | Invitar, cambiar roles, ver Caja sin permiso |
| Freelancer o proveedor | `contractor` | Solo clientes o proyectos en `access_grant` | Editar y proponer dentro de ese alcance | Ver otros clientes, Caja o la lista de miembros |
| Solo lectura | `viewer` | Lo asignado en `access_grant` | Leer | Crear, editar, proponer o aprobar |

`membership.status`: `invited` (aún no cuenta como miembro), `active`, `revoked` (RLS lo deja fuera en la siguiente consulta; se revocan sus `agent_grant`).

Un agente autentica con `agent_grant` ligado a `on_behalf_of`. Permisos = intersección de los del miembro y los de la concesión. La auditoría guarda persona o agente, miembro, concesión y hora.

Caja no entra este fin de semana; cuando exista, solo `owner` (o un permiso explícito) la lee. Cobros y pagos no se delegan.

## Matriz del Núcleo

Leyenda: sí / no / propio (solo sus filas) / alcance (`can_access`) / sistema (service role o trigger, no el cliente). `revoked` e `invited`: no en todas las filas.

| Tabla | Acción | owner | employee | contractor | viewer |
|---|---|---|---|---|---|
| `workspace` | SELECT | sí | sí | sí | sí |
| `workspace` | UPDATE, DELETE | sí | no | no | no |
| `membership` | SELECT | sí | sí | no | no |
| `membership` | INSERT, cambiar rol, revocar | sí | no | no | no |
| `invitation` | SELECT, INSERT, anular | sí | no | no | no |
| `invitation` | Aceptar | el correo invitado, fuera de esta matriz | — | — | — |
| `access_grant` | SELECT | sí | sí | propio | propio |
| `access_grant` | INSERT, UPDATE, DELETE | sí | no | no | no |
| `approval_delegation` | SELECT | sí | propio si es el delegado | no | no |
| `approval_delegation` | INSERT, UPDATE, DELETE | sí | no | no | no |
| `change_proposal` | SELECT | sí | sí | alcance | alcance |
| `change_proposal` | INSERT | sí | sí | alcance | no |
| `change_proposal` | Aprobar o rechazar | sí | solo si hay delegación vigente para ese tipo | no | no |
| `audit_event` | SELECT | sí | sí | propio | no |
| `audit_event` | INSERT | sistema | sistema | sistema | sistema |
| `audit_event` | UPDATE, DELETE | no | no | no | no |
| `agent_grant` | SELECT | sí | propio | propio | propio |
| `agent_grant` | INSERT, revocar | sí, o el miembro sobre los suyos | propio | propio | propio |

Toda política usa `is_member`, `has_role` y `can_access`. Ninguna pantalla ni API decide permisos por su cuenta.

## Casos de prueba (N4)

1. Un usuario de un workspace no ve filas de otro workspace.
2. `employee` ve membresías; `contractor` y `viewer` no.
3. `contractor` ve y edita solo el cliente o proyecto asignado; el otro no existe para él.
4. `viewer` lee su alcance y recibe error al insertar o actualizar.
5. `employee` sin `approval_delegation` no puede aprobar; el dueño sí; un empleado con delegación vigente sí, solo de ese tipo.
6. Tras pasar la membresía a `revoked`, la siguiente consulta no devuelve filas y sus agentes tampoco.
7. Un agente en nombre de un `contractor` no lee el recurso de otro contratista.
8. `audit_event` no se puede actualizar ni borrar desde el cliente; cada acción deja persona o agente, miembro y concesión.

## Criterio de terminado

Esta tabla es la especificación de N1, N1b y N4. N4 falla en CI si se rompe el aislamiento.
