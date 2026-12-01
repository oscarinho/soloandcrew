// Traduce el SQLSTATE de una RPC mcp_* a un texto para el agente.
// Nunca devuelve error.message ni detalles de Postgres (ids, SQL, nombres internos).
export const MCP_ERROR_MESSAGES = {
  "42501":
    "No tienes permiso para esto, o la empresa no está visible para tu conexión. " +
    "Usa list_companies y revisa los permisos de la conexión.",
  "22023":
    "Datos no válidos: revisa título (1–200), notas (máx. 2000), fecha AAAA-MM-DD, canal y zona horaria.",
} as const;

// 28000 (credencial inválida) no pasa por aquí: el servidor responde 401.
export function mcpErrorText(code: string | null | undefined, fallback: string): string {
  if (code && Object.hasOwn(MCP_ERROR_MESSAGES, code)) {
    return MCP_ERROR_MESSAGES[code as keyof typeof MCP_ERROR_MESSAGES];
  }
  return fallback;
}
