export type ByoaiMode = "preview" | "confirm";

export type ByoaiResult<T> =
  | { stage: "error"; error: string }
  | { stage: "preview"; data: T }
  | { stage: "done"; data: T; message?: string };

export function byoaiError(error: string): ByoaiResult<never> {
  return { stage: "error", error };
}
