import type { ID } from "../../core/types.js";

export type AccountStatus = "INVITED" | "ACTIVE" | "INACTIVE" | "BLOCKED";
export type AuthProvider = "password" | "google" | "microsoft";

export interface AuthIdentity {
  id: ID;
  tenantId: ID;
  userId: ID;
  email: string;
  passwordHash?: string;
  status: AccountStatus;
}

export interface AccountInvitation {
  id: ID;
  tenantId: ID;
  userId: ID;
  token: string;
  email: string;
  expiresAt: string;
  acceptedAt?: string;
}

export interface PasswordResetToken {
  id: ID;
  identityId: ID;
  token: string;
  expiresAt: string;
  usedAt?: string;
}

export interface SessionRecord {
  id: ID;
  identityId: ID;
  sessionKey: string;
  expiresAt: string;
  revokedAt?: string;
}
