import { NextResponse } from "next/server";
import { getInventorySnapshot } from "@/lib/server/inventory";
import { requireAuthUser } from "@/lib/server/requireAuthUser";

export async function GET(req: Request) {
  try {
    const { user } = await requireAuthUser(req);
    const snapshot = await getInventorySnapshot(user.id);

    return NextResponse.json({
      active_platform: snapshot.activeMembership,
      active_project: snapshot.activeProject,
      permissions: {
        can_manage: snapshot.canManage,
      },
      summary: snapshot.summary,
      items: snapshot.items,
      recent_movements: snapshot.recentMovements,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo cargar el inventario.";
    const status =
      message.includes("proyecto activo") ? 400 : message.includes("no tiene acceso") ? 403 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
