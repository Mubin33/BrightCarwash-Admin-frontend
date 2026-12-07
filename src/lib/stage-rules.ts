/** Stages the backend refuses to rename or delete (see stage.service.ts in the NestJS app). */
const CORE_STAGE_NAMES = ["new", "quote"];

export function isCoreStageName(name: string | null | undefined): boolean {
  return CORE_STAGE_NAMES.includes((name ?? "").trim().toLowerCase());
}
