"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseAuth } from "@/lib/supabase/authClient";

type Membership = {
  membership_id: string;
  platform_id: string;
  platform_name: string;
  platform_slug: string;
  platform_description: string | null;
  platform_logo_url: string | null;
  role: "super_admin" | "platform_admin" | "platform_user";
};

type Member = {
  id: string;
  role: string;
  status: string;
  invited_email: string | null;
  email: string;
  full_name: string | null;
  user_id: string | null;
};

type Role = "super_admin" | "platform_admin" | "platform_user";

export default function SuperAdminPage() {
  const router = useRouter();
  const [activeMembership, setActiveMembership] = useState<Membership | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [currentUserId, setCurrentUserId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<Role>("platform_user");
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editRole, setEditRole] = useState<Role>("platform_user");

  async function getToken() {
    const { data } = await supabaseAuth.auth.getSession();
    const token = data.session?.access_token;
    if (!token) {
      router.replace("/login");
      return null;
    }
    return token;
  }

  async function load() {
    setLoading(true);
    setError("");

    const token = await getToken();
    if (!token) return;

    const [bootstrapRes, membersRes] = await Promise.all([
      fetch("/api/app/bootstrap", { headers: { Authorization: `Bearer ${token}` } }),
      fetch("/api/platform/members", { headers: { Authorization: `Bearer ${token}` } }),
    ]);

    const bootstrapJson = await bootstrapRes.json().catch(() => ({}));
    const membersJson = await membersRes.json().catch(() => ({}));

    if (!bootstrapRes.ok) {
      setError(bootstrapJson.error || "No se pudo cargar el estado actual.");
      setLoading(false);
      return;
    }

    if (!bootstrapJson.access?.active_membership || bootstrapJson.access.active_membership.role !== "super_admin") {
      router.replace("/dashboard");
      return;
    }

    setActiveMembership(bootstrapJson.access.active_membership as Membership);
    setCurrentUserId(typeof membersJson.current_user_id === "string" ? membersJson.current_user_id : "");
    setMembers(Array.isArray(membersJson.members) ? membersJson.members : []);
    setLoading(false);
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function inviteMember(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");

    const token = await getToken();
    if (!token) return;

    const res = await fetch("/api/platform/members", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        email: inviteEmail,
        role: inviteRole,
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(json.error || "No se pudo invitar al miembro.");
      return;
    }

    setInviteEmail("");
    setInviteRole("platform_user");
    setMessage(`Invitación/asignación enviada a ${json.invited?.email || "usuario"}.`);
    await load();
  }

  function startEditMember(member: Member) {
    if (!member.user_id) return;
    setEditingUserId(member.user_id);
    setEditRole(member.role as Role);
    setError("");
    setMessage("");
  }

  function cancelEditMember() {
    setEditingUserId(null);
    setEditRole("platform_user");
  }

  async function saveMemberRole(userId: string) {
    setError("");
    setMessage("");

    const token = await getToken();
    if (!token) return;

    const res = await fetch("/api/platform/members", {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        user_id: userId,
        role: editRole,
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(json.error || "No se pudo actualizar el rol.");
      return;
    }

    setEditingUserId(null);
    setMessage("Rol actualizado.");
    await load();
  }

  async function removeMember(userId: string, label: string) {
    const confirmed = window.confirm(`¿Quitar acceso a ${label} de esta plataforma?`);
    if (!confirmed) return;

    setError("");
    setMessage("");

    const token = await getToken();
    if (!token) return;

    const res = await fetch("/api/platform/members", {
      method: "DELETE",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        user_id: userId,
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(json.error || "No se pudo remover el acceso.");
      return;
    }

    setMessage("Acceso removido.");
    await load();
  }
  if (loading) {
    return (
      <main className="flex min-h-[60vh] items-center justify-center">
        <div className="card-surface rounded-[28px] px-6 py-5 text-sm text-[var(--muted)]">Cargando super admin...</div>
      </main>
    );
  }

  return (
    <main className="grid gap-6">
      <section className="grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
        <article className="card-surface rounded-[30px] p-6 sm:p-8">
          <div className="text-[11px] uppercase tracking-[0.24em] text-[var(--muted)]">Super admin</div>
          <h1 className="mt-3 font-mono text-4xl leading-none tracking-[-0.06em]">Opciones globales de la plataforma.</h1>
          <p className="mt-4 text-sm leading-7 text-[var(--muted)]">
            Aquí solo se resuelven temas globales: acceso a la plataforma, roles base y control administrativo.
            Los proyectos y el inventario no se administran desde esta vista.
          </p>
          {activeMembership ? (
            <div className="mt-5 rounded-[20px] border border-[var(--border)] bg-white/82 px-4 py-3 text-sm">
              Plataforma activa: <strong>{activeMembership.platform_name}</strong>
            </div>
          ) : null}
          {error ? <p className="mt-5 text-sm leading-6 text-[var(--danger)]">{error}</p> : null}
          {message ? <p className="mt-5 text-sm leading-6 text-[var(--accent-strong)]">{message}</p> : null}
        </article>

        <article className="card-surface rounded-[30px] p-6 sm:p-8">
          <div className="text-[11px] uppercase tracking-[0.24em] text-[var(--muted)]">Qué puedes hacer aquí</div>
          <div className="mt-4 grid gap-3">
            <div className="rounded-[18px] border border-[var(--border)] bg-white/82 px-4 py-3">
              <div className="font-medium">Invitar usuarios a la plataforma</div>
              <div className="mt-1 text-sm leading-6 text-[var(--muted)]">
                Dar acceso inicial y elegir si serán usuario, admin de plataforma o super admin.
              </div>
            </div>
            <div className="rounded-[18px] border border-[var(--border)] bg-white/82 px-4 py-3">
              <div className="font-medium">Editar roles globales</div>
              <div className="mt-1 text-sm leading-6 text-[var(--muted)]">
                Ajustar permisos base o remover acceso completo a la plataforma.
              </div>
            </div>
          </div>
        </article>
      </section>

      <section className="grid gap-6 lg:grid-cols-[0.95fr_1.05fr]">
        <article className="card-surface rounded-[30px] p-6 sm:p-8">
          <div className="text-[11px] uppercase tracking-[0.24em] text-[var(--muted)]">Resumen operativo</div>
          <div className="mt-4 space-y-3">
            <div className="rounded-[18px] border border-[var(--border)] bg-white/82 px-4 py-3">
              <div className="text-sm text-[var(--muted)]">Plataforma</div>
              <div className="font-medium">{activeMembership?.platform_name || "Sin plataforma activa"}</div>
            </div>
            <div className="rounded-[18px] border border-[var(--border)] bg-white/82 px-4 py-3">
              <div className="text-sm text-[var(--muted)]">Slug interno</div>
              <div className="font-medium">{activeMembership?.platform_slug || "Sin definir"}</div>
            </div>
            <div className="rounded-[18px] border border-[var(--border)] bg-white/82 px-4 py-3">
              <div className="text-sm text-[var(--muted)]">Miembros activos</div>
              <div className="font-medium">{members.length}</div>
            </div>
          </div>
        </article>

        <form onSubmit={inviteMember} className="card-surface rounded-[30px] p-6 sm:p-8">
          <div className="text-[11px] uppercase tracking-[0.24em] text-[var(--muted)]">Invitar miembro</div>
          <div className="mt-5 grid gap-4">
            <input
              value={inviteEmail}
              onChange={(event) => setInviteEmail(event.target.value)}
              placeholder="usuario@empresa.com"
              type="email"
              className="min-h-12 rounded-[18px] border border-[var(--border)] bg-white px-4 text-sm"
            />
            <select
              value={inviteRole}
              onChange={(event) => setInviteRole(event.target.value as Role)}
              className="min-h-12 rounded-[18px] border border-[var(--border)] bg-white px-4 text-sm"
            >
              <option value="platform_user">Usuario</option>
              <option value="platform_admin">Admin</option>
              <option value="super_admin">Super admin</option>
            </select>
            <button
              type="submit"
              className="inline-flex min-h-12 items-center justify-center rounded-full bg-[linear-gradient(180deg,var(--accent),var(--accent-strong))] px-5 text-sm font-semibold text-white"
            >
              Invitar o asignar
            </button>
          </div>
        </form>
      </section>

      <section className="grid gap-6">
        <article className="card-surface rounded-[30px] p-6 sm:p-8">
          <div className="text-[11px] uppercase tracking-[0.24em] text-[var(--muted)]">Miembros de la plataforma actual</div>
          <div className="mt-4 space-y-3">
            {members.map((member) => (
              <div key={member.id} className="rounded-[18px] border border-[var(--border)] bg-white/82 px-4 py-3">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div>
                    <div className="font-medium">{member.full_name || member.email}</div>
                    <div className="text-sm text-[var(--muted)]">
                      {member.email} · {member.status}
                    </div>
                  </div>

                  {member.user_id ? (
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                      {editingUserId === member.user_id ? (
                        <>
                          <select
                            value={editRole}
                            onChange={(event) => setEditRole(event.target.value as Role)}
                            className="min-h-10 rounded-[14px] border border-[var(--border)] bg-white px-3 text-sm"
                          >
                            <option value="platform_user">Usuario</option>
                            <option value="platform_admin">Admin</option>
                            <option value="super_admin">Super admin</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => void saveMemberRole(member.user_id!)}
                            className="inline-flex min-h-10 items-center justify-center rounded-full bg-[linear-gradient(180deg,var(--accent),var(--accent-strong))] px-4 text-sm font-semibold text-white"
                          >
                            Guardar
                          </button>
                          <button
                            type="button"
                            onClick={cancelEditMember}
                            className="inline-flex min-h-10 items-center justify-center rounded-full border border-[var(--border)] bg-white px-4 text-sm font-medium"
                          >
                            Cancelar
                          </button>
                        </>
                      ) : (
                        <>
                          <div className="rounded-full border border-[var(--border)] bg-white px-3 py-2 text-sm">
                            {member.role}
                          </div>
                          <button
                            type="button"
                            onClick={() => startEditMember(member)}
                            className="inline-flex min-h-10 items-center justify-center rounded-full border border-[var(--border)] bg-white px-4 text-sm font-medium"
                          >
                            Editar rol
                          </button>
                          <button
                            type="button"
                            onClick={() => void removeMember(member.user_id!, member.full_name || member.email)}
                            disabled={member.user_id === currentUserId}
                            className="inline-flex min-h-10 items-center justify-center rounded-full border border-[var(--border)] bg-white px-4 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            Quitar acceso
                          </button>
                        </>
                      )}
                    </div>
                  ) : (
                    <div className="rounded-full border border-[var(--border)] bg-white px-3 py-2 text-sm">
                      {member.role}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </article>
      </section>
    </main>
  );
}
