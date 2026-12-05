import { Reveal } from "@/components/glass";
import { CollectionHero, FeaturedProduct, UserProfilePanel, WishlistPanel, ProductCard } from "@/components/product";
import { heroCollection } from "@/lib/data";
import { getPublicProducts } from "@/server/catalog";

export const dynamic = "force-dynamic";

export default async function Home() {
  const all = await getPublicProducts();
  const available = all.filter((p) => p.stock !== "out");
  const products = available.length ? available : all; // пока остатки не заполнены, показываем весь каталог
  return (
    <div className="page">
      <div className="spatial">
        <div className="spatial__grid">
          <Reveal className="spatial__left" delay={0.1}>
            <FeaturedProduct slug="nabor-uakeen-5v1" />
          </Reveal>
          <Reveal className="spatial__center">
            <CollectionHero title={heroCollection.title} items={heroCollection.items} />
          </Reveal>
          <Reveal className="spatial__right" delay={0.2}>
            <UserProfilePanel />
            <WishlistPanel limit={3} />
          </Reveal>
        </div>
      </div>

      <div className="section-head" style={{ marginTop: 96 }}>
        <h2 className="display h2">Хиты продаж</h2>
      </div>
      <div className="carousel">
        {products.slice(0, 6).map((p) => (
          <ProductCard key={p.slug} product={p} />
        ))}
      </div>
    </div>
  );
}
