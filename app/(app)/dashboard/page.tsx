 "use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseAuth } from "@/lib/supabase/authClient";

type BootstrapResponse = {
  access?: {
    active_membership?: {
      platform_name: string;
      platform_slug: string;
      role: string;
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

export default function DashboardPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [bootstrap, setBootstrap] = useState<BootstrapResponse | null>(null);

  useEffect(() => {
    void (async () => {
      const { data } = await supabaseAuth.auth.getSession();
      const token = data.session?.access_token;
      if (!token) {
        router.replace("/login");
        return;
      }

      const res = await fetch("/api/app/bootstrap", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = (await res.json().catch(() => ({}))) as BootstrapResponse & { error?: string };
      if (!res.ok) {
        setError(json.error || "No se pudo cargar el dashboard.");
        setLoading(false);
        return;
      }

      if (!json.access?.active_membership) {
        router.replace("/select-platform");
        return;
      }

      setBootstrap(json);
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

  return (
    <main className="grid gap-4">
      <section className="card-surface rounded-[28px] p-6 sm:p-8">
        <div className="text-[11px] uppercase tracking-[0.24em] text-[var(--muted)]">Dashboard</div>
        <h1 className="mt-3 font-mono text-4xl leading-none tracking-[-0.06em]">
          {bootstrap?.access?.active_membership?.platform_name || "Plataforma"}
        </h1>
        <p className="mt-4 text-sm leading-7 text-[var(--muted)]">
          {bootstrap?.profile?.full_name || bootstrap?.profile?.email || "Usuario"} ·{" "}
          {bootstrap?.access?.active_membership?.role || "sin rol"}
        </p>
        {error ? <p className="mt-4 text-sm text-[var(--danger)]">{error}</p> : null}
      </section>

      <section className="grid gap-4 md:grid-cols-3">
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
      </section>
    </main>
  );
}
