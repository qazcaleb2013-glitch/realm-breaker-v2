import { publicUser, readSessionUser } from "@/lib/auth";

export async function GET() {
  const user = await readSessionUser();
  return Response.json({ user: user ? publicUser(user) : null });
}
