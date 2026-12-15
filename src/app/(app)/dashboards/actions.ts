"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { DashboardLimitError, addWidget, createDashboard, deleteDashboard, getDashboard, removeWidget } from "@/modules/dashboards/store";
import { widgetDefinitionSchema } from "@/modules/dashboards/widgets";
import { recordAudit } from "@/server/audit";
import { requirePageContext, type RequestContext } from "@/server/auth/context";
import { createShareLink, revokeShareLink } from "@/server/share-links";

const MAX_NAME_LENGTH = 80;
const nameSchema = z.string().trim().min(1, "Give the dashboard a name").max(MAX_NAME_LENGTH, "Use at most 80 characters");

const userId = (context: RequestContext): string | null => (context.actor.type === "user" ? context.actor.userId : null);

export interface FormState {
  readonly error?: string;
}

export async function createDashboardAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const context = await requirePageContext("dashboards:manage");
  const name = nameSchema.safeParse(formData.get("name"));
  if (!name.success) return { error: name.error.issues[0].message };

  const id = await createDashboard(context.workspaceId, name.data, userId(context));
  await recordAudit({ workspaceId: context.workspaceId, actor: context.actor, action: "dashboard.created", target: id, metadata: { name: name.data } });
  redirect(`/dashboards/${id}`);
}

const pinSchema = z.object({
  dashboardId: z.uuid().optional(),
  newName: nameSchema.optional(),
  chart: widgetDefinitionSchema,
});

export type PinResult = { readonly ok: true; readonly dashboardId: string; readonly name: string } | { readonly ok: false; readonly error: string };

/** Pins a chart from the chat to an existing dashboard, or to a new one when `newName` is given. */
export async function pinChartAction(input: unknown): Promise<PinResult> {
  const context = await requirePageContext("dashboards:manage");
  const parsed = pinSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { dashboardId, newName, chart } = parsed.data;
  if (!dashboardId && !newName) return { ok: false, error: "Choose a dashboard or name a new one." };

  try {
    const id = dashboardId ?? (await createDashboard(context.workspaceId, newName ?? "", userId(context)));
    if (!dashboardId) {
      await recordAudit({ workspaceId: context.workspaceId, actor: context.actor, action: "dashboard.created", target: id, metadata: { name: newName } });
    }
    const widgetId = await addWidget(context.workspaceId, id, chart);
    if (!widgetId) return { ok: false, error: "That dashboard no longer exists." };
    const view = await getDashboard(context.workspaceId, id);
    await recordAudit({ workspaceId: context.workspaceId, actor: context.actor, action: "dashboard.chart_pinned", target: id, metadata: chart });
    revalidatePath("/dashboards");
    return { ok: true, dashboardId: id, name: view?.name ?? newName ?? "dashboard" };
  } catch (error) {
    if (error instanceof DashboardLimitError) return { ok: false, error: error.message };
    throw error;
  }
}

const idsSchema = z.object({ dashboardId: z.uuid(), widgetId: z.uuid() });

export async function removeWidgetAction(formData: FormData): Promise<void> {
  const context = await requirePageContext("dashboards:manage");
  const ids = idsSchema.safeParse({ dashboardId: formData.get("dashboardId"), widgetId: formData.get("widgetId") });
  if (!ids.success) return;
  await removeWidget(context.workspaceId, ids.data.dashboardId, ids.data.widgetId);
  revalidatePath(`/dashboards/${ids.data.dashboardId}`);
}

export async function deleteDashboardAction(formData: FormData): Promise<void> {
  const context = await requirePageContext("dashboards:manage");
  const id = z.uuid().safeParse(formData.get("dashboardId"));
  if (!id.success) return;
  if (await deleteDashboard(context.workspaceId, id.data)) {
    await recordAudit({ workspaceId: context.workspaceId, actor: context.actor, action: "dashboard.deleted", target: id.data });
  }
  redirect("/dashboards");
}

export interface ShareState extends FormState {
  /** Path of the new link. Shown once; only its hash is stored. */
  readonly path?: string;
}

export async function createShareLinkAction(_previous: ShareState, formData: FormData): Promise<ShareState> {
  const context = await requirePageContext("dashboards:manage");
  const id = z.uuid().safeParse(formData.get("dashboardId"));
  if (!id.success) return { error: "Unknown dashboard." };
  if (!(await getDashboard(context.workspaceId, id.data))) return { error: "That dashboard no longer exists." };

  const { token, record } = await createShareLink(context.workspaceId, id.data, userId(context));
  await recordAudit({ workspaceId: context.workspaceId, actor: context.actor, action: "share_link.created", target: id.data, metadata: { link: record.id } });
  revalidatePath(`/dashboards/${id.data}`);
  return { path: `/s/${token}` };
}

export async function revokeShareLinkAction(formData: FormData): Promise<void> {
  const context = await requirePageContext("dashboards:manage");
  const input = z.object({ dashboardId: z.uuid(), linkId: z.string() }).safeParse({
    dashboardId: formData.get("dashboardId"),
    linkId: formData.get("linkId"),
  });
  if (!input.success) return;
  if (await revokeShareLink(context.workspaceId, input.data.dashboardId, input.data.linkId)) {
    await recordAudit({ workspaceId: context.workspaceId, actor: context.actor, action: "share_link.revoked", target: input.data.dashboardId, metadata: { link: input.data.linkId } });
  }
  revalidatePath(`/dashboards/${input.data.dashboardId}`);
}
