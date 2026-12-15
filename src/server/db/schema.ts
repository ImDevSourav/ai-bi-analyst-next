import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  customType,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import type { ImportMapping } from "@/modules/ingestion/mapping";

import { organization, user } from "./auth-schema";

export * from "./auth-schema";

export const ORDER_STATUSES = ["completed", "cancelled", "returned"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/**
 * Every business table carries `workspace_id` (the Better Auth organization id) and is
 * protected by a row-level security policy, so one workspace can never read another's rows.
 */
const workspaceId = () =>
  uuid("workspace_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" });

export const customers = pgTable(
  "customers",
  {
    workspaceId: workspaceId(),
    id: integer("customer_id").notNull(),
    name: text("name").notNull(),
    email: text("email"),
    city: text("city").notNull(),
    signupDate: date("signup_date", { mode: "string" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.id] })],
);

export const products = pgTable(
  "products",
  {
    workspaceId: workspaceId(),
    id: integer("product_id").notNull(),
    name: text("name").notNull(),
    category: text("category").notNull(),
    price: numeric("price", { precision: 12, scale: 2 }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.id] })],
);

export const orders = pgTable(
  "orders",
  {
    workspaceId: workspaceId(),
    id: integer("order_id").notNull(),
    customerId: integer("customer_id").notNull(),
    orderDate: date("order_date", { mode: "string" }).notNull(),
    status: text("status").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.workspaceId, t.id] }),
    foreignKey({
      columns: [t.workspaceId, t.customerId],
      foreignColumns: [customers.workspaceId, customers.id],
    }),
    index("idx_orders_date").on(t.workspaceId, t.orderDate),
    index("idx_orders_customer").on(t.workspaceId, t.customerId),
    check("orders_status_check", sql`${t.status} in ('completed', 'cancelled', 'returned')`),
  ],
);

export const orderItems = pgTable(
  "order_items",
  {
    workspaceId: workspaceId(),
    id: integer("order_item_id").notNull(),
    orderId: integer("order_id").notNull(),
    productId: integer("product_id").notNull(),
    quantity: integer("quantity").notNull(),
    unitPrice: numeric("unit_price", { precision: 12, scale: 2 }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.workspaceId, t.id] }),
    foreignKey({
      columns: [t.workspaceId, t.orderId],
      foreignColumns: [orders.workspaceId, orders.id],
    }),
    foreignKey({
      columns: [t.workspaceId, t.productId],
      foreignColumns: [products.workspaceId, products.id],
    }),
    index("idx_items_order").on(t.workspaceId, t.orderId),
    index("idx_items_product").on(t.workspaceId, t.productId),
    check("order_items_quantity_check", sql`${t.quantity} > 0`),
  ],
);

/** Who did what in a workspace. Row-level security keeps each workspace's log private. */
export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: workspaceId(),
    actorId: uuid("actor_id").references(() => user.id, { onDelete: "set null" }),
    /** "api-key" when the request was authenticated by a key rather than a session. */
    actorType: text("actor_type").notNull().default("user"),
    action: text("action").notNull(),
    target: text("target"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("idx_audit_workspace_time").on(t.workspaceId, t.createdAt)],
);

/**
 * Keys are shown once and stored only as a SHA-256 hash. Looked up by hash before the
 * workspace is known, so this table is not behind row-level security: every query
 * that lists or changes keys filters by workspace explicitly.
 */
export const apiKeys = pgTable(
  "api_keys",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: workspaceId(),
    name: text("name").notNull(),
    keyPrefix: text("key_prefix").notNull(),
    keyHash: text("key_hash").notNull(),
    createdBy: uuid("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("api_keys_hash_idx").on(t.keyHash), index("api_keys_workspace_idx").on(t.workspaceId)],
);

/** Fixed-window request counters, shared across server instances. */
export const rateLimits = pgTable(
  "rate_limits",
  {
    key: text("key").notNull(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.key, t.windowStart] })],
);

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => "bytea",
});

export const IMPORT_STATUSES = ["uploaded", "queued", "running", "completed", "failed"] as const;
export type ImportStatus = (typeof IMPORT_STATUSES)[number];

/** One upload-map-import run. The cleaning report is kept after the files are deleted. */
export const importJobs = pgTable(
  "import_jobs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: workspaceId(),
    createdBy: uuid("created_by").references(() => user.id, { onDelete: "set null" }),
    status: text("status").notNull().default("uploaded"),
    /** reading, cleaning or loading while the job runs. */
    stage: text("stage"),
    mapping: jsonb("mapping").$type<ImportMapping>(),
    report: jsonb("report").$type<Record<string, unknown>>(),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [
    index("idx_import_jobs_workspace").on(t.workspaceId, t.createdAt),
    check("import_jobs_status_check", sql`${t.status} in ('uploaded', 'queued', 'running', 'completed', 'failed')`),
  ],
);

/** Uploaded files wait here (as bytes) between upload and import, then are deleted. */
export const importFiles = pgTable(
  "import_files",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: workspaceId(),
    jobId: uuid("job_id")
      .notNull()
      .references(() => importJobs.id, { onDelete: "cascade" }),
    entity: text("entity").notNull(),
    filename: text("filename").notNull(),
    content: bytea("content").notNull(),
    headers: jsonb("headers").$type<string[]>().notNull(),
    rowCount: integer("row_count").notNull(),
  },
  (t) => [uniqueIndex("import_files_job_entity_idx").on(t.jobId, t.entity)],
);

/** A saved page of charts. Private to its workspace through row-level security. */
export const dashboards = pgTable(
  "dashboards",
  {
    workspaceId: workspaceId(),
    id: uuid("id").defaultRandom().notNull(),
    name: text("name").notNull(),
    createdBy: uuid("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.id] })],
);

/**
 * A widget stores a chart *definition* (which metric, how to draw it), never data, so it always
 * shows current numbers when opened.
 */
export const dashboardWidgets = pgTable(
  "dashboard_widgets",
  {
    workspaceId: workspaceId(),
    id: uuid("id").defaultRandom().notNull(),
    dashboardId: uuid("dashboard_id").notNull(),
    metric: text("metric").notNull(),
    chartType: text("chart_type").notNull(),
    limit: integer("limit_n").notNull().default(5),
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.workspaceId, t.id] }),
    foreignKey({ columns: [t.workspaceId, t.dashboardId], foreignColumns: [dashboards.workspaceId, dashboards.id] }).onDelete("cascade"),
    index("idx_widgets_dashboard").on(t.workspaceId, t.dashboardId, t.position),
  ],
);

/**
 * Read-only public links to one dashboard. Like api_keys, the token is shown once and stored as a
 * SHA-256 hash, and the table is looked up by hash before the workspace is known, so it is not
 * behind row-level security: every list or revoke filters by workspace explicitly.
 */
export const shareLinks = pgTable(
  "share_links",
  {
    tokenHash: text("token_hash").primaryKey(),
    workspaceId: workspaceId(),
    dashboardId: uuid("dashboard_id").notNull(),
    createdBy: uuid("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [
    foreignKey({ columns: [t.workspaceId, t.dashboardId], foreignColumns: [dashboards.workspaceId, dashboards.id] }).onDelete("cascade"),
    index("idx_share_links_dashboard").on(t.workspaceId, t.dashboardId),
  ],
);

/**
 * Weekly digest and anomaly alert settings, one row per workspace. The cron job reads every
 * workspace's row without a workspace context, so like api_keys this table is not behind row-level
 * security and every query filters by workspace. The Slack webhook is a credential: it is stored
 * encrypted (AES-256-GCM) and never sent back to the browser.
 */
export const alertSettings = pgTable("alert_settings", {
  workspaceId: workspaceId().primaryKey(),
  enabled: boolean("enabled").notNull().default(false),
  recipients: text("recipients").array().notNull().default(sql`'{}'::text[]`),
  slackWebhookEncrypted: text("slack_webhook_encrypted"),
  lastDigestAt: timestamp("last_digest_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
