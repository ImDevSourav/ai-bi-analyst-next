"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { recordAudit } from "@/server/audit";
import { createApiKey, revokeApiKey } from "@/server/auth/api-keys";
import { requirePageContext } from "@/server/auth/context";

const MAX_NAME_LENGTH = 60;
const nameSchema = z.string().trim().min(1, "Give the key a name").max(MAX_NAME_LENGTH, "Use at most 60 characters");

export interface CreateKeyState {
  readonly token?: string;
  readonly error?: string;
}

export async function createApiKeyAction(_previous: CreateKeyState, formData: FormData): Promise<CreateKeyState> {
  const context = await requirePageContext("keys:manage");
  const name = nameSchema.safeParse(formData.get("name"));
  if (!name.success) return { error: name.error.issues[0].message };

  const createdBy = context.actor.type === "user" ? context.actor.userId : null;
  const { token, record } = await createApiKey(context.workspaceId, name.data, createdBy);
  await recordAudit({
    workspaceId: context.workspaceId,
    actor: context.actor,
    action: "api_key.created",
    target: record.keyPrefix,
    metadata: { name: name.data },
  });
  revalidatePath("/settings/api-keys");
  return { token };
}

export async function revokeApiKeyAction(formData: FormData): Promise<void> {
  const context = await requirePageContext("keys:manage");
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return;
  if (await revokeApiKey(context.workspaceId, id.data)) {
    await recordAudit({
      workspaceId: context.workspaceId,
      actor: context.actor,
      action: "api_key.revoked",
      target: id.data,
    });
  }
  revalidatePath("/settings/api-keys");
}
