import { DomainError } from "../../core/errors.js";
import type { ID } from "../../core/types.js";
import { AuditService } from "../../core/audit.js";
import type {
  AccountInvitation,
  AccountStatus,
  AuthIdentity,
  AuthProvider,
  PasswordResetToken,
  SessionRecord,
} from "./auth.types.js";

function hashPassword(value: string): string {
  return `hashed:${value}`;
}

function verifyPassword(plain: string, hash: string): boolean {
  return hash === hashPassword(plain);
}

export interface AuthRepository {
  findIdentityByEmail(tenantId: ID, email: string): Promise<AuthIdentity | null>;
  findIdentityById(identityId: ID): Promise<AuthIdentity | null>;
  saveIdentity(identity: AuthIdentity): Promise<void>;

  saveInvitation(invite: AccountInvitation): Promise<void>;
  findInvitationByToken(token: string): Promise<AccountInvitation | null>;

  saveProviderLink(identityId: ID, provider: Exclude<AuthProvider, "password">, providerSubject: string): Promise<void>;

  savePasswordResetToken(token: PasswordResetToken): Promise<void>;
  findPasswordResetToken(token: string): Promise<PasswordResetToken | null>;

  saveSession(session: SessionRecord): Promise<void>;
  findSessionByKey(sessionKey: string): Promise<SessionRecord | null>;
}

export interface UserLookupRepository {
  userExists(tenantId: ID, userId: ID): Promise<boolean>;
}

export class AuthService {
  constructor(
    private readonly authRepo: AuthRepository,
    private readonly users: UserLookupRepository,
    private readonly audit: AuditService,
  ) {}

  async inviteUser(tenantId: ID, userId: ID, email: string, actorId: ID): Promise<AccountInvitation> {
    const exists = await this.users.userExists(tenantId, userId);
    if (!exists) throw new DomainError("User must exist before account invitation.");

    const invitation: AccountInvitation = {
      id: crypto.randomUUID(),
      tenantId,
      userId,
      token: crypto.randomUUID(),
      email,
      expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24).toISOString(),
    };

    const existingIdentity = await this.authRepo.findIdentityByEmail(tenantId, email);
    if (!existingIdentity) {
      await this.authRepo.saveIdentity({
        id: crypto.randomUUID(),
        tenantId,
        userId,
        email,
        status: "INVITED",
      });
    }

    await this.authRepo.saveInvitation(invitation);
    await this.audit.record({
      tenantId,
      actorId,
      entity: "AccountInvitation",
      entityId: invitation.id,
      action: "INVITE",
      summary: `Invited user ${userId} (${email})`,
    });

    return invitation;
  }

  async activateAccount(token: string, password: string, actorId: ID): Promise<void> {
    const invitation = await this.authRepo.findInvitationByToken(token);
    if (!invitation) throw new DomainError("Invitation token is invalid.");
    if (invitation.acceptedAt) throw new DomainError("Invitation already used.");
    if (new Date(invitation.expiresAt).getTime() < Date.now()) throw new DomainError("Invitation expired.");

    const identity = await this.authRepo.findIdentityByEmail(invitation.tenantId, invitation.email);
    if (!identity) throw new DomainError("Auth identity not found for invitation.");

    identity.status = "ACTIVE";
    identity.passwordHash = hashPassword(password);
    invitation.acceptedAt = new Date().toISOString();

    await this.authRepo.saveIdentity(identity);
    await this.authRepo.saveInvitation(invitation);

    await this.audit.record({
      tenantId: invitation.tenantId,
      actorId,
      entity: "AuthIdentity",
      entityId: identity.id,
      action: "ACTIVATE",
      summary: `Activated account for user ${identity.userId}`,
    });
  }

  async loginWithPassword(tenantId: ID, email: string, password: string, actorId: ID): Promise<SessionRecord> {
    const identity = await this.authRepo.findIdentityByEmail(tenantId, email);
    if (!identity) throw new DomainError("Invalid credentials.");
    this.assertAllowedStatus(identity.status);
    if (!identity.passwordHash || !verifyPassword(password, identity.passwordHash)) {
      throw new DomainError("Invalid credentials.");
    }

    const session: SessionRecord = {
      id: crypto.randomUUID(),
      identityId: identity.id,
      sessionKey: crypto.randomUUID(),
      expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 8).toISOString(),
    };

    await this.authRepo.saveSession(session);
    await this.audit.record({
      tenantId,
      actorId,
      entity: "SessionRecord",
      entityId: session.id,
      action: "LOGIN",
      summary: `User ${identity.userId} logged in`,
    });

    return session;
  }

  async logout(tenantId: ID, sessionKey: string, actorId: ID): Promise<void> {
    const session = await this.authRepo.findSessionByKey(sessionKey);
    if (!session) return;
    session.revokedAt = new Date().toISOString();
    await this.authRepo.saveSession(session);
    await this.audit.record({
      tenantId,
      actorId,
      entity: "SessionRecord",
      entityId: session.id,
      action: "LOGOUT",
      summary: "Session revoked",
    });
  }

  async requestPasswordReset(tenantId: ID, email: string, actorId: ID): Promise<PasswordResetToken | null> {
    const identity = await this.authRepo.findIdentityByEmail(tenantId, email);
    if (!identity || identity.status !== "ACTIVE") return null;

    const token: PasswordResetToken = {
      id: crypto.randomUUID(),
      identityId: identity.id,
      token: crypto.randomUUID(),
      expiresAt: new Date(Date.now() + 1000 * 60 * 20).toISOString(),
    };

    await this.authRepo.savePasswordResetToken(token);
    await this.audit.record({
      tenantId,
      actorId,
      entity: "PasswordResetToken",
      entityId: token.id,
      action: "REQUEST_PASSWORD_RESET",
      summary: `Password reset requested for ${email}`,
    });
    return token;
  }

  async resetPassword(resetToken: string, newPassword: string, actorId: ID): Promise<void> {
    const token = await this.authRepo.findPasswordResetToken(resetToken);
    if (!token) throw new DomainError("Reset token invalid.");
    if (token.usedAt) throw new DomainError("Reset token already used.");
    if (new Date(token.expiresAt).getTime() < Date.now()) throw new DomainError("Reset token expired.");

    const identity = await this.authRepo.findIdentityById(token.identityId);
    if (!identity) throw new DomainError("Identity not found for reset token.");
    this.assertAllowedStatus(identity.status);

    identity.passwordHash = hashPassword(newPassword);
    token.usedAt = new Date().toISOString();
    await this.authRepo.saveIdentity(identity);
    await this.authRepo.savePasswordResetToken(token);

    await this.audit.record({
      tenantId: identity.tenantId,
      actorId,
      entity: "AuthIdentity",
      entityId: identity.id,
      action: "RESET_PASSWORD",
      summary: `Password reset completed for ${identity.email}`,
    });
  }

  async linkSocialProvider(
    tenantId: ID,
    email: string,
    provider: Exclude<AuthProvider, "password">,
    providerSubject: string,
    actorId: ID,
  ): Promise<void> {
    const identity = await this.authRepo.findIdentityByEmail(tenantId, email);
    if (!identity) throw new DomainError("Social login cannot auto-create institutional account.");
    this.assertAllowedStatus(identity.status);

    await this.authRepo.saveProviderLink(identity.id, provider, providerSubject);
    await this.audit.record({
      tenantId,
      actorId,
      entity: "AuthProviderLink",
      entityId: identity.id,
      action: "LINK_SOCIAL",
      summary: `Linked ${provider} for ${email}`,
    });
  }

  private assertAllowedStatus(status: AccountStatus): void {
    if (status === "BLOCKED" || status === "INACTIVE" || status === "INVITED") {
      throw new DomainError(`Account is not active (${status}).`);
    }
  }
}
