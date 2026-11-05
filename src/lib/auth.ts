import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import type { Role, User } from "@/lib/domain";
import { viewDb } from "@/lib/store";

type Gate =
  | { error: NextResponse; id: null; user: null }
  | { error: null; id: string; user: User };

const COOKIE = "kb_session";

export async function readSessionUser(): Promise<User | null> {
  const jar = await cookies();
  const id = jar.get(COOKIE)?.value;
  if (!id) return null;
  return viewDb((db) => db.users.find((user) => user.id === id) ?? null);
}

export async function requireRole(role: Role) {
  const user = await readSessionUser();
  if (!user) {
    return {
      user: null,
      error: NextResponse.json({ error: "請先登入" }, { status: 401 }),
    };
  }
  if (user.role !== role) {
    return {
      user: null,
      error: NextResponse.json({ error: "沒有權限" }, { status: 403 }),
    };
  }
  return { user, error: null };
}

export async function requireStudent(): Promise<Gate> {
  const gate = await requireRole("student");
  if (gate.error || !gate.user?.studentId) {
    return {
      error:
        gate.error ??
        NextResponse.json({ error: "找不到學員" }, { status: 403 }),
      id: null,
      user: null,
    };
  }
  return { error: null, id: gate.user.studentId, user: gate.user };
}

export async function requireCoach(): Promise<Gate> {
  const gate = await requireRole("coach");
  if (gate.error || !gate.user?.coachId) {
    return {
      error:
        gate.error ??
        NextResponse.json({ error: "找不到教練" }, { status: 403 }),
      id: null,
      user: null,
    };
  }
  return { error: null, id: gate.user.coachId, user: gate.user };
}

export async function setSessionCookie(userId: string) {
  const jar = await cookies();
  jar.set(COOKIE, userId, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 14,
  });
}

export async function clearSessionCookie() {
  const jar = await cookies();
  jar.delete(COOKIE);
}

export function publicUser(user: User) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
  };
}
