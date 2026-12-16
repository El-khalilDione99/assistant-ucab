import { requireAdmin } from "@/lib/auth";
import { deletePhoto, updatePhoto } from "@/lib/photos";

type Ctx = RouteContext<"/api/admin/photos/[id]">;

/** Change la description ou les mots-clés. */
export async function PATCH(request: Request, ctx: Ctx) {
  const admin = await requireAdmin(request);
  if (admin instanceof Response) return admin;
  const { caption, keywords } = ((await request.json().catch(() => ({}))) ?? {}) as { caption?: unknown; keywords?: unknown };
  await updatePhoto(Number((await ctx.params).id), caption, keywords);
  return new Response(null, { status: 204 });
}

export async function DELETE(request: Request, ctx: Ctx) {
  const admin = await requireAdmin(request);
  if (admin instanceof Response) return admin;
  const ok = await deletePhoto(Number((await ctx.params).id));
  return ok ? new Response(null, { status: 204 }) : Response.json({ error: "introuvable" }, { status: 404 });
}
