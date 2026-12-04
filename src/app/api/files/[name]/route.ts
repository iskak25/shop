import { FILE_RE, publicUrl } from "@/server/files";

// имена — случайные UUID, содержимое не меняется, поэтому кэшируем переадресацию надолго
export async function GET(_: Request, { params }: { params: Promise<{ name: string }> }) {
  const name = (await params).name;
  if (!FILE_RE.test(name)) return new Response("Not found", { status: 404 });
  return new Response(null, { status: 308, headers: { location: publicUrl(name), "cache-control": "public, max-age=31536000, immutable" } });
}
