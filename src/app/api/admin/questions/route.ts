import { requireAdmin } from "@/lib/auth";
import { unansweredQuestions } from "@/lib/stats";

export async function GET(request: Request) {
  const admin = await requireAdmin(request);
  if (admin instanceof Response) return admin;
  return Response.json(await unansweredQuestions());
}
