import { NextResponse } from "next/server";
import {
  assignUserToProject,
  getManageableProjectMembers,
  removeUserFromProject,
  updateProjectMembershipRole,
  type ProjectMembershipRole,
} from "@/lib/server/projects";
import { requireAuthUser } from "@/lib/server/requireAuthUser";

function isProjectRole(value: string): value is ProjectMembershipRole {
  return value === "project_admin" || value === "project_user";
}

export async function GET(req: Request) {
  try {
    const { user } = await requireAuthUser(req);
    const url = new URL(req.url);
    const projectId = url.searchParams.get("projectId")?.trim() || "";

    if (!projectId) {
      return NextResponse.json({ error: "projectId es requerido." }, { status: 400 });
    }

    const result = await getManageableProjectMembers(user.id, projectId);
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudieron cargar los miembros del proyecto.";
    const status = message.includes("permisos") ? 403 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function POST(req: Request) {
  try {
    const { user } = await requireAuthUser(req);
    const body = (await req.json().catch(() => ({}))) as {
      project_id?: unknown;
      user_id?: unknown;
      role?: unknown;
    };

    const projectId = typeof body.project_id === "string" ? body.project_id.trim() : "";
    const userId = typeof body.user_id === "string" ? body.user_id.trim() : "";
    const role = typeof body.role === "string" ? body.role.trim() : "";

    if (!projectId || !userId || !isProjectRole(role)) {
      return NextResponse.json({ error: "project_id, user_id y role válidos son requeridos." }, { status: 400 });
    }

    const result = await assignUserToProject(user.id, projectId, userId, role);
    return NextResponse.json({ membership: result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo asignar el usuario al proyecto.";
    const status =
      message.includes("permisos") || message.includes("Super admin") ? 403 : message.includes("plataforma") ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function PUT(req: Request) {
  try {
    const { user } = await requireAuthUser(req);
    const body = (await req.json().catch(() => ({}))) as {
      project_id?: unknown;
      user_id?: unknown;
      role?: unknown;
    };

    const projectId = typeof body.project_id === "string" ? body.project_id.trim() : "";
    const userId = typeof body.user_id === "string" ? body.user_id.trim() : "";
    const role = typeof body.role === "string" ? body.role.trim() : "";

    if (!projectId || !userId || !isProjectRole(role)) {
      return NextResponse.json({ error: "project_id, user_id y role válidos son requeridos." }, { status: 400 });
    }

    await updateProjectMembershipRole(user.id, projectId, userId, role);
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo actualizar el rol del proyecto.";
    const status = message.includes("permisos") ? 403 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function DELETE(req: Request) {
  try {
    const { user } = await requireAuthUser(req);
    const body = (await req.json().catch(() => ({}))) as {
      project_id?: unknown;
      user_id?: unknown;
    };

    const projectId = typeof body.project_id === "string" ? body.project_id.trim() : "";
    const userId = typeof body.user_id === "string" ? body.user_id.trim() : "";

    if (!projectId || !userId) {
      return NextResponse.json({ error: "project_id y user_id son requeridos." }, { status: 400 });
    }

    await removeUserFromProject(user.id, projectId, userId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo remover el acceso al proyecto.";
    const status = message.includes("permisos") ? 403 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
