# Pruebas E2E (Playwright)

Un navegador Chromium real recorre la app como lo haría una persona: entra, crea una tarea,
registra una conversación, aprueba propuestas, abre documentos, tableros, pizarra y editor.

## Correrlas en tu Mac

Requisito: Docker Desktop abierto. Desde la raíz del repo:

```bash
npm run e2e
```

Hace todo: levanta Supabase local, lo deja limpio con el seed, compila la app apuntando a esa
base (puerto 3100) y corre las pruebas. Reporte: `e2e-report/html/index.html`. Capturas: `e2e-report/capturas/`.

Para verlas paso a paso con el navegador visible: `npx playwright test --headed` (con las variables de abajo ya exportadas)
o `npm run e2e:ui`.

## Cómo entran sin Google

`e2e/auth.ts` pone una contraseña de prueba a los usuarios del seed (owner, employee, contractor, viewer)
con la service role del stack local y crea las cookies de sesión de `@supabase/ssr`. Se niega a correr si
`NEXT_PUBLIC_SUPABASE_URL` no es `127.0.0.1` o `localhost`: nunca toca la base de la nube.

Variables (las pone `scripts/e2e-local.sh` desde `supabase status -o env`):
`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_TEST_SERVICE_ROLE_KEY`.
Opcionales: `E2E_BASE_URL` (usar una app ya levantada), `E2E_OUT` (carpeta del reporte).

## Pruebas marcadas con test.fail

Documentan un fallo conocido. Mientras el fallo exista, cuentan como «pasada». Cuando alguien lo arregle,
la prueba fallará diciendo que pasó de forma inesperada: entonces quita el `test.fail`.
