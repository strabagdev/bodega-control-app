import { NextResponse } from "next/server";
import { setActiveProject } from "@/lib/server/projects";
import { requireAuthUser } from "@/lib/server/requireAuthUser";

export async function POST(req: Request) {
  try {
    const { user } = await requireAuthUser(req);
    const body = (await req.json().catch(() => ({}))) as { projectId?: unknown };
    const projectId = typeof body.projectId === "string" ? body.projectId.trim() : "";

    if (!projectId) {
      return NextResponse.json({ error: "projectId es requerido." }, { status: 400 });
    }

    const project = await setActiveProject(user.id, projectId);
    return NextResponse.json({ active_project: project });
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo activar el proyecto.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
