"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseAuth } from "@/lib/supabase/authClient";

type InventoryItem = {
  id: string;
  sku: string | null;
  name: string;
  description: string | null;
  unit: string;
  current_stock: number;
  minimum_stock: number;
  is_active: boolean;
};

type InventoryMovement = {
  id: string;
  movement_type: "entry" | "exit" | "adjustment";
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

type InventoryResponse = {
  active_platform?: {
    platform_name: string;
    role: "super_admin" | "platform_admin" | "platform_user";
  };
  active_project?: {
    id: string;
    name: string;
    slug: string;
  };
  permissions?: {
    can_manage: boolean;
  };
  summary?: {
    total_items: number;
    total_units: number;
    low_stock_items: number;
    out_of_stock_items: number;
  };
  items?: InventoryItem[];
  recent_movements?: InventoryMovement[];
  error?: string;
};

type MovementType = "entry" | "exit" | "adjustment";

const movementLabels: Record<MovementType, string> = {
  entry: "Entrada",
  exit: "Salida",
  adjustment: "Ajuste",
};

function formatNumber(value: number) {
  return new Intl.NumberFormat("es-CL", {
    maximumFractionDigits: 3,
  }).format(value);
}

function formatMovement(value: number) {
  const prefix = value > 0 ? "+" : "";
  return `${prefix}${formatNumber(value === 0 ? 0 : value)}`;
}

function formatDate(value: string) {
  if (!value) return "Sin fecha";
  return new Intl.DateTimeFormat("es-CL", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(value));
}

export default function InventoryPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [savingItem, setSavingItem] = useState(false);
  const [savingMovement, setSavingMovement] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [canManage, setCanManage] = useState(false);
  const [platformName, setPlatformName] = useState("");
  const [projectName, setProjectName] = useState("");
  const [roleLabel, setRoleLabel] = useState("");
  const [summary, setSummary] = useState({
    total_items: 0,
    total_units: 0,
    low_stock_items: 0,
    out_of_stock_items: 0,
  });
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [recentMovements, setRecentMovements] = useState<InventoryMovement[]>([]);

  const [itemName, setItemName] = useState("");
  const [itemSku, setItemSku] = useState("");
  const [itemDescription, setItemDescription] = useState("");
  const [itemUnit, setItemUnit] = useState("unidad");
  const [itemStock, setItemStock] = useState("0");
  const [itemMinimum, setItemMinimum] = useState("0");

  const [selectedItemId, setSelectedItemId] = useState("");
  const [movementType, setMovementType] = useState<MovementType>("entry");
  const [movementQuantity, setMovementQuantity] = useState("");
  const [movementNote, setMovementNote] = useState("");
  const [movementReference, setMovementReference] = useState("");

  async function getToken() {
    const { data } = await supabaseAuth.auth.getSession();
    const token = data.session?.access_token;
    if (!token) {
      router.replace("/login");
      return null;
    }
    return token;
  }

  async function loadInventory() {
    setLoading(true);
    setError("");

    const token = await getToken();
    if (!token) return;

    const res = await fetch("/api/inventory", {
      headers: { Authorization: `Bearer ${token}` },
    });
    const json = (await res.json().catch(() => ({}))) as InventoryResponse;

    if (!res.ok) {
      setError(json.error || "No se pudo cargar el inventario.");
      if ((json.error || "").includes("no tiene acceso")) {
        setLoading(false);
        router.replace("/dashboard");
        return;
      }
      if ((json.error || "").includes("proyecto activo")) {
        setLoading(false);
        return;
      }
      setLoading(false);
      return;
    }

    setCanManage(Boolean(json.permissions?.can_manage));
    setPlatformName(json.active_platform?.platform_name || "");
    setProjectName(json.active_project?.name || "");
    setRoleLabel(json.active_platform?.role || "");
    setSummary(
      json.summary || {
        total_items: 0,
        total_units: 0,
        low_stock_items: 0,
        out_of_stock_items: 0,
      }
    );
    const nextItems = Array.isArray(json.items) ? json.items : [];
    setItems(nextItems);
    setRecentMovements(Array.isArray(json.recent_movements) ? json.recent_movements : []);
    setSelectedItemId((current) => current || nextItems[0]?.id || "");
    setLoading(false);
  }

  useEffect(() => {
    void loadInventory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function createItem(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");

    const token = await getToken();
    if (!token) return;

    setSavingItem(true);
    try {
      const res = await fetch("/api/inventory/items", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: itemName.trim(),
          sku: itemSku.trim(),
          description: itemDescription.trim(),
          unit: itemUnit.trim(),
          current_stock: itemStock.trim(),
          minimum_stock: itemMinimum.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(json.error || "No se pudo crear el producto.");
        return;
      }

      setItemName("");
      setItemSku("");
      setItemDescription("");
      setItemUnit("unidad");
      setItemStock("0");
      setItemMinimum("0");
      setMessage("Producto creado.");
      await loadInventory();
    } finally {
      setSavingItem(false);
    }
  }

  async function submitMovement(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");

    const token = await getToken();
    if (!token) return;

    setSavingMovement(true);
    try {
      const res = await fetch("/api/inventory/movements", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          item_id: selectedItemId,
          movement_type: movementType,
          quantity: movementQuantity.trim(),
          note: movementNote.trim(),
          reference: movementReference.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(json.error || "No se pudo registrar el movimiento.");
        return;
      }

      setMovementQuantity("");
      setMovementNote("");
      setMovementReference("");
      setMessage("Movimiento registrado.");
      await loadInventory();
    } finally {
      setSavingMovement(false);
    }
  }

  if (loading) {
    return (
      <main className="flex min-h-[60vh] items-center justify-center">
        <div className="card-surface rounded-[28px] px-6 py-5 text-sm text-[var(--muted)]">Cargando inventario...</div>
      </main>
    );
  }

  return (
    <main className="grid gap-6">
      <section className="grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
        <article className="card-surface rounded-[30px] p-6 sm:p-8">
          <div className="text-[11px] uppercase tracking-[0.24em] text-[var(--muted)]">Inventario</div>
          <h1 className="mt-3 font-mono text-4xl leading-none tracking-[-0.06em]">Stock base de la operación.</h1>
          <p className="mt-4 text-sm leading-7 text-[var(--muted)]">
            Controla productos, stock actual y movimientos de entrada, salida o ajuste para la plataforma activa.
          </p>
          <div className="mt-5 rounded-[20px] border border-[var(--border)] bg-white/82 px-4 py-3 text-sm">
            {platformName
              ? `${platformName}${projectName ? ` · ${projectName}` : ""} · ${roleLabel || "acceso"}`
              : "Sin plataforma activa"}
          </div>
          {error ? <p className="mt-5 text-sm leading-6 text-[var(--danger)]">{error}</p> : null}
          {message ? <p className="mt-5 text-sm leading-6 text-[var(--accent-strong)]">{message}</p> : null}
        </article>

        <section className="grid gap-4 sm:grid-cols-2">
          <article className="card-surface rounded-[24px] p-5">
            <div className="text-[11px] uppercase tracking-[0.2em] text-[var(--muted)]">Productos</div>
            <div className="mt-3 text-3xl font-semibold">{summary.total_items}</div>
          </article>
          <article className="card-surface rounded-[24px] p-5">
            <div className="text-[11px] uppercase tracking-[0.2em] text-[var(--muted)]">Unidades</div>
            <div className="mt-3 text-3xl font-semibold">{formatNumber(summary.total_units)}</div>
          </article>
          <article className="card-surface rounded-[24px] p-5">
            <div className="text-[11px] uppercase tracking-[0.2em] text-[var(--muted)]">Stock bajo</div>
            <div className="mt-3 text-3xl font-semibold">{summary.low_stock_items}</div>
          </article>
          <article className="card-surface rounded-[24px] p-5">
            <div className="text-[11px] uppercase tracking-[0.2em] text-[var(--muted)]">Sin stock</div>
            <div className="mt-3 text-3xl font-semibold">{summary.out_of_stock_items}</div>
          </article>
        </section>
      </section>

      {!projectName ? (
        <section className="card-surface rounded-[30px] p-6 sm:p-8">
          <div className="text-[11px] uppercase tracking-[0.24em] text-[var(--muted)]">Proyecto pendiente</div>
          <h2 className="mt-3 text-2xl font-semibold">Selecciona un proyecto antes de usar inventario.</h2>
          <p className="mt-3 max-w-2xl text-sm leading-7 text-[var(--muted)]">
            El inventario ahora vive dentro del proyecto activo. Primero crea o selecciona un proyecto y luego vuelve
            aquí para continuar.
          </p>
          <button
            type="button"
            onClick={() => router.replace("/projects")}
            className="mt-5 inline-flex min-h-11 items-center justify-center rounded-full bg-[var(--foreground)] px-5 text-sm font-semibold text-white"
          >
            Ir a proyectos
          </button>
        </section>
      ) : null}

      {projectName ? <section className="grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
        <article className="card-surface rounded-[30px] p-6 sm:p-8">
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-[11px] uppercase tracking-[0.24em] text-[var(--muted)]">Productos</div>
              <h2 className="mt-2 text-2xl font-semibold">Catálogo activo</h2>
            </div>
            <div className="rounded-full border border-[var(--border)] bg-white/75 px-4 py-2 text-sm text-[var(--muted)]">
              {items.length} registros
            </div>
          </div>

          {items.length === 0 ? (
            <div className="mt-5 rounded-[20px] border border-dashed border-[var(--border)] bg-white/60 px-4 py-6 text-sm text-[var(--muted)]">
              Aún no hay productos. Crea el primero para empezar a mover stock.
            </div>
          ) : (
            <div className="mt-5 overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="text-[11px] uppercase tracking-[0.18em] text-[var(--muted)]">
                  <tr>
                    <th className="pb-3 pr-4">Producto</th>
                    <th className="pb-3 pr-4">SKU</th>
                    <th className="pb-3 pr-4">Stock</th>
                    <th className="pb-3 pr-4">Mínimo</th>
                    <th className="pb-3">Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => {
                    const isLow = item.minimum_stock > 0 && item.current_stock <= item.minimum_stock;
                    const isOut = item.current_stock <= 0;
                    return (
                      <tr key={item.id} className="border-t border-[var(--border)]">
                        <td className="py-4 pr-4 align-top">
                          <div className="font-medium">{item.name}</div>
                          {item.description ? (
                            <div className="mt-1 max-w-sm text-xs leading-5 text-[var(--muted)]">{item.description}</div>
                          ) : null}
                        </td>
                        <td className="py-4 pr-4 align-top text-[var(--muted)]">{item.sku || "Sin SKU"}</td>
                        <td className="py-4 pr-4 align-top">
                          {formatNumber(item.current_stock)} {item.unit}
                        </td>
                        <td className="py-4 pr-4 align-top">
                          {formatNumber(item.minimum_stock)} {item.unit}
                        </td>
                        <td className="py-4 align-top">
                          <span
                            className={`inline-flex rounded-full px-3 py-1 text-xs font-medium ${
                              isOut
                                ? "bg-[rgba(180,68,43,0.12)] text-[var(--danger)]"
                                : isLow
                                  ? "bg-[rgba(203,138,57,0.14)] text-[var(--accent-strong)]"
                                  : "bg-[rgba(69,110,89,0.12)] text-[rgb(69,110,89)]"
                            }`}
                          >
                            {isOut ? "Sin stock" : isLow ? "Bajo mínimo" : "OK"}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </article>

        <div className="grid gap-6">
          <form onSubmit={createItem} className="card-surface rounded-[30px] p-6 sm:p-8">
            <div className="text-[11px] uppercase tracking-[0.24em] text-[var(--muted)]">Nuevo producto</div>
            <div className="mt-5 grid gap-4">
              <input
                value={itemName}
                onChange={(event) => setItemName(event.target.value)}
                placeholder="Nombre del producto"
                disabled={!canManage || savingItem}
                className="min-h-12 rounded-[18px] border border-[var(--border)] bg-white px-4 text-sm"
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <input
                  value={itemSku}
                  onChange={(event) => setItemSku(event.target.value)}
                  placeholder="SKU interno"
                  disabled={!canManage || savingItem}
                  className="min-h-12 rounded-[18px] border border-[var(--border)] bg-white px-4 text-sm"
                />
                <input
                  value={itemUnit}
                  onChange={(event) => setItemUnit(event.target.value)}
                  placeholder="unidad, caja, kg..."
                  disabled={!canManage || savingItem}
                  className="min-h-12 rounded-[18px] border border-[var(--border)] bg-white px-4 text-sm"
                />
              </div>
              <textarea
                value={itemDescription}
                onChange={(event) => setItemDescription(event.target.value)}
                placeholder="Descripción corta o detalle operativo"
                disabled={!canManage || savingItem}
                className="min-h-24 rounded-[18px] border border-[var(--border)] bg-white px-4 py-3 text-sm"
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <input
                  value={itemStock}
                  onChange={(event) => setItemStock(event.target.value)}
                  placeholder="Stock inicial"
                  disabled={!canManage || savingItem}
                  className="min-h-12 rounded-[18px] border border-[var(--border)] bg-white px-4 text-sm"
                />
                <input
                  value={itemMinimum}
                  onChange={(event) => setItemMinimum(event.target.value)}
                  placeholder="Stock mínimo"
                  disabled={!canManage || savingItem}
                  className="min-h-12 rounded-[18px] border border-[var(--border)] bg-white px-4 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={!canManage || savingItem}
                className="inline-flex min-h-12 items-center justify-center rounded-full bg-[var(--foreground)] px-5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-55"
              >
                {savingItem ? "Guardando..." : "Crear producto"}
              </button>
              {!canManage ? (
                <p className="text-sm text-[var(--muted)]">Tu rol actual puede ver inventario, pero no crear productos.</p>
              ) : null}
            </div>
          </form>

          <form onSubmit={submitMovement} className="card-surface rounded-[30px] p-6 sm:p-8">
            <div className="text-[11px] uppercase tracking-[0.24em] text-[var(--muted)]">Movimiento</div>
            <div className="mt-5 grid gap-4">
              <select
                value={selectedItemId}
                onChange={(event) => setSelectedItemId(event.target.value)}
                disabled={!canManage || savingMovement || items.length === 0}
                className="min-h-12 rounded-[18px] border border-[var(--border)] bg-white px-4 text-sm"
              >
                <option value="">Selecciona un producto</option>
                {items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} · {formatNumber(item.current_stock)} {item.unit}
                  </option>
                ))}
              </select>
              <div className="grid gap-4 sm:grid-cols-2">
                <select
                  value={movementType}
                  onChange={(event) => setMovementType(event.target.value as MovementType)}
                  disabled={!canManage || savingMovement}
                  className="min-h-12 rounded-[18px] border border-[var(--border)] bg-white px-4 text-sm"
                >
                  <option value="entry">Entrada</option>
                  <option value="exit">Salida</option>
                  <option value="adjustment">Ajuste</option>
                </select>
                <input
                  value={movementQuantity}
                  onChange={(event) => setMovementQuantity(event.target.value)}
                  placeholder={movementType === "adjustment" ? "Ej: -2 o 3.5" : "Cantidad"}
                  disabled={!canManage || savingMovement}
                  className="min-h-12 rounded-[18px] border border-[var(--border)] bg-white px-4 text-sm"
                />
              </div>
              <input
                value={movementReference}
                onChange={(event) => setMovementReference(event.target.value)}
                placeholder="Referencia opcional: OC-102, merma, conteo..."
                disabled={!canManage || savingMovement}
                className="min-h-12 rounded-[18px] border border-[var(--border)] bg-white px-4 text-sm"
              />
              <textarea
                value={movementNote}
                onChange={(event) => setMovementNote(event.target.value)}
                placeholder="Nota operativa"
                disabled={!canManage || savingMovement}
                className="min-h-24 rounded-[18px] border border-[var(--border)] bg-white px-4 py-3 text-sm"
              />
              <button
                type="submit"
                disabled={!canManage || savingMovement || items.length === 0}
                className="inline-flex min-h-12 items-center justify-center rounded-full bg-[linear-gradient(180deg,var(--accent),var(--accent-strong))] px-5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-55"
              >
                {savingMovement ? "Registrando..." : "Registrar movimiento"}
              </button>
            </div>
          </form>
        </div>
      </section> : null}

      {projectName ? <section className="card-surface rounded-[30px] p-6 sm:p-8">
        <div className="text-[11px] uppercase tracking-[0.24em] text-[var(--muted)]">Movimientos recientes</div>
        {recentMovements.length === 0 ? (
          <div className="mt-5 rounded-[20px] border border-dashed border-[var(--border)] bg-white/60 px-4 py-6 text-sm text-[var(--muted)]">
            Cuando registres entradas, salidas o ajustes aparecerán aquí.
          </div>
        ) : (
          <div className="mt-5 grid gap-3">
            {recentMovements.map((movement) => (
              <article
                key={movement.id}
                className="rounded-[22px] border border-[var(--border)] bg-white/82 px-4 py-4"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="font-medium">
                      {movement.item.name} · {movementLabels[movement.movement_type]}
                    </div>
                    <div className="mt-1 text-sm text-[var(--muted)]">
                      {movement.item.sku ? `${movement.item.sku} · ` : ""}
                      {formatDate(movement.created_at)}
                    </div>
                    {movement.note ? <div className="mt-2 text-sm leading-6">{movement.note}</div> : null}
                  </div>
                  <div className="text-right">
                    <div className="text-lg font-semibold">{formatMovement(movement.quantity_delta)}</div>
                    <div className="mt-1 text-sm text-[var(--muted)]">
                      {formatNumber(movement.previous_stock)} → {formatNumber(movement.new_stock)} {movement.item.unit}
                    </div>
                    {movement.reference ? (
                      <div className="mt-1 text-xs uppercase tracking-[0.16em] text-[var(--muted)]">
                        {movement.reference}
                      </div>
                    ) : null}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section> : null}
    </main>
  );
}
