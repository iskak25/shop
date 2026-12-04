import { col } from "@/server/fs";
import { handle } from "@/server/http";
import { requireUser } from "@/server/auth";

export const GET = handle(async () => {
  await requireUser();
  const [cats, prods, sups] = await Promise.all([col("categories").get(), col("products").select("brand").get(), col("suppliers").get()]);
  const brands = [...new Set(prods.docs.map((d) => d.data().brand as string | null).filter((b): b is string => !!b))].sort().map((name, i) => ({ id: i + 1, name }));
  return {
    categories: cats.docs.map((d) => d.data()).sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0)),
    brands,
    suppliers: sups.docs.map((d) => d.data()),
  };
});
