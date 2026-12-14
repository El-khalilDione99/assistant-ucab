import { readPhoto } from "@/lib/photos";

type Ctx = RouteContext<"/api/photos/[id]">;

/** Affiche une photo ajoutée par l'administration (visible par tous les visiteurs). */
export async function GET(_request: Request, ctx: Ctx) {
  const id = Number((await ctx.params).id);
  const photo = Number.isInteger(id) ? await readPhoto(id) : null;
  if (!photo) return new Response("Photo introuvable", { status: 404 });
  return new Response(new Uint8Array(photo.data), {
    headers: {
      "Content-Type": photo.type,
      "Cache-Control": "public, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
