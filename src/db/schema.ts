import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  name: text("name").notNull(),
  npm: text("npm").notNull().unique(),
  prodi: text("prodi").notNull(),
  angkatan: integer("angkatan").notNull(),
  jenjang: text("jenjang", { enum: ["S1", "D3"] }).notNull(),
  role: text("role", { enum: ["student", "admin"] }).notNull().default("student"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

export const sessions = sqliteTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("sessions_user_id_idx").on(table.userId),
    index("sessions_expires_at_idx").on(table.expiresAt),
  ]
);

export const activityEntries = sqliteTable(
  "activity_entries",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kategori: text("kategori", { enum: ["wajib", "pilihan"] }).notNull(),
    catalogKey: text("catalog_key").notNull(),
    bidangId: integer("bidang_id"),
    kegiatanId: integer("kegiatan_id").notNull(),
    tingkatId: integer("tingkat_id"),
    partisipasiId: integer("partisipasi_id"),
    tahunAjaran: integer("tahun_ajaran").notNull(),
    semesterIndex: integer("semester_index").notNull(),
    namaKegiatan: text("nama_kegiatan").notNull(),
    lokasi: text("lokasi").notNull(),
    bobot: integer("bobot").notNull(),
    trustStatus: text("trust_status", {
      enum: ["simulation", "pending", "verified", "rejected"],
    })
      .notNull()
      .default("simulation"),
    sudahInputResmi: integer("sudah_input_resmi", { mode: "boolean" })
      .notNull()
      .default(false),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("activity_entries_user_id_idx").on(table.userId),
    index("activity_entries_user_trust_idx").on(table.userId, table.trustStatus),
  ]
);

export const proofFiles = sqliteTable(
  "proof_files",
  {
    id: text("id").primaryKey(),
    activityEntryId: text("activity_entry_id")
      .notNull()
      .references(() => activityEntries.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    r2Key: text("r2_key").notNull().unique(),
    originalFilename: text("original_filename").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    sha256: text("sha256").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("proof_files_activity_entry_id_idx").on(table.activityEntryId),
    index("proof_files_user_sha256_idx").on(table.userId, table.sha256),
  ]
);

export const entryReports = sqliteTable(
  "entry_reports",
  {
    id: text("id").primaryKey(),
    activityEntryId: text("activity_entry_id")
      .notNull()
      .references(() => activityEntries.id, { onDelete: "cascade" }),
    reporterUserId: text("reporter_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    reason: text("reason").notNull(),
    status: text("status", { enum: ["open", "resolved", "dismissed"] })
      .notNull()
      .default("open"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("entry_reports_activity_entry_id_idx").on(table.activityEntryId),
    index("entry_reports_status_idx").on(table.status),
  ]
);

export const moderationLogs = sqliteTable(
  "moderation_logs",
  {
    id: text("id").primaryKey(),
    activityEntryId: text("activity_entry_id")
      .notNull()
      .references(() => activityEntries.id, { onDelete: "cascade" }),
    adminUserId: text("admin_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    previousStatus: text("previous_status", {
      enum: ["simulation", "pending", "verified", "rejected"],
    }).notNull(),
    newStatus: text("new_status", {
      enum: ["simulation", "pending", "verified", "rejected"],
    }).notNull(),
    note: text("note"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("moderation_logs_activity_entry_id_idx").on(table.activityEntryId),
    index("moderation_logs_admin_user_id_idx").on(table.adminUserId),
  ]
);

export type UserRow = typeof users.$inferSelect;
export type NewUserRow = typeof users.$inferInsert;
export type SessionRow = typeof sessions.$inferSelect;
export type ActivityEntryRow = typeof activityEntries.$inferSelect;
export type ProofFileRow = typeof proofFiles.$inferSelect;
export type EntryReportRow = typeof entryReports.$inferSelect;
export type ModerationLogRow = typeof moderationLogs.$inferSelect;
