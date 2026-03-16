import { DomainError } from "../../core/errors.js";
import type { ID } from "../../core/types.js";
import { AuditService } from "../../core/audit.js";
import type { UserMaster } from "./user.types.js";
import type { UserRepository, OrgUnitLookupRepository } from "./user.service.js";

export interface UserUploadRow {
  rowNumber: number;
  employeeId?: string;
  fullName: string;
  officialEmail: string;
  userType: string;
  status: UserMaster["status"];
  startDate: string;
  endDate?: string;
  primaryUnitId: ID;
}

export interface UserUploadRowError {
  rowNumber: number;
  code: "INVALID_UNIT" | "DUPLICATE_EMPLOYEE_ID" | "INVALID_DATES" | "MISSING_REQUIRED";
  message: string;
}

export interface UserUploadPreview {
  createRows: UserUploadRow[];
  updateRows: UserUploadRow[];
  skippedRows: UserUploadRow[];
  errors: UserUploadRowError[];
}

export class UserUploadService {
  constructor(
    private readonly users: UserRepository,
    private readonly units: OrgUnitLookupRepository,
    private readonly audit: AuditService,
  ) {}

  async preview(tenantId: ID, rows: UserUploadRow[]): Promise<UserUploadPreview> {
    const createRows: UserUploadRow[] = [];
    const updateRows: UserUploadRow[] = [];
    const skippedRows: UserUploadRow[] = [];
    const errors: UserUploadRowError[] = [];

    for (const row of rows) {
      if (!row.fullName || !row.officialEmail || !row.userType || !row.startDate || !row.primaryUnitId) {
        errors.push({ rowNumber: row.rowNumber, code: "MISSING_REQUIRED", message: "Missing required columns" });
        continue;
      }
      if (row.endDate && new Date(row.endDate) < new Date(row.startDate)) {
        errors.push({ rowNumber: row.rowNumber, code: "INVALID_DATES", message: "End date cannot be before start date" });
        continue;
      }
      const assignable = await this.units.isUnitAssignable(tenantId, row.primaryUnitId);
      if (!assignable) {
        errors.push({ rowNumber: row.rowNumber, code: "INVALID_UNIT", message: "Primary unit is invalid/inactive/closed" });
        continue;
      }

      if (row.employeeId) {
        const existing = await this.users.findByEmployeeId(tenantId, row.employeeId);
        if (existing) {
          updateRows.push(row);
          continue;
        }
      }

      createRows.push(row);
    }

    for (const row of rows) {
      if (!createRows.includes(row) && !updateRows.includes(row) && !errors.find((e) => e.rowNumber === row.rowNumber)) {
        skippedRows.push(row);
      }
    }

    return { createRows, updateRows, skippedRows, errors };
  }

  async import(tenantId: ID, actorId: ID, preview: UserUploadPreview): Promise<void> {
    if (preview.errors.length > 0) {
      throw new DomainError("Cannot import with validation errors in preview.");
    }

    await this.audit.record({
      tenantId,
      actorId,
      entity: "UserUploadBatch",
      entityId: crypto.randomUUID(),
      action: "IMPORT_USERS",
      summary: `Imported users: create=${preview.createRows.length}, update=${preview.updateRows.length}, skipped=${preview.skippedRows.length}`,
    });
  }
}
