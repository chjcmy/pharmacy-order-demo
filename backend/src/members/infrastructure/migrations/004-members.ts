import type { Migration } from "../../../database/migrate";

export const membersMigration: Migration = {
  id: "004-members",
  sql: `
        CREATE TABLE IF NOT EXISTS members (
          id uuid PRIMARY KEY,
          email text NOT NULL UNIQUE,
          pharmacy_name text NOT NULL,
          password_hash text NOT NULL,
          created_at timestamptz NOT NULL DEFAULT now()
        );
        CREATE TABLE IF NOT EXISTS member_sessions (
          token_hash text PRIMARY KEY,
          member_id uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
          expires_at timestamptz NOT NULL
        );
        `,
};
