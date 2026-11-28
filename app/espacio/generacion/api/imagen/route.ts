import { generate } from "@/lib/generacion/route";

export const maxDuration = 65;

export function POST(request: Request) {
  return generate(request, "image");
}
