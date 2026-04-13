import { NextResponse } from "next/server";
import { createInventoryItem, getInventoryAccess } from "@/lib/server/inventory";
import { requireAuthUser } from "@/lib/server/requireAuthUser";

function toNumber(value: unknown) {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value.trim()) return Number(value);
  return Number.NaN;
}

export async function POST(req: Request) {
  try {
    const { user } = await requireAuthUser(req);
    const access = await getInventoryAccess(user.id);

    if (!access.canManage) {
      return NextResponse.json({ error: "No tienes permisos para crear productos." }, { status: 403 });
    }

    const body = (await req.json().catch(() => ({}))) as {
      sku?: unknown;
      name?: unknown;
      description?: unknown;
      unit?: unknown;
      current_stock?: unknown;
      minimum_stock?: unknown;
    };

    const name = typeof body.name === "string" ? body.name.trim() : "";
    const sku = typeof body.sku === "string" ? body.sku.trim() : "";
    const description = typeof body.description === "string" ? body.description.trim() : "";
    const unit = typeof body.unit === "string" ? body.unit.trim() : "";
    const currentStock = toNumber(body.current_stock);
    const minimumStock = toNumber(body.minimum_stock);

    if (!name) {
      return NextResponse.json({ error: "El nombre del producto es requerido." }, { status: 400 });
    }

    if (!Number.isFinite(currentStock) || currentStock < 0) {
      return NextResponse.json({ error: "El stock inicial debe ser un número mayor o igual a cero." }, { status: 400 });
    }

    if (!Number.isFinite(minimumStock) || minimumStock < 0) {
      return NextResponse.json({ error: "El stock mínimo debe ser un número mayor o igual a cero." }, { status: 400 });
    }

    const item = await createInventoryItem(user.id, {
      sku,
      name,
      description,
      unit,
      current_stock: currentStock,
      minimum_stock: minimumStock,
    });

    return NextResponse.json({ item });
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo crear el producto.";
    const status = message.includes("no tiene acceso") ? 403 : message.includes("proyecto activo") ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
