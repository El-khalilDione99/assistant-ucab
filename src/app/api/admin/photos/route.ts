import { requireAdmin } from "@/lib/auth";
import { addPhoto, listPhotos } from "@/lib/photos";

export async function GET(request: Request) {
  const admin = await requireAdmin(request);
  if (admin instanceof Response) return admin;
  return Response.json({ photos: await listPhotos() });
}

/** Reçoit une photo et sa description. */
export async function POST(request: Request) {
  const admin = await requireAdmin(request);
  if (admin instanceof Response) return admin;
  const form = await request.formData().catch(() => null);
  const file = form?.get("photo");
  if (!(file instanceof File) || file.size === 0) return Response.json({ error: "Aucune photo reçue." }, { status: 400 });
  const result = await addPhoto(file, String(form?.get("description") || ""), String(form?.get("motscles") || ""));
  if (typeof result === "string") return Response.json({ error: result }, { status: 400 });
  return Response.json(result, { status: 201 });
}
