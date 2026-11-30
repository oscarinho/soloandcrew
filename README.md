# Solo & Crew

Solo & Crew es una app para gestionar una compañía de una persona que puede sumar empleados, freelancers y proveedores.

- CRM para registrar contactos y conversaciones.
- Tareas y tableros Kanban para organizar el trabajo.
- Contenido, pizarra y documentos para trabajar en el mismo espacio.
- Generación con IA con la clave que aporta cada usuario.

La interfaz está en español. La app usa Next.js 16 (App Router), TypeScript, Supabase (Postgres, Auth, seguridad a nivel de fila o RLS, y Vault) y Vercel.

## Arranque local

Necesitas Node.js 20.9 o posterior y npm. Para levantar Supabase local, también necesitas Docker en ejecución.

1. Desde la raíz del repositorio, prepara el archivo de entorno e instala las dependencias.

   ```bash
   cp .env.example .env.local
   npm install
   ```

2. Si necesitas la base local, arranca Supabase con el siguiente comando.

   ```bash
   npx supabase start
   ```

   Para reiniciar la base local, volver a aplicar las migraciones y cargar los datos de prueba, ejecuta `npx supabase db reset`. El reinicio borra los cambios hechos en esa base local.

3. Completa `.env.local` con la URL y la clave pública del entorno Supabase que vayas a usar. Para el stack local, usa los valores públicos que muestra el comando de arranque. Para iniciar sesión en la interfaz, habilita Google como proveedor en Supabase Auth.

4. Inicia Next.js y abre [http://localhost:3000](http://localhost:3000).

   ```bash
   npm run dev
   ```

### Variables de entorno

Usa las dos variables de [`.env.example`](.env.example).

| Variable | Valor esperado |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | URL de la API del entorno Supabase que usará la app. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Clave pública `anon` de ese mismo entorno. |

Guarda los valores locales en `.env.local` y configura los del despliegue en Vercel. Nunca uses la clave `service_role` en el cliente ni la pongas en una variable `NEXT_PUBLIC_`.

## Comprobaciones

```bash
npm run lint
npm run typecheck
npm test
npm run e2e
```

Las pruebas E2E requieren Docker. Consulta [la guía de pruebas E2E](e2e/LEEME.md) para ver cómo se ejecutan y dónde queda el informe.

## Agentes y contribuciones

- Para conectar un agente a la app, consulta [la guía de MCP](docs/mcp.md).
- Para contribuir con una tarjeta, lee [AGENTS.md](AGENTS.md) y la spec de tu tarjeta en [docs/specs/](docs/specs/).
- El repositorio es [oscarinho/soloandcrew](https://github.com/oscarinho/soloandcrew). Solo Óscar fusiona PR a `main`.
