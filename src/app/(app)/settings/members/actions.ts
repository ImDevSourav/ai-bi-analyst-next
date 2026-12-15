"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";

import { recordAudit } from "@/server/audit";
import { getAuth } from "@/server/auth/auth";
import { requirePageContext } from "@/server/auth/context";
import { appOrigin } from "@/server/origin";

const emailSchema = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address"));
const roleSchema = z.enum(["admin", "member"]);

export interface InviteState {
  readonly link?: string;
  readonly error?: string;
}

const messageOf = (error: unknown): string =>
  error instanceof Error && error.message ? error.message : "That didn't work. Try again.";

export async function inviteMemberAction(_previous: InviteState, formData: FormData): Promise<InviteState> {
  const context = await requirePageContext("members:manage");
  const email = emailSchema.safeParse(formData.get("email"));
  const role = roleSchema.safeParse(formData.get("role"));
  if (!email.success) return { error: email.error.issues[0].message };
  if (!role.success) return { error: "Choose a role" };

  try {
    const invitation = await getAuth().api.createInvitation({
      body: { email: email.data, role: role.data, organizationId: context.workspaceId },
      headers: await headers(),
    });
    await recordAudit({
      workspaceId: context.workspaceId,
      actor: context.actor,
      action: "member.invited",
      target: email.data,
      metadata: { role: role.data },
    });
    revalidatePath("/settings/members");
    return { link: `${await appOrigin()}/accept-invitation/${invitation.id}` };
  } catch (error) {
    return { error: messageOf(error) };
  }
}

export async function changeRoleAction(formData: FormData): Promise<void> {
  const context = await requirePageContext("members:manage");
  const memberId = z.uuid().safeParse(formData.get("memberId"));
  const role = roleSchema.safeParse(formData.get("role"));
  if (!memberId.success || !role.success) return;

  await getAuth().api.updateMemberRole({
    body: { memberId: memberId.data, role: role.data, organizationId: context.workspaceId },
    headers: await headers(),
  });
  await recordAudit({
    workspaceId: context.workspaceId,
    actor: context.actor,
    action: "member.role_changed",
    target: memberId.data,
    metadata: { role: role.data },
  });
  revalidatePath("/settings/members");
}

export async function removeMemberAction(formData: FormData): Promise<void> {
  const context = await requirePageContext("members:manage");
  const memberId = z.uuid().safeParse(formData.get("memberId"));
  if (!memberId.success) return;

  await getAuth().api.removeMember({
    body: { memberIdOrEmail: memberId.data, organizationId: context.workspaceId },
    headers: await headers(),
  });
  await recordAudit({
    workspaceId: context.workspaceId,
    actor: context.actor,
    action: "member.removed",
    target: memberId.data,
  });
  revalidatePath("/settings/members");
}
