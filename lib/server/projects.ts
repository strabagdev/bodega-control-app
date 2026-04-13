import { canManagePlatform, getCurrentActiveMembership } from "@/lib/server/platforms";
import { createDataServerClient } from "@/lib/supabase/dataServer";

export type ProjectMembershipRole = "project_admin" | "project_user";

export type ProjectSummary = {
  id: string;
  platform_id: string;
  name: string;
  slug: string;
  description: string | null;
  is_active: boolean;
  created_at: string;
};

export type ProjectMemberSummary = {
  membership_id: string;
  user_id: string;
  email: string;
  full_name: string | null;
  role: ProjectMembershipRole;
  status: string;
};

function slugify(value: string) {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

function normalizeProject(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    platform_id: String(row.platform_id),
    name: String(row.name ?? ""),
    slug: String(row.slug ?? ""),
    description: row.description ? String(row.description) : null,
    is_active: Boolean(row.is_active),
    created_at: String(row.created_at ?? ""),
  } satisfies ProjectSummary;
}

export async function getProjectAccess(userId: string) {
  const activeMembership = await getCurrentActiveMembership(userId);
  if (!activeMembership) {
    throw new Error("No tienes una plataforma activa.");
  }

  const db = createDataServerClient();
  const canManageProjects = canManagePlatform(activeMembership.role);

  const [projectsResult, profileResult, projectMembershipsResult] = await Promise.all([
    db
      .from("projects")
      .select("id, platform_id, name, slug, description, is_active, created_at")
      .eq("platform_id", activeMembership.platform_id)
      .eq("is_active", true)
      .order("name", { ascending: true }),
    db.from("profiles").select("active_project_id").eq("id", userId).single(),
    db
      .from("project_memberships")
      .select("id, role, status, project_id")
      .eq("user_id", userId)
      .eq("status", "active"),
  ]);

  if (projectsResult.error) throw projectsResult.error;
  if (profileResult.error) throw profileResult.error;
  if (projectMembershipsResult.error) throw projectMembershipsResult.error;

  const allProjects = ((projectsResult.data ?? []) as Array<Record<string, unknown>>).map(normalizeProject);
  const membershipRows = (projectMembershipsResult.data ?? []) as Array<Record<string, unknown>>;
  const allowedProjectIds = new Set(membershipRows.map((row) => String(row.project_id)));
  const projects = canManageProjects ? allProjects : allProjects.filter((project) => allowedProjectIds.has(project.id));
  const requestedActiveProjectId = profileResult.data.active_project_id ? String(profileResult.data.active_project_id) : null;
  let activeProject = projects.find((project) => project.id === requestedActiveProjectId) ?? null;

  if (!activeProject && projects.length > 0) {
    activeProject = projects[0];
    await db
      .from("profiles")
      .update({ active_project_id: activeProject.id, updated_at: new Date().toISOString() })
      .eq("id", userId);
  }

  const activeProjectMembership =
    activeProject && allowedProjectIds.has(activeProject.id)
      ? membershipRows.find((row) => String(row.project_id) === activeProject.id)
      : null;

  return {
    activeMembership,
    activeProject,
    activeProjectMembership: activeProjectMembership
      ? {
          membership_id: String(activeProjectMembership.id),
          role: String(activeProjectMembership.role) as ProjectMembershipRole,
          status: String(activeProjectMembership.status),
        }
      : null,
    projects,
    canManageProjects,
  };
}

export async function setActiveProject(userId: string, projectId: string) {
  const access = await getProjectAccess(userId);
  const project = access.projects.find((item) => item.id === projectId);
  if (!project) {
    throw new Error("No tienes acceso a ese proyecto.");
  }

  const db = createDataServerClient();
  const { error } = await db
    .from("profiles")
    .update({ active_project_id: projectId, updated_at: new Date().toISOString() })
    .eq("id", userId);

  if (error) throw error;

  return project;
}

type CreateProjectInput = {
  name: string;
  slug?: string;
  description?: string;
};

export async function createProject(userId: string, input: CreateProjectInput) {
  const access = await getProjectAccess(userId);
  if (!access.canManageProjects) {
    throw new Error("No tienes permisos para crear proyectos.");
  }

  const db = createDataServerClient();
  const slug = slugify(input.slug?.trim() || input.name);

  const insertResult = await db
    .from("projects")
    .insert({
      platform_id: access.activeMembership.platform_id,
      name: input.name.trim(),
      slug,
      description: input.description?.trim() ? input.description.trim() : null,
      created_by: userId,
      updated_by: userId,
    })
    .select("id, platform_id, name, slug, description, is_active, created_at")
    .single();

  if (insertResult.error) throw insertResult.error;

  const project = normalizeProject(insertResult.data as Record<string, unknown>);

  const membershipInsert = await db.from("project_memberships").insert({
    project_id: project.id,
    user_id: userId,
    role: "project_admin",
    status: "active",
    created_by: userId,
  });
  if (membershipInsert.error) throw membershipInsert.error;

  await db
    .from("profiles")
    .update({ active_project_id: project.id, updated_at: new Date().toISOString() })
    .eq("id", userId);

  return project;
}

export async function getManageableProjectMembers(userId: string, projectId: string) {
  const access = await getProjectAccess(userId);
  if (!access.canManageProjects) {
    throw new Error("No tienes permisos para gestionar accesos del proyecto.");
  }

  const project = access.projects.find((item) => item.id === projectId);
  if (!project) {
    throw new Error("Proyecto no encontrado dentro de tu plataforma.");
  }

  const db = createDataServerClient();
  const [projectMembersResult, platformMembersResult] = await Promise.all([
    db
      .from("project_memberships")
      .select("id, role, status, user:profiles!project_memberships_user_id_fkey(id, email, full_name)")
      .eq("project_id", projectId)
      .order("created_at", { ascending: true }),
    db
      .from("platform_memberships")
      .select("user:profiles(id, email, full_name), role, status")
      .eq("platform_id", access.activeMembership.platform_id)
      .eq("status", "active"),
  ]);

  if (projectMembersResult.error) throw projectMembersResult.error;
  if (platformMembersResult.error) throw platformMembersResult.error;

  const projectMembers = ((projectMembersResult.data ?? []) as Array<Record<string, unknown>>).map((row) => {
    const user = Array.isArray(row.user) ? row.user[0] : row.user;
    return {
      membership_id: String(row.id),
      user_id: user && typeof user === "object" && "id" in user ? String(user.id) : "",
      email: user && typeof user === "object" && "email" in user ? String(user.email) : "",
      full_name: user && typeof user === "object" && "full_name" in user && user.full_name ? String(user.full_name) : null,
      role: String(row.role) as ProjectMembershipRole,
      status: String(row.status),
    } satisfies ProjectMemberSummary;
  });

  const assignedUserIds = new Set(projectMembers.map((member) => member.user_id));

  const platformMembers = ((platformMembersResult.data ?? []) as Array<Record<string, unknown>>)
    .map((row) => {
      const user = Array.isArray(row.user) ? row.user[0] : row.user;
      return {
        user_id: user && typeof user === "object" && "id" in user ? String(user.id) : "",
        email: user && typeof user === "object" && "email" in user ? String(user.email) : "",
        full_name: user && typeof user === "object" && "full_name" in user && user.full_name ? String(user.full_name) : null,
        platform_role: String(row.role ?? ""),
      };
    })
    .filter(
      (member) => member.user_id && member.platform_role !== "super_admin" && !assignedUserIds.has(member.user_id)
    );

  return {
    project,
    projectMembers,
    platformMembers,
  };
}

export async function assignUserToProject(
  actorUserId: string,
  projectId: string,
  targetUserId: string,
  role: ProjectMembershipRole
) {
  const access = await getProjectAccess(actorUserId);
  if (!access.canManageProjects) {
    throw new Error("No tienes permisos para asignar usuarios al proyecto.");
  }

  const project = access.projects.find((item) => item.id === projectId);
  if (!project) {
    throw new Error("Proyecto no encontrado dentro de tu plataforma.");
  }

  const db = createDataServerClient();

  const platformMemberResult = await db
    .from("platform_memberships")
    .select("user_id, role, status")
    .eq("platform_id", access.activeMembership.platform_id)
    .eq("user_id", targetUserId)
    .eq("status", "active")
    .maybeSingle();

  if (platformMemberResult.error) throw platformMemberResult.error;
  if (!platformMemberResult.data) {
    throw new Error("El usuario debe pertenecer primero a la plataforma.");
  }
  if (String(platformMemberResult.data.role) === "super_admin") {
    throw new Error("Super admin no puede ser asignado a proyectos.");
  }

  const upsertResult = await db
    .from("project_memberships")
    .upsert(
      {
        project_id: projectId,
        user_id: targetUserId,
        role,
        status: "active",
        created_by: actorUserId,
      },
      { onConflict: "project_id,user_id" }
    )
    .select("id")
    .single();

  if (upsertResult.error) throw upsertResult.error;

  await db
    .from("profiles")
    .update({ active_project_id: projectId, updated_at: new Date().toISOString() })
    .eq("id", targetUserId);

  return upsertResult.data;
}

export async function updateProjectMembershipRole(
  actorUserId: string,
  projectId: string,
  targetUserId: string,
  role: ProjectMembershipRole
) {
  const access = await getProjectAccess(actorUserId);
  if (!access.canManageProjects) {
    throw new Error("No tienes permisos para editar accesos del proyecto.");
  }

  const db = createDataServerClient();
  const updateResult = await db
    .from("project_memberships")
    .update({ role, updated_at: new Date().toISOString() })
    .eq("project_id", projectId)
    .eq("user_id", targetUserId);

  if (updateResult.error) throw updateResult.error;
}

export async function removeUserFromProject(actorUserId: string, projectId: string, targetUserId: string) {
  const access = await getProjectAccess(actorUserId);
  if (!access.canManageProjects) {
    throw new Error("No tienes permisos para remover accesos del proyecto.");
  }

  const db = createDataServerClient();
  const deleteResult = await db
    .from("project_memberships")
    .delete()
    .eq("project_id", projectId)
    .eq("user_id", targetUserId);

  if (deleteResult.error) throw deleteResult.error;
}
