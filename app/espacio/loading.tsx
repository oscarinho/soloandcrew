import { ContentSkeleton } from "@/components/shell/content-skeleton";

// Mientras la página espera datos o searchParams, el shell sigue visible.
export default function EspacioLoading() {
  return <ContentSkeleton />;
}
