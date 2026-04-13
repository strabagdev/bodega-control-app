"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseAuth } from "@/lib/supabase/authClient";

type Project = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  is_active: boolean;
};

type ProjectMember = {
  membership_id: string;
  user_id: string;
  email: string;
  full_name: string | null;
  role: "project_admin" | "project_user";
  status: string;
};

type PlatformMember = {
  user_id: string;
  email: string;
  full_name: string | null;
  platform_role: string;
};

type ProjectsResponse = {
  active_platform?: {
    platform_name: string;
    role: "super_admin" | "platform_admin" | "platform_user";
  };
  active_project?: Project | null;
  projects?: Project[];
  can_manage_projects?: boolean;
  error?: string;
};

type ProjectMembersResponse = {
  project?: Project;
  projectMembers?: ProjectMember[];
  platformMembers?: PlatformMember[];
  error?: string;
};

export default function ProjectsPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [switchingId, setSwitchingId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [platformName, setPlatformName] = useState("");
  const [roleLabel, setRoleLabel] = useState("");
  const [activeProjectId, setActiveProjectId] = useState("");
  const [canManageProjects, setCanManageProjects] = useState(false);
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectName, setProjectName] = useState("");
  const [projectDescription, setProjectDescription] = useState("");
  const [projectMembers, setProjectMembers] = useState<ProjectMember[]>([]);
  const [platformMembers, setPlatformMembers] = useState<PlatformMember[]>([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [assigningMember, setAssigningMember] = useState(false);
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [memberRole, setMemberRole] = useState<"project_admin" | "project_user">("project_user");
  const [selectedPlatformUserId, setSelectedPlatformUserId] = useState("");

  async function getToken() {
    const { data } = await supabaseAuth.auth.getSession();
    const token = data.session?.access_token;
    if (!token) {
      router.replace("/login");
      return null;
    }
    return token;
  }

  async function loadProjects() {
    setLoading(true);
    setError("");

    const token = await getToken();
    if (!token) return;

    const res = await fetch("/api/projects", {
      headers: { Authorization: `Bearer ${token}` },
    });
    const json = (await res.json().catch(() => ({}))) as ProjectsResponse;

    if (!res.ok) {
      setError(json.error || "No se pudieron cargar los proyectos.");
      setLoading(false);
      return;
    }

    const nextProjects = Array.isArray(json.projects) ? json.projects : [];
    setProjects(nextProjects);
    setPlatformName(json.active_platform?.platform_name || "");
    setRoleLabel(json.active_platform?.role || "");
    setActiveProjectId(json.active_project?.id || "");
    setCanManageProjects(Boolean(json.can_manage_projects));
    setLoading(false);
  }

  async function loadProjectMembers(projectId: string) {
    if (!projectId || !canManageProjects) {
      setProjectMembers([]);
      setPlatformMembers([]);
      return;
    }

    setMembersLoading(true);
    const token = await getToken();
    if (!token) return;

    try {
      const res = await fetch(`/api/projects/members?projectId=${encodeURIComponent(projectId)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = (await res.json().catch(() => ({}))) as ProjectMembersResponse;

      if (!res.ok) {
        setError(json.error || "No se pudieron cargar los accesos del proyecto.");
        return;
      }

      setProjectMembers(Array.isArray(json.projectMembers) ? json.projectMembers : []);
      setPlatformMembers(Array.isArray(json.platformMembers) ? json.platformMembers : []);
    } finally {
      setMembersLoading(false);
    }
  }

  useEffect(() => {
    void loadProjects();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!activeProjectId || !canManageProjects) {
      setProjectMembers([]);
      setPlatformMembers([]);
      return;
    }

    void loadProjectMembers(activeProjectId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProjectId, canManageProjects]);

  useEffect(() => {
    if (!loading && !canManageProjects) {
      router.replace("/dashboard");
    }
  }, [canManageProjects, loading, router]);

  async function createNewProject(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");

    const token = await getToken();
    if (!token) return;

    setSaving(true);
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: projectName,
          description: projectDescription,
        }),
      });
      const json = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(json.error || "No se pudo crear el proyecto.");
        return;
      }

      setProjectName("");
      setProjectDescription("");
      setMessage(`Proyecto creado: ${json.project?.name || "Nuevo proyecto"}.`);
      await loadProjects();
      if (json.project?.id) {
        setActiveProjectId(String(json.project.id));
      }
    } finally {
      setSaving(false);
    }
  }

  async function chooseProject(projectId: string) {
    setError("");
    setMessage("");
    setSwitchingId(projectId);

    const token = await getToken();
    if (!token) return;

    try {
      const res = await fetch("/api/projects/active", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ projectId }),
      });
      const json = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(json.error || "No se pudo activar el proyecto.");
        return;
      }

      router.replace("/dashboard");
    } finally {
      setSwitchingId("");
    }
  }

  async function assignMemberToProject(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");

    if (!activeProjectId) {
      setError("Selecciona un proyecto activo primero.");
      return;
    }

    const token = await getToken();
    if (!token) return;

    setAssigningMember(true);
    try {
      const res = await fetch("/api/projects/members", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          project_id: activeProjectId,
          user_id: selectedPlatformUserId,
          role: memberRole,
        }),
      });
      const json = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(json.error || "No se pudo asignar el usuario al proyecto.");
        return;
      }

      setSelectedPlatformUserId("");
      setMemberRole("project_user");
      setMessage("Usuario asignado al proyecto.");
      await loadProjectMembers(activeProjectId);
    } finally {
      setAssigningMember(false);
    }
  }

  async function updateMemberRole(userId: string, role: "project_admin" | "project_user") {
    setError("");
    setMessage("");

    const token = await getToken();
    if (!token || !activeProjectId) return;

    const res = await fetch("/api/projects/members", {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        project_id: activeProjectId,
        user_id: userId,
        role,
      }),
    });
    const json = await res.json().catch(() => ({}));

    if (!res.ok) {
      setError(json.error || "No se pudo actualizar el rol del proyecto.");
      return;
    }

    setEditingMemberId(null);
    setMessage("Rol del proyecto actualizado.");
    await loadProjectMembers(activeProjectId);
  }

  async function removeMemberFromProject(userId: string, label: string) {
    const confirmed = window.confirm(`¿Quitar a ${label} de este proyecto?`);
    if (!confirmed) return;

    setError("");
    setMessage("");

    const token = await getToken();
    if (!token || !activeProjectId) return;

    const res = await fetch("/api/projects/members", {
      method: "DELETE",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        project_id: activeProjectId,
        user_id: userId,
      }),
    });
    const json = await res.json().catch(() => ({}));

    if (!res.ok) {
      setError(json.error || "No se pudo remover el acceso al proyecto.");
      return;
    }

    setMessage("Acceso removido del proyecto.");
    await loadProjectMembers(activeProjectId);
  }

  if (loading) {
    return (
      <main className="flex min-h-[60vh] items-center justify-center">
        <div className="card-surface rounded-[28px] px-6 py-5 text-sm text-[var(--muted)]">Cargando proyectos...</div>
      </main>
    );
  }

  return (
    <main className="grid gap-6">
      <section className="grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
        <article className="card-surface rounded-[30px] p-6 sm:p-8">
          <div className="text-[11px] uppercase tracking-[0.24em] text-[var(--muted)]">Proyectos</div>
          <h1 className="mt-3 font-mono text-4xl leading-none tracking-[-0.06em]">Selecciona el proyecto activo.</h1>
          <p className="mt-4 text-sm leading-7 text-[var(--muted)]">
            El proyecto define el contexto del negocio. Más adelante cada proyecto podrá tener sus propias bodegas.
          </p>
          <div className="mt-5 rounded-[20px] border border-[var(--border)] bg-white/82 px-4 py-3 text-sm">
            {platformName ? `${platformName} · ${roleLabel || "acceso"}` : "Sin plataforma activa"}
          </div>
          {error ? <p className="mt-5 text-sm leading-6 text-[var(--danger)]">{error}</p> : null}
          {message ? <p className="mt-5 text-sm leading-6 text-[var(--accent-strong)]">{message}</p> : null}
        </article>

        <form onSubmit={createNewProject} className="card-surface rounded-[30px] p-6 sm:p-8">
          <div className="text-[11px] uppercase tracking-[0.24em] text-[var(--muted)]">Nuevo proyecto</div>
          <div className="mt-5 grid gap-4">
            <input
              value={projectName}
              onChange={(event) => setProjectName(event.target.value)}
              placeholder="Nombre del proyecto"
              disabled={!canManageProjects || saving}
              className="min-h-12 rounded-[18px] border border-[var(--border)] bg-white px-4 text-sm"
            />
            <textarea
              value={projectDescription}
              onChange={(event) => setProjectDescription(event.target.value)}
              placeholder="Breve descripción operativa del proyecto"
              disabled={!canManageProjects || saving}
              className="min-h-24 rounded-[18px] border border-[var(--border)] bg-white px-4 py-3 text-sm"
            />
            <button
              type="submit"
              disabled={!canManageProjects || saving}
              className="inline-flex min-h-12 items-center justify-center rounded-full bg-[var(--foreground)] px-5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-55"
            >
              {saving ? "Creando..." : "Crear proyecto"}
            </button>
          </div>
        </form>
      </section>

      <section className="card-surface rounded-[30px] p-6 sm:p-8">
        <div className="text-[11px] uppercase tracking-[0.24em] text-[var(--muted)]">Lista de proyectos</div>
        {projects.length === 0 ? (
          <div className="mt-5 rounded-[20px] border border-dashed border-[var(--border)] bg-white/60 px-4 py-6 text-sm text-[var(--muted)]">
            Aún no hay proyectos para esta plataforma. Crea el primero para seguir con bodegas e inventario.
          </div>
        ) : (
          <div className="mt-5 grid gap-3">
            {projects.map((project) => {
              const isActive = project.id === activeProjectId;
              return (
                <article key={project.id} className="rounded-[22px] border border-[var(--border)] bg-white/82 px-4 py-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <div className="font-medium">{project.name}</div>
                      <div className="mt-1 text-sm text-[var(--muted)]">{project.slug}</div>
                      {project.description ? (
                        <div className="mt-2 text-sm leading-6 text-[var(--muted)]">{project.description}</div>
                      ) : null}
                    </div>
                    {isActive ? (
                      <div className="rounded-full border border-[var(--border)] bg-white px-4 py-2 text-sm font-medium">
                        Activo
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => chooseProject(project.id)}
                        disabled={switchingId !== "" && switchingId !== project.id}
                        className="inline-flex min-h-10 items-center justify-center rounded-full border border-[var(--border)] bg-white px-4 text-sm font-medium"
                      >
                        {switchingId === project.id ? "Cambiando..." : "Usar proyecto"}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {canManageProjects && activeProjectId ? (
        <section className="grid gap-6 lg:grid-cols-[0.95fr_1.05fr]">
          <form onSubmit={assignMemberToProject} className="card-surface rounded-[30px] p-6 sm:p-8">
            <div className="text-[11px] uppercase tracking-[0.24em] text-[var(--muted)]">Acceso al proyecto activo</div>
            {platformMembers.length === 0 ? (
              <div className="mt-5 rounded-[20px] border border-dashed border-[var(--border)] bg-white/60 px-4 py-6 text-sm text-[var(--muted)]">
                Todos los usuarios elegibles de la plataforma ya están asignados a este proyecto.
              </div>
            ) : (
              <div className="mt-5 grid gap-4">
                <select
                  value={selectedPlatformUserId}
                  onChange={(event) => setSelectedPlatformUserId(event.target.value)}
                  disabled={assigningMember}
                  className="min-h-12 rounded-[18px] border border-[var(--border)] bg-white px-4 text-sm"
                >
                  <option value="">Selecciona usuario de la plataforma</option>
                  {platformMembers.map((member) => (
                    <option key={member.user_id} value={member.user_id}>
                      {member.full_name || member.email}
                    </option>
                  ))}
                </select>
                <select
                  value={memberRole}
                  onChange={(event) => setMemberRole(event.target.value as "project_admin" | "project_user")}
                  disabled={assigningMember || !selectedPlatformUserId}
                  className="min-h-12 rounded-[18px] border border-[var(--border)] bg-white px-4 text-sm"
                >
                  <option value="project_user">Usuario del proyecto</option>
                  <option value="project_admin">Admin del proyecto</option>
                </select>
                <button
                  type="submit"
                  disabled={assigningMember || !selectedPlatformUserId}
                  className="inline-flex min-h-12 items-center justify-center rounded-full bg-[var(--foreground)] px-5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-55"
                >
                  {assigningMember ? "Asignando..." : "Asignar al proyecto"}
                </button>
              </div>
            )}
          </form>

          <article className="card-surface rounded-[30px] p-6 sm:p-8">
            <div className="text-[11px] uppercase tracking-[0.24em] text-[var(--muted)]">Miembros del proyecto</div>
            {membersLoading ? (
              <div className="mt-5 text-sm text-[var(--muted)]">Cargando accesos...</div>
            ) : projectMembers.length === 0 ? (
              <div className="mt-5 rounded-[20px] border border-dashed border-[var(--border)] bg-white/60 px-4 py-6 text-sm text-[var(--muted)]">
                Este proyecto todavía no tiene usuarios asignados.
              </div>
            ) : (
              <div className="mt-5 grid gap-3">
                {projectMembers.map((member) => (
                  <article key={member.membership_id} className="rounded-[22px] border border-[var(--border)] bg-white/82 px-4 py-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div>
                        <div className="font-medium">{member.full_name || member.email}</div>
                        <div className="mt-1 text-sm text-[var(--muted)]">{member.email}</div>
                      </div>
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        {editingMemberId === member.user_id ? (
                          <>
                            <select
                              value={memberRole}
                              onChange={(event) => setMemberRole(event.target.value as "project_admin" | "project_user")}
                              className="min-h-10 rounded-[14px] border border-[var(--border)] bg-white px-3 text-sm"
                            >
                              <option value="project_user">Usuario del proyecto</option>
                              <option value="project_admin">Admin del proyecto</option>
                            </select>
                            <button
                              type="button"
                              onClick={() => void updateMemberRole(member.user_id, memberRole)}
                              className="inline-flex min-h-10 items-center justify-center rounded-full bg-[var(--foreground)] px-4 text-sm font-semibold text-white"
                            >
                              Guardar
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingMemberId(null)}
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
                              onClick={() => {
                                setEditingMemberId(member.user_id);
                                setMemberRole(member.role);
                              }}
                              className="inline-flex min-h-10 items-center justify-center rounded-full border border-[var(--border)] bg-white px-4 text-sm font-medium"
                            >
                              Editar rol
                            </button>
                            <button
                              type="button"
                              onClick={() => void removeMemberFromProject(member.user_id, member.full_name || member.email)}
                              className="inline-flex min-h-10 items-center justify-center rounded-full border border-[var(--border)] bg-white px-4 text-sm font-medium"
                            >
                              Quitar
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </article>
        </section>
      ) : null}
    </main>
  );
}
