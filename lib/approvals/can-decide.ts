// Quién ve Aprobar/Rechazar en la bandeja. Refleja public.decide_change_proposal
// (la barrera real): owner decide todo; employee con delegación vigente para el
// tipo, salvo sus propias propuestas; el resto solo lee.

export type MemberRole = "owner" | "employee" | "contractor" | "viewer";

export function canDecide(input: {
  role: MemberRole | null | undefined;
  delegatedTypes: readonly string[];
  proposalType: string;
  isOwnProposal?: boolean;
}): boolean {
  const { role, delegatedTypes, proposalType, isOwnProposal = false } = input;
  if (role === "owner") return true;
  if (role !== "employee" || isOwnProposal) return false;
  const type = proposalType.toLowerCase();
  return delegatedTypes.some((t) => t.toLowerCase() === type);
}
