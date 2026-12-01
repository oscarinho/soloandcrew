function privateText(value: string): string {
  return value
    .replace(/[^\s<>,;:()]+@[^\s<>,;:()]+\.[^\s<>,;:()]+/g, "[correo omitido]")
    .replace(/\+?\d[\d ().-]*/g, (part) => part.replace(/\D/g, "").length >= 7
      ? part.replace(/^.*\d/, "[teléfono omitido]") : part);
}

export function buildContext({ workspaceName, brandVoice }: {
  workspaceName: string;
  brandVoice?: string | null;
}): string {
  const workspace = privateText(workspaceName.trim());
  const voice = privateText(brandVoice?.trim() ?? "").slice(0, 1000);
  return [`Espacio: ${workspace}`, ...(voice ? [`Voz de marca: ${voice}`] : [])].join("\n");
}
