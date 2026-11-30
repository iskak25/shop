import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getPublicProducts } from "@/server/catalog";
import { ProductView } from "./ProductView";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const p = (await getPublicProducts()).find((x) => x.slug === slug);
  return p ? { title: p.name, description: p.description, openGraph: { title: p.name, description: p.description, type: "website", images: p.images[0] ? [p.images[0].src] : undefined } } : {};
}

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const p = (await getPublicProducts()).find((x) => x.slug === slug);
  if (!p) notFound();
  const ld = {
    "@context": "https://schema.org", "@type": "Product", name: p.name, description: p.description, image: p.images.map((i) => i.src),
    offers: { "@type": "Offer", priceCurrency: "KGS", price: p.price, availability: p.stock === "out" ? "https://schema.org/OutOfStock" : "https://schema.org/InStock" },
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
      <ProductView product={p} />
    </>
  );
}
