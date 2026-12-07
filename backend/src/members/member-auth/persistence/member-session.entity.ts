import { Column, Entity, PrimaryColumn } from "typeorm";

@Entity("member_sessions")
export class MemberSessionEntity {
  @PrimaryColumn("text", { name: "token_hash" })
  tokenHash!: string;

  @Column("uuid", { name: "member_id" })
  memberId!: string;

  @Column("timestamptz", { name: "expires_at" })
  expiresAt!: Date;
}
