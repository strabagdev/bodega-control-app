"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseAuth } from "@/lib/supabase/authClient";

type BootstrapResponse = {
  access?: {
    active_membership?: {
      platform_name: string;
      platform_slug: string;
      role: "super_admin" | "platform_admin" | "platform_user";
    } | null;
    active_project?: {
      id: string;
      name: string;
      slug: string;
    } | null;
    memberships?: Array<{ membership_id: string }>;
  };
  settings?: {
    platform_name?: string | null;
  };
  profile?: {
    full_name?: string | null;
    email?: string | null;
  };
};

type InventoryResponse = {
  summary?: {
    total_items: number;
    total_units: number;
    low_stock_items: number;
    out_of_stock_items: number;
  };
};

export default function DashboardPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [bootstrap, setBootstrap] = useState<BootstrapResponse | null>(null);
  const [inventorySummary, setInventorySummary] = useState({
    total_items: 0,
    total_units: 0,
    low_stock_items: 0,
    out_of_stock_items: 0,
  });

  useEffect(() => {
    void (async () => {
      const { data } = await supabaseAuth.auth.getSession();
      const token = data.session?.access_token;
      if (!token) {
        router.replace("/login");
        return;
      }

      const [bootstrapRes, inventoryRes] = await Promise.all([
        fetch("/api/app/bootstrap", {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch("/api/inventory", {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);

      const bootstrapJson = (await bootstrapRes.json().catch(() => ({}))) as BootstrapResponse & { error?: string };
      const inventoryJson = (await inventoryRes.json().catch(() => ({}))) as InventoryResponse & { error?: string };

      if (!bootstrapRes.ok) {
        setError(bootstrapJson.error || "No se pudo cargar el dashboard.");
        setLoading(false);
        return;
      }

      if (!bootstrapJson.access?.active_membership) {
        router.replace("/select-platform");
        return;
      }

      if (bootstrapJson.access.active_membership.role === "super_admin") {
        router.replace("/super-admin");
        return;
      }

      setBootstrap(bootstrapJson);
      if (inventoryRes.ok && inventoryJson.summary) {
        setInventorySummary(inventoryJson.summary);
      }
      setLoading(false);
    })();
  }, [router]);

  if (loading) {
    return (
      <main className="flex min-h-[60vh] items-center justify-center">
        <div className="card-surface rounded-[28px] px-6 py-5 text-sm text-[var(--muted)]">Cargando dashboard...</div>
      </main>
    );
  }

  const currentRole = bootstrap?.access?.active_membership?.role || "platform_user";
  const canManageProjects = currentRole === "platform_admin";
  const roleLabel =
    currentRole === "platform_admin" ? "Admin de plataforma" : currentRole === "platform_user" ? "Usuario" : currentRole;

  return (
    <main className="grid gap-4">
      <section className="card-surface rounded-[28px] p-6 sm:p-8">
        <div className="text-[11px] uppercase tracking-[0.24em] text-[var(--muted)]">Dashboard</div>
        <h1 className="mt-3 font-mono text-4xl leading-none tracking-[-0.06em]">
          {bootstrap?.access?.active_membership?.platform_name || "Plataforma"}
        </h1>
        <p className="mt-4 text-sm leading-7 text-[var(--muted)]">
          {bootstrap?.profile?.full_name || bootstrap?.profile?.email || "Usuario"} · {roleLabel}
        </p>
        <p className="mt-2 text-sm leading-7 text-[var(--muted)]">
          {bootstrap?.access?.active_project?.name
            ? `Proyecto activo: ${bootstrap.access.active_project.name}`
            : "Todavía no has seleccionado un proyecto activo."}
        </p>
        {error ? <p className="mt-4 text-sm text-[var(--danger)]">{error}</p> : null}
      </section>

      <section className="grid gap-4 md:grid-cols-4">
        <article className="card-surface rounded-[24px] p-5">
          <div className="text-[11px] uppercase tracking-[0.2em] text-[var(--muted)]">Plataforma</div>
          <div className="mt-3 text-lg font-semibold">
            {bootstrap?.access?.active_membership?.platform_name || "Sin nombre"}
          </div>
        </article>
        <article className="card-surface rounded-[24px] p-5">
          <div className="text-[11px] uppercase tracking-[0.2em] text-[var(--muted)]">Rol</div>
          <div className="mt-3 text-lg font-semibold">
            {bootstrap?.access?.active_membership?.role || "Sin acceso"}
          </div>
        </article>
        <article className="card-surface rounded-[24px] p-5">
          <div className="text-[11px] uppercase tracking-[0.2em] text-[var(--muted)]">Usuario</div>
          <div className="mt-3 text-lg font-semibold">
            {bootstrap?.profile?.full_name || bootstrap?.profile?.email || "Sin usuario"}
          </div>
        </article>
        <article className="card-surface rounded-[24px] p-5">
          <div className="text-[11px] uppercase tracking-[0.2em] text-[var(--muted)]">Proyecto</div>
          <div className="mt-3 text-lg font-semibold">
            {bootstrap?.access?.active_project?.name || "Sin proyecto activo"}
          </div>
        </article>
      </section>

      <section className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        <article className="card-surface rounded-[28px] p-6">
          <div className="text-[11px] uppercase tracking-[0.2em] text-[var(--muted)]">Opciones disponibles</div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {canManageProjects ? (
              <Link
                href="/projects"
                className="rounded-[20px] border border-[var(--border)] bg-white/82 px-4 py-4"
              >
                <div className="font-medium">Proyectos</div>
                <div className="mt-1 text-sm leading-6 text-[var(--muted)]">
                  Crear proyectos y asignar usuarios según acceso.
                </div>
              </Link>
            ) : null}
            <Link
              href="/inventory"
              className="rounded-[20px] border border-[var(--border)] bg-white/82 px-4 py-4"
            >
              <div className="font-medium">Inventario</div>
              <div className="mt-1 text-sm leading-6 text-[var(--muted)]">
                Revisar stock y registrar movimientos del proyecto asignado.
              </div>
            </Link>
            <Link
              href="/profile"
              className="rounded-[20px] border border-[var(--border)] bg-white/82 px-4 py-4"
            >
              <div className="font-medium">Perfil</div>
              <div className="mt-1 text-sm leading-6 text-[var(--muted)]">
                Actualizar tus datos básicos de acceso.
              </div>
            </Link>
          </div>
        </article>

        <article className="card-surface rounded-[28px] p-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-[11px] uppercase tracking-[0.2em] text-[var(--muted)]">Inventario</div>
              <div className="mt-2 text-2xl font-semibold">Pulso operativo</div>
            </div>
            <Link
              href="/inventory"
              className="inline-flex min-h-11 items-center justify-center rounded-full border border-[var(--border)] bg-white px-5 text-sm font-medium"
            >
              Abrir inventario
            </Link>
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <div className="rounded-[20px] border border-[var(--border)] bg-white/82 px-4 py-4">
              <div className="text-sm text-[var(--muted)]">Productos activos</div>
              <div className="mt-2 text-3xl font-semibold">{inventorySummary.total_items}</div>
            </div>
            <div className="rounded-[20px] border border-[var(--border)] bg-white/82 px-4 py-4">
              <div className="text-sm text-[var(--muted)]">Unidades en stock</div>
              <div className="mt-2 text-3xl font-semibold">{inventorySummary.total_units}</div>
            </div>
            <div className="rounded-[20px] border border-[var(--border)] bg-white/82 px-4 py-4">
              <div className="text-sm text-[var(--muted)]">Bajo mínimo</div>
              <div className="mt-2 text-3xl font-semibold">{inventorySummary.low_stock_items}</div>
            </div>
            <div className="rounded-[20px] border border-[var(--border)] bg-white/82 px-4 py-4">
              <div className="text-sm text-[var(--muted)]">Sin stock</div>
              <div className="mt-2 text-3xl font-semibold">{inventorySummary.out_of_stock_items}</div>
            </div>
          </div>
        </article>
      </section>
    </main>
  );
}
