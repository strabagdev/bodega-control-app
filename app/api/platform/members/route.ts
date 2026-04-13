import { NextResponse } from "next/server";
import { findAuthUserIdByEmail, createSupabaseAdminClient } from "@/lib/server/authAdmin";
import { getPublicAppUrl } from "@/lib/server/publicAppOrigin";
import { canManagePlatform, getCurrentActiveMembership, getPlatformBootstrap } from "@/lib/server/platforms";
import { requireAuthUser } from "@/lib/server/requireAuthUser";
import { createDataServerClient } from "@/lib/supabase/dataServer";

type Role = "super_admin" | "platform_admin" | "platform_user";

function isValidRole(role: string): role is Role {
  return ["super_admin", "platform_admin", "platform_user"].includes(role);
}

export async function GET(req: Request) {
  try {
    const { user } = await requireAuthUser(req);
    const activeMembership = await getCurrentActiveMembership(user.id);
    if (!activeMembership) {
      return NextResponse.json({ error: "No tienes una plataforma activa." }, { status: 400 });
    }

    if (!canManagePlatform(activeMembership.role)) {
      return NextResponse.json({ error: "No tienes permisos para gestionar miembros." }, { status: 403 });
    }

    const db = createDataServerClient();
    const { data, error } = await db
      .from("platform_memberships")
      .select("id, role, status, invited_email, created_at, user:profiles(id, email, full_name)")
      .eq("platform_id", activeMembership.platform_id)
      .order("created_at", { ascending: true });

    if (error) throw error;

    const members = (data ?? []).map((row) => {
      const userProfile = Array.isArray(row.user) ? row.user[0] : row.user;
      return {
        id: String(row.id),
        role: String(row.role),
        status: String(row.status),
        invited_email: row.invited_email ? String(row.invited_email) : null,
        email: userProfile?.email ? String(userProfile.email) : row.invited_email ? String(row.invited_email) : "",
        full_name: userProfile?.full_name ? String(userProfile.full_name) : null,
        user_id: userProfile?.id ? String(userProfile.id) : null,
      };
    });

    return NextResponse.json({
      active_platform: activeMembership,
      current_user_id: user.id,
      members,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudieron cargar los miembros.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const { user } = await requireAuthUser(req);
    const bootstrap = await getPlatformBootstrap(user.id);
    const activeMembership = bootstrap.activeMembership;

    if (!activeMembership) {
      return NextResponse.json({ error: "No tienes una plataforma activa." }, { status: 400 });
    }
    if (!canManagePlatform(activeMembership.role)) {
      return NextResponse.json({ error: "No tienes permisos para invitar miembros." }, { status: 403 });
    }

    const body = (await req.json().catch(() => ({}))) as {
      email?: unknown;
      role?: unknown;
    };
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const role = (typeof body.role === "string" ? body.role.trim() : "") as Role;
    if (!email || !isValidRole(role)) {
      return NextResponse.json({ error: "Email y role válidos son requeridos." }, { status: 400 });
    }

    const db = createDataServerClient();
    const admin = createSupabaseAdminClient();
    let invitedUserId = await findAuthUserIdByEmail(email);

    if (!invitedUserId) {
      const redirectTo = getPublicAppUrl(req, "/auth/callback");
      const inviteResult = await admin.auth.admin.inviteUserByEmail(email, {
        redirectTo,
      });
      if (inviteResult.error) {
        return NextResponse.json({ error: inviteResult.error.message }, { status: 400 });
      }
      invitedUserId = inviteResult.data.user?.id ?? null;
    }

    if (!invitedUserId) {
      return NextResponse.json({ error: "No se pudo resolver el usuario invitado." }, { status: 400 });
    }

    const profileUpsert = await db.from("profiles").upsert(
      {
        id: invitedUserId,
        email,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    );
    if (profileUpsert.error) throw profileUpsert.error;

    const membershipUpsert = await db
      .from("platform_memberships")
      .upsert(
        {
          platform_id: activeMembership.platform_id,
          user_id: invitedUserId,
          role,
          status: "active",
          invited_email: email,
        },
        { onConflict: "platform_id,user_id" }
      )
      .select("id")
      .single();
    if (membershipUpsert.error) throw membershipUpsert.error;

    return NextResponse.json({
      invited: {
        id: membershipUpsert.data.id,
        user_id: invitedUserId,
        email,
        role,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo invitar al miembro.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const { user } = await requireAuthUser(req);
    const bootstrap = await getPlatformBootstrap(user.id);
    const activeMembership = bootstrap.activeMembership;

    if (!activeMembership) {
      return NextResponse.json({ error: "No tienes una plataforma activa." }, { status: 400 });
    }
    if (!canManagePlatform(activeMembership.role)) {
      return NextResponse.json({ error: "No tienes permisos para editar miembros." }, { status: 403 });
    }

    const body = (await req.json().catch(() => ({}))) as {
      user_id?: unknown;
      role?: unknown;
    };
    const userId = typeof body.user_id === "string" ? body.user_id.trim() : "";
    const role = typeof body.role === "string" ? body.role.trim() : "";

    if (!userId || !isValidRole(role)) {
      return NextResponse.json({ error: "user_id y role válidos son requeridos." }, { status: 400 });
    }

    const db = createDataServerClient();
    const { data: target, error: targetError } = await db
      .from("platform_memberships")
      .select("user_id, role")
      .eq("platform_id", activeMembership.platform_id)
      .eq("user_id", userId)
      .maybeSingle();

    if (targetError) throw targetError;
    if (!target) {
      return NextResponse.json({ error: "Miembro no encontrado en esta plataforma." }, { status: 404 });
    }

    if (userId === user.id && role !== String(target.role)) {
      return NextResponse.json({ error: "No puedes cambiar tu propio rol desde aquí." }, { status: 400 });
    }

    if (activeMembership.role !== "super_admin") {
      if (role === "super_admin") {
        return NextResponse.json({ error: "Solo un super admin puede asignar ese rol." }, { status: 403 });
      }
      if (String(target.role) === "super_admin") {
        return NextResponse.json({ error: "Solo un super admin puede editar a otro super admin." }, { status: 403 });
      }
    }

    const { error: updateError } = await db
      .from("platform_memberships")
      .update({ role, updated_at: new Date().toISOString() })
      .eq("platform_id", activeMembership.platform_id)
      .eq("user_id", userId);

    if (updateError) throw updateError;

    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo actualizar el miembro.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const { user } = await requireAuthUser(req);
    const bootstrap = await getPlatformBootstrap(user.id);
    const activeMembership = bootstrap.activeMembership;

    if (!activeMembership) {
      return NextResponse.json({ error: "No tienes una plataforma activa." }, { status: 400 });
    }
    if (!canManagePlatform(activeMembership.role)) {
      return NextResponse.json({ error: "No tienes permisos para remover miembros." }, { status: 403 });
    }

    const body = (await req.json().catch(() => ({}))) as {
      user_id?: unknown;
    };
    const userId = typeof body.user_id === "string" ? body.user_id.trim() : "";
    if (!userId) {
      return NextResponse.json({ error: "user_id requerido." }, { status: 400 });
    }

    if (userId === user.id) {
      return NextResponse.json({ error: "No puedes quitarte tu propio acceso." }, { status: 400 });
    }

    const db = createDataServerClient();
    const { data: target, error: targetError } = await db
      .from("platform_memberships")
      .select("user_id, role")
      .eq("platform_id", activeMembership.platform_id)
      .eq("user_id", userId)
      .maybeSingle();

    if (targetError) throw targetError;
    if (!target) {
      return NextResponse.json({ error: "Miembro no encontrado en esta plataforma." }, { status: 404 });
    }

    if (activeMembership.role !== "super_admin" && String(target.role) === "super_admin") {
      return NextResponse.json({ error: "Solo un super admin puede remover a otro super admin." }, { status: 403 });
    }

    const { error: deleteError } = await db
      .from("platform_memberships")
      .delete()
      .eq("platform_id", activeMembership.platform_id)
      .eq("user_id", userId);

    if (deleteError) throw deleteError;

    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo remover el miembro.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
