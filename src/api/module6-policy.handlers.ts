import { DomainError } from "../core/errors.js";
import { PolicyEngineService } from "../modules/module6-policy/policy.service.js";
import type { PolicyClaimContext, PolicyFamily, PolicyVersion, QualificationResult } from "../modules/module6-policy/policy.types.js";
import type { ApiResponse } from "./contracts.js";

export class PolicyHandlers {
  constructor(private readonly service: PolicyEngineService) {}

  async createFamily(family: PolicyFamily, actorId: string): Promise<ApiResponse<null>> {
    try {
      await this.service.createPolicyFamily(family, actorId);
      return { ok: true, data: null };
    } catch (e) {
      return { ok: false, error: e instanceof DomainError ? e.message : "Unknown error" };
    }
  }

  async createVersion(version: PolicyVersion, actorId: string): Promise<ApiResponse<null>> {
    try {
      await this.service.createPolicyVersion(version, actorId);
      return { ok: true, data: null };
    } catch (e) {
      return { ok: false, error: e instanceof DomainError ? e.message : "Unknown error" };
    }
  }

  async evaluateClaim(context: PolicyClaimContext, actorId: string): Promise<ApiResponse<string>> {
    try {
      const run = await this.service.evaluateClaim(context, actorId);
      return { ok: true, data: run.id };
    } catch (e) {
      return { ok: false, error: e instanceof DomainError ? e.message : "Unknown error" };
    }
  }

  async simulateClaim(context: PolicyClaimContext, actorId: string): Promise<ApiResponse<string>> {
    try {
      const run = await this.service.simulateClaim(context, actorId);
      return { ok: true, data: run.id };
    } catch (e) {
      return { ok: false, error: e instanceof DomainError ? e.message : "Unknown error" };
    }
  }

  async overrideResult(runId: string, result: QualificationResult, justification: string, actorId: string): Promise<ApiResponse<string>> {
    try {
      const record = await this.service.applyOverride(runId, result, justification, actorId);
      return { ok: true, data: record.id };
    } catch (e) {
      return { ok: false, error: e instanceof DomainError ? e.message : "Unknown error" };
    }
  }
}
