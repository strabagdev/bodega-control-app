import { canManagePlatform } from "@/lib/server/platforms";
import { getProjectAccess } from "@/lib/server/projects";
import { createDataServerClient } from "@/lib/supabase/dataServer";

export type InventoryMovementType = "entry" | "exit" | "adjustment";

export type InventoryItem = {
  id: string;
  sku: string | null;
  name: string;
  description: string | null;
  unit: string;
  current_stock: number;
  minimum_stock: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type InventoryMovement = {
  id: string;
  movement_type: InventoryMovementType;
  quantity_delta: number;
  previous_stock: number;
  new_stock: number;
  note: string | null;
  reference: string | null;
  created_at: string;
  item: {
    id: string;
    name: string;
    sku: string | null;
    unit: string;
  };
};

function toNumber(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export async function getInventoryAccess(userId: string) {
  const projectAccess = await getProjectAccess(userId);
  if (projectAccess.activeMembership.role === "super_admin") {
    throw new Error("Super admin no tiene acceso al inventario.");
  }
  if (!projectAccess.activeProject) {
    throw new Error("No tienes un proyecto activo.");
  }
  if (!projectAccess.activeProjectMembership) {
    throw new Error("No tienes acceso al proyecto activo.");
  }

  return {
    activeMembership: projectAccess.activeMembership,
    activeProject: projectAccess.activeProject,
    canManage:
      projectAccess.activeProjectMembership.role === "project_admin" ||
      canManagePlatform(projectAccess.activeMembership.role),
  };
}

export async function getInventorySnapshot(userId: string) {
  const { activeMembership, activeProject, canManage } = await getInventoryAccess(userId);
  const db = createDataServerClient();

  const [itemsResult, movementsResult] = await Promise.all([
    db
      .from("inventory_items")
      .select("id, sku, name, description, unit, current_stock, minimum_stock, is_active, created_at, updated_at")
      .eq("project_id", activeProject.id)
      .eq("is_active", true)
      .order("name", { ascending: true }),
    db
      .from("inventory_movements")
      .select(
        "id, movement_type, quantity_delta, previous_stock, new_stock, note, reference, created_at, item:inventory_items(id, name, sku, unit)"
      )
      .eq("project_id", activeProject.id)
      .order("created_at", { ascending: false })
      .limit(8),
  ]);

  if (itemsResult.error) throw itemsResult.error;
  if (movementsResult.error) throw movementsResult.error;

  const items = ((itemsResult.data ?? []) as Array<Record<string, unknown>>).map((row) => ({
    id: String(row.id),
    sku: row.sku ? String(row.sku) : null,
    name: String(row.name ?? ""),
    description: row.description ? String(row.description) : null,
    unit: String(row.unit ?? "unidad"),
    current_stock: toNumber(row.current_stock),
    minimum_stock: toNumber(row.minimum_stock),
    is_active: Boolean(row.is_active),
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  })) satisfies InventoryItem[];

  const recentMovements = ((movementsResult.data ?? []) as Array<Record<string, unknown>>).map((row) => {
    const rawItem = Array.isArray(row.item) ? row.item[0] : row.item;

    return {
      id: String(row.id),
      movement_type: String(row.movement_type) as InventoryMovementType,
      quantity_delta: toNumber(row.quantity_delta),
      previous_stock: toNumber(row.previous_stock),
      new_stock: toNumber(row.new_stock),
      note: row.note ? String(row.note) : null,
      reference: row.reference ? String(row.reference) : null,
      created_at: String(row.created_at ?? ""),
      item: {
        id: rawItem && typeof rawItem === "object" && "id" in rawItem ? String(rawItem.id) : "",
        name: rawItem && typeof rawItem === "object" && "name" in rawItem ? String(rawItem.name) : "Producto",
        sku:
          rawItem && typeof rawItem === "object" && "sku" in rawItem && rawItem.sku
            ? String(rawItem.sku)
            : null,
        unit:
          rawItem && typeof rawItem === "object" && "unit" in rawItem ? String(rawItem.unit) : "unidad",
      },
    };
  }) satisfies InventoryMovement[];

  const totalUnits = items.reduce((sum, item) => sum + item.current_stock, 0);
  const lowStockItems = items.filter((item) => item.minimum_stock > 0 && item.current_stock <= item.minimum_stock).length;
  const outOfStockItems = items.filter((item) => item.current_stock <= 0).length;

  return {
    activeMembership,
    activeProject,
    canManage,
    summary: {
      total_items: items.length,
      total_units: totalUnits,
      low_stock_items: lowStockItems,
      out_of_stock_items: outOfStockItems,
    },
    items,
    recentMovements,
  };
}

type CreateInventoryItemInput = {
  sku?: string;
  name: string;
  description?: string;
  unit?: string;
  current_stock?: number;
  minimum_stock?: number;
};

export async function createInventoryItem(userId: string, input: CreateInventoryItemInput) {
  const { activeMembership, activeProject } = await getInventoryAccess(userId);
  const db = createDataServerClient();

  const { data, error } = await db
    .from("inventory_items")
    .insert({
      platform_id: activeMembership.platform_id,
      project_id: activeProject.id,
      sku: input.sku?.trim() ? input.sku.trim() : null,
      name: input.name.trim(),
      description: input.description?.trim() ? input.description.trim() : null,
      unit: input.unit?.trim() ? input.unit.trim() : "unidad",
      current_stock: input.current_stock ?? 0,
      minimum_stock: input.minimum_stock ?? 0,
      created_by: userId,
      updated_by: userId,
    })
    .select("id, sku, name, description, unit, current_stock, minimum_stock, is_active, created_at, updated_at")
    .single();

  if (error) throw error;

  return {
    id: String(data.id),
    sku: data.sku ? String(data.sku) : null,
    name: String(data.name),
    description: data.description ? String(data.description) : null,
    unit: String(data.unit),
    current_stock: toNumber(data.current_stock),
    minimum_stock: toNumber(data.minimum_stock),
    is_active: Boolean(data.is_active),
    created_at: String(data.created_at),
    updated_at: String(data.updated_at),
  } satisfies InventoryItem;
}

type RecordInventoryMovementInput = {
  itemId: string;
  movementType: InventoryMovementType;
  quantity: number;
  note?: string;
  reference?: string;
};

export async function recordInventoryMovement(userId: string, input: RecordInventoryMovementInput) {
  const { activeMembership, activeProject } = await getInventoryAccess(userId);
  const db = createDataServerClient();

  const movementResult = await db
    .rpc("record_inventory_movement", {
      p_platform_id: activeMembership.platform_id,
      p_project_id: activeProject.id,
      p_item_id: input.itemId,
      p_movement_type: input.movementType,
      p_quantity: input.quantity,
      p_note: input.note?.trim() ? input.note.trim() : null,
      p_reference: input.reference?.trim() ? input.reference.trim() : null,
      p_created_by: userId,
    })
    .single();

  if (movementResult.error) throw movementResult.error;
  const movementMeta = movementResult.data as { movement_id: string };

  const [itemResult, recentMovementResult] = await Promise.all([
    db
      .from("inventory_items")
      .select("id, sku, name, description, unit, current_stock, minimum_stock, is_active, created_at, updated_at")
      .eq("id", input.itemId)
      .eq("project_id", activeProject.id)
      .single(),
    db
      .from("inventory_movements")
      .select(
        "id, movement_type, quantity_delta, previous_stock, new_stock, note, reference, created_at, item:inventory_items(id, name, sku, unit)"
      )
      .eq("id", String(movementMeta.movement_id))
      .eq("project_id", activeProject.id)
      .single(),
  ]);

  if (itemResult.error) throw itemResult.error;
  if (recentMovementResult.error) throw recentMovementResult.error;

  const movementRow = recentMovementResult.data as Record<string, unknown>;
  const rawItem = Array.isArray(movementRow.item) ? movementRow.item[0] : movementRow.item;

  return {
    item: {
      id: String(itemResult.data.id),
      sku: itemResult.data.sku ? String(itemResult.data.sku) : null,
      name: String(itemResult.data.name),
      description: itemResult.data.description ? String(itemResult.data.description) : null,
      unit: String(itemResult.data.unit),
      current_stock: toNumber(itemResult.data.current_stock),
      minimum_stock: toNumber(itemResult.data.minimum_stock),
      is_active: Boolean(itemResult.data.is_active),
      created_at: String(itemResult.data.created_at),
      updated_at: String(itemResult.data.updated_at),
    } satisfies InventoryItem,
    movement: {
      id: String(movementRow.id),
      movement_type: String(movementRow.movement_type) as InventoryMovementType,
      quantity_delta: toNumber(movementRow.quantity_delta),
      previous_stock: toNumber(movementRow.previous_stock),
      new_stock: toNumber(movementRow.new_stock),
      note: movementRow.note ? String(movementRow.note) : null,
      reference: movementRow.reference ? String(movementRow.reference) : null,
      created_at: String(movementRow.created_at ?? ""),
      item: {
        id: rawItem && typeof rawItem === "object" && "id" in rawItem ? String(rawItem.id) : "",
        name: rawItem && typeof rawItem === "object" && "name" in rawItem ? String(rawItem.name) : "Producto",
        sku:
          rawItem && typeof rawItem === "object" && "sku" in rawItem && rawItem.sku
            ? String(rawItem.sku)
            : null,
        unit:
          rawItem && typeof rawItem === "object" && "unit" in rawItem ? String(rawItem.unit) : "unidad",
      },
    } satisfies InventoryMovement,
  };
}
