import { NextResponse } from "next/server";
import { createProject, getProjectAccess } from "@/lib/server/projects";
import { requireAuthUser } from "@/lib/server/requireAuthUser";

export async function GET(req: Request) {
  try {
    const { user } = await requireAuthUser(req);
    const access = await getProjectAccess(user.id);

    return NextResponse.json({
      active_platform: access.activeMembership,
      active_project: access.activeProject,
      projects: access.projects,
      can_manage_projects: access.canManageProjects,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudieron cargar los proyectos.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const { user } = await requireAuthUser(req);
    const body = (await req.json().catch(() => ({}))) as {
      name?: unknown;
      description?: unknown;
    };

    const name = typeof body.name === "string" ? body.name.trim() : "";
    const description = typeof body.description === "string" ? body.description.trim() : "";

    if (!name) {
      return NextResponse.json({ error: "El nombre del proyecto es requerido." }, { status: 400 });
    }

    const project = await createProject(user.id, {
      name,
      description,
    });

    return NextResponse.json({ project });
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo crear el proyecto.";
    const status = message.includes("permisos") ? 403 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
