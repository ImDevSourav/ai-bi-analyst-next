import { randomBytes } from "node:crypto";

import { asc, eq } from "drizzle-orm";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { organization as organizationPlugin } from "better-auth/plugins";

import { sendEmail } from "@/server/alerts/delivery";
import { getRawDb } from "@/server/db/client";
import * as schema from "@/server/db/schema";

const SLUG_SUFFIX_BYTES = 3;
const MAX_SLUG_BASE_LENGTH = 30;
const RESET_TOKEN_EXPIRES_IN_SECONDS = 60 * 60;
const INVITATION_EXPIRES_IN_SECONDS = 7 * 24 * 60 * 60;

export function workspaceSlug(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_SLUG_BASE_LENGTH);
  return `${base || "workspace"}-${randomBytes(SLUG_SUFFIX_BYTES).toString("hex")}`;
}

function createAuth() {
  // The sign-up hook creates a workspace through the instance it is configured on.
  const workspaces: {
    create?: (body: { name: string; slug: string; userId: string }) => Promise<{ id: string } | null>;
  } = {};

  const auth = betterAuth({
    database: drizzleAdapter(getRawDb(), { provider: "pg", schema }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      resetPasswordTokenExpiresIn: RESET_TOKEN_EXPIRES_IN_SECONDS,
      revokeSessionsOnPasswordReset: true,
      // Not awaited, so the response time never reveals whether the address has an account.
      sendResetPassword: async ({ user, url }) => {
        void sendEmail({
          to: [user.email],
          subject: "Reset your password",
          text: `Someone asked to reset the password for this account. Open this link to choose a new one (valid for 1 hour):\n\n${url}\n\nIf this was not you, ignore this email and your password stays the same.`,
          html: `<p>Someone asked to reset the password for this account.</p><p><a href="${url}">Choose a new password</a> (valid for 1 hour).</p><p>If this was not you, ignore this email and your password stays the same.</p>`,
        }).catch((error: unknown) => console.warn("reset email failed:", error instanceof Error ? error.message : error));
      },
    },
    advanced: { database: { generateId: "uuid" } },
    databaseHooks: {
      session: {
        create: {
          // Open the session in the user's oldest workspace, creating their first one on sign-up.
          // This runs before the session row exists, so the workspace is ready when it is signed in.
          before: async (session) => {
            const db = getRawDb();
            const [first] = await db
              .select({ organizationId: schema.member.organizationId })
              .from(schema.member)
              .where(eq(schema.member.userId, session.userId))
              .orderBy(asc(schema.member.createdAt))
              .limit(1);
            if (first) return { data: { ...session, activeOrganizationId: first.organizationId } };

            const [owner] = await db
              .select({ name: schema.user.name })
              .from(schema.user)
              .where(eq(schema.user.id, session.userId));
            const name = `${owner?.name.split(" ")[0] || "My"}'s workspace`;
            const created = await workspaces.create?.({ name, slug: workspaceSlug(name), userId: session.userId });
            return { data: { ...session, activeOrganizationId: created?.id ?? null } };
          },
        },
      },
    },
    plugins: [
      organizationPlugin({
        invitationExpiresIn: INVITATION_EXPIRES_IN_SECONDS,
        // No email provider yet: admins copy the invitation link from the Members page.
        async sendInvitationEmail() {},
      }),
      nextCookies(), // must stay last
    ],
  });
  workspaces.create = async (body) => {
    const created = await auth.api.createOrganization({ body });
    return created ? { id: created.id } : null;
  };
  return auth;
}

type Auth = ReturnType<typeof createAuth>;

const globalForAuth = globalThis as unknown as { __biAuth?: Auth };

/** Created on first use, so importing this module never needs environment variables (e.g. at build time). */
export function getAuth(): Auth {
  globalForAuth.__biAuth ??= createAuth();
  return globalForAuth.__biAuth;
}
