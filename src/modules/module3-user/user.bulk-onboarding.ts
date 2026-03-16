import { AuditService } from "../../core/audit.js";
import { DomainError } from "../../core/errors.js";
import type { ID } from "../../core/types.js";
import type { UserMaster, UserStatus } from "./user.types.js";

export interface BulkOnboardingRow {
  rowNumber: number;
  fullName: string;
  officialEmail: string;
  userType: string;
  status: UserStatus;
  designation?: string;
  employeeId?: string;
  primaryUnitCode: string;
  secondaryUnitCodes?: string[];
  roleCode?: string;
  roleUnitCode?: string;
  startDate: string;
  endDate?: string;
}

export interface BulkOnboardingRowResult {
  rowNumber: number;
  action: "CREATE" | "UPDATE" | "SKIP";
  employeeId: string;
}

export interface BulkOnboardingRowError {
  rowNumber: number;
  code:
    | "MISSING_REQUIRED"
    | "INVALID_DATES"
    | "INVALID_UNIT_CODE"
    | "INVALID_ROLE_CODE"
    | "ROLE_UNIT_MISMATCH"
    | "DUPLICATE_EMAIL";
  message: string;
}

export interface BulkOnboardingPreview {
  results: BulkOnboardingRowResult[];
  errors: BulkOnboardingRowError[];
}

export interface BulkOnboardingRepository {
  findUserByEmail(tenantId: ID, email: string): Promise<UserMaster | null>;
  isUnitCodeAssignable(tenantId: ID, unitCode: string): Promise<boolean>;
  roleCodeExists(tenantId: ID, roleCode: string): Promise<boolean>;
  roleAllowedInUnitType?(tenantId: ID, roleCode: string, unitCode: string): Promise<boolean>;
  generateNextEmployeeId(tenantId: ID): Promise<string>;
}

export class UserBulkOnboardingService {
  constructor(private readonly repo: BulkOnboardingRepository, private readonly audit: AuditService) {}

  async preview(tenantId: ID, rows: BulkOnboardingRow[]): Promise<BulkOnboardingPreview> {
    const errors: BulkOnboardingRowError[] = [];
    const results: BulkOnboardingRowResult[] = [];

    for (const row of rows) {
      if (!row.fullName || !row.officialEmail || !row.userType || !row.primaryUnitCode || !row.startDate) {
        errors.push({ rowNumber: row.rowNumber, code: "MISSING_REQUIRED", message: "Missing mandatory fields" });
        continue;
      }
      if (row.endDate && new Date(row.endDate) < new Date(row.startDate)) {
        errors.push({ rowNumber: row.rowNumber, code: "INVALID_DATES", message: "End date cannot be before start date" });
        continue;
      }
      const primaryOk = await this.repo.isUnitCodeAssignable(tenantId, row.primaryUnitCode);
      if (!primaryOk) {
        errors.push({ rowNumber: row.rowNumber, code: "INVALID_UNIT_CODE", message: `Invalid primary unit code: ${row.primaryUnitCode}` });
        continue;
      }
      if (row.secondaryUnitCodes) {
        for (const code of row.secondaryUnitCodes) {
          const ok = await this.repo.isUnitCodeAssignable(tenantId, code);
          if (!ok) {
            errors.push({ rowNumber: row.rowNumber, code: "INVALID_UNIT_CODE", message: `Invalid secondary unit code: ${code}` });
            continue;
          }
        }
      }
      if (row.roleCode) {
        const roleExists = await this.repo.roleCodeExists(tenantId, row.roleCode);
        if (!roleExists) {
          errors.push({ rowNumber: row.rowNumber, code: "INVALID_ROLE_CODE", message: `Invalid role code: ${row.roleCode}` });
          continue;
        }
        if (row.roleUnitCode) {
          const roleUnitOk = await this.repo.isUnitCodeAssignable(tenantId, row.roleUnitCode);
          if (!roleUnitOk) {
            errors.push({ rowNumber: row.rowNumber, code: "INVALID_UNIT_CODE", message: `Invalid role unit code: ${row.roleUnitCode}` });
            continue;
          }
          if (this.repo.roleAllowedInUnitType) {
            const allowed = await this.repo.roleAllowedInUnitType(tenantId, row.roleCode, row.roleUnitCode);
            if (!allowed) {
              errors.push({ rowNumber: row.rowNumber, code: "ROLE_UNIT_MISMATCH", message: "Role is not allowed for selected role unit" });
              continue;
            }
          }
        }
      }

      const existing = await this.repo.findUserByEmail(tenantId, row.officialEmail.toLowerCase());
      const employeeId = row.employeeId ?? (existing?.employeeId ?? (await this.repo.generateNextEmployeeId(tenantId)));
      if (!employeeId) {
        errors.push({ rowNumber: row.rowNumber, code: "DUPLICATE_EMAIL", message: "Unable to generate employee ID" });
        continue;
      }

      results.push({
        rowNumber: row.rowNumber,
        action: existing ? "UPDATE" : "CREATE",
        employeeId,
      });
    }

    return { results, errors };
  }

  async commit(tenantId: ID, actorId: ID, preview: BulkOnboardingPreview): Promise<void> {
    if (preview.errors.length > 0) throw new DomainError("Fix preview errors before commit.");
    await this.audit.record({
      tenantId,
      actorId,
      entity: "UserBulkOnboardingBatch",
      entityId: crypto.randomUUID(),
      action: "COMMIT",
      summary: `Committed bulk onboarding rows=${preview.results.length}`,
    });
  }
}
