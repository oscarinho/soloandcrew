export function siteOrigin(raw: string | undefined): string | null {
  const origin = raw?.trim().replace(/\/$/, "");
  switch (origin) {
    case "https://soloandcrew.vercel.app":
    case "http://localhost:3000":
    case "http://127.0.0.1:3000":
      return origin;
    default:
      return null;
  }
}
