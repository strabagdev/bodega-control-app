import { NextResponse } from "next/server";
import { getInventoryAccess, recordInventoryMovement, type InventoryMovementType } from "@/lib/server/inventory";
import { requireAuthUser } from "@/lib/server/requireAuthUser";

function isMovementType(value: string): value is InventoryMovementType {
  return value === "entry" || value === "exit" || value === "adjustment";
}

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
      return NextResponse.json({ error: "No tienes permisos para registrar movimientos." }, { status: 403 });
    }

    const body = (await req.json().catch(() => ({}))) as {
      item_id?: unknown;
      movement_type?: unknown;
      quantity?: unknown;
      note?: unknown;
      reference?: unknown;
    };

    const itemId = typeof body.item_id === "string" ? body.item_id.trim() : "";
    const movementType = typeof body.movement_type === "string" ? body.movement_type.trim() : "";
    const quantity = toNumber(body.quantity);
    const note = typeof body.note === "string" ? body.note.trim() : "";
    const reference = typeof body.reference === "string" ? body.reference.trim() : "";

    if (!itemId) {
      return NextResponse.json({ error: "Selecciona un producto para registrar el movimiento." }, { status: 400 });
    }

    if (!isMovementType(movementType)) {
      return NextResponse.json({ error: "Tipo de movimiento inválido." }, { status: 400 });
    }

    if (!Number.isFinite(quantity) || quantity === 0) {
      return NextResponse.json({ error: "La cantidad debe ser un número distinto de cero." }, { status: 400 });
    }

    if ((movementType === "entry" || movementType === "exit") && quantity < 0) {
      return NextResponse.json(
        { error: "Entradas y salidas deben registrarse con cantidades positivas." },
        { status: 400 }
      );
    }

    const result = await recordInventoryMovement(user.id, {
      itemId,
      movementType,
      quantity,
      note,
      reference,
    });

    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo registrar el movimiento.";
    const status = message.includes("no tiene acceso") ? 403 : message.includes("proyecto activo") ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
