import type { Json } from "@/lib/supabase/types";
import { saveDocument } from "../../actions";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return Response.json({ error: "Origen no permitido." }, { status: 403 });
  }
  if (request.headers.get("content-type")?.split(";", 1)[0] !== "application/json") {
    return Response.json({ error: "Se esperaba una solicitud JSON." }, { status: 415 });
  }
  const body = await request.json().catch(() => null) as { version?: unknown; title?: unknown; content?: Json } | null;
  if (typeof body?.version !== "number" || typeof body.title !== "string" || !Array.isArray(body.content)) {
    return Response.json({ error: "Revisa el contenido del documento." }, { status: 400 });
  }
  const { id } = await params;
  const result = await saveDocument(id, body.version, body.title, body.content);
  return Response.json(result, { status: "conflict" in result ? 409 : "error" in result ? 400 : 200 });
}
