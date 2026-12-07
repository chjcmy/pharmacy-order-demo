import type { TableOptions } from "typeorm";

export const memberSessionsTable: TableOptions = {
  name: "member_sessions",
  columns: [
    { name: "token_hash", type: "text", isPrimary: true, primaryKeyConstraintName: "member_sessions_pkey" },
    { name: "member_id", type: "uuid" },
    { name: "expires_at", type: "timestamp with time zone" },
  ],
  foreignKeys: [
    { name: "member_sessions_member_id_fkey", columnNames: ["member_id"], referencedTableName: "members", referencedColumnNames: ["id"], onDelete: "CASCADE", onUpdate: "NO ACTION" },
  ],
};
