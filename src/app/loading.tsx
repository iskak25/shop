import { ProductSkeleton } from "@/components/glass";
import { Skeleton } from "@/components/skeleton";

/** Показывается при переходе между страницами, пока сервер готовит следующую. */
export default function Loading() {
  return (
    <div className="page" role="status" aria-label="Загрузка">
      <Skeleton w={260} h={36} r={10} style={{ marginBottom: 24 }} />
      <div className="grid">{Array.from({ length: 4 }, (_, i) => <ProductSkeleton key={i} />)}</div>
    </div>
  );
}
