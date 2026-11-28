# K1 — Calendario propio y descarga .ics

- Módulo: Calendario
- Agente / modelo: Claude Code / sonnet (corrida larga)
- Depende de: B1b
- Te necesita: solo fusionar

## Objetivo

Ver los compromisos con fecha por semana, mes o lista y llevarlos a cualquier calendario con un archivo `.ics`. No se conecta a Google ni a Microsoft.

## Alcance

- `/espacio/calendario?vista=semana|mes|lista&desde=YYYY-MM-DD`: tareas con `due_on` (C3b) en la zona del perfil, con semanas desde el lunes, navegación anterior/siguiente y botón «Hoy». Cada elemento enlaza a su tarea.
- `lib/calendar/ics.ts`: generador iCalendar (RFC 5545) puro: `VCALENDAR` con `PRODID`, `VEVENT` de día completo (`DTSTART;VALUE=DATE`), `UID` `task-<id>@soloandcrew`, `DTSTAMP` en UTC, `SUMMARY`, escapado de `\ ; , ` y saltos de línea, plegado de líneas a 75 octetos y fin de línea CRLF.
- Ruta `app/espacio/calendario/ics/route.ts`: descarga autenticada con la sesión del usuario (`text/calendar; charset=utf-8`, `Content-Disposition: attachment`) del rango pedido, como máximo 366 días.
- `lib/nav.ts`: Calendario pasa a `ready: true`.

## Fuera de alcance

Google Calendar, Outlook o Apple por API; feeds de suscripción; eventos con hora; recordatorios. Son decisiones abiertas de Óscar.

## Criterios de aceptación (criterio de terminado)

Una tarea con fecha aparece el día correcto en las tres vistas, y el `.ics` descargado importa en un calendario como evento de día completo.

## Pruebas obligatorias

- Unitarias de `ics.ts`: escapado, plegado de líneas largas con acentos (octetos, no caracteres), CRLF y fecha de día completo.
- Unitarias de los rangos de semana y mes (en `lib/dates.ts`).
- Unitaria de la ruta: rechaza rangos mayores de 366 días.
