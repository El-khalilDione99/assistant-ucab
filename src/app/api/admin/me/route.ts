import { requireAdmin } from "@/lib/auth";
import { TEMPORARY_STORAGE } from "@/lib/db";

export async function GET(request: Request) {
  const admin = await requireAdmin(request);
  return admin instanceof Response ? admin : Response.json({ ...admin, temporaryStorage: TEMPORARY_STORAGE });
}
