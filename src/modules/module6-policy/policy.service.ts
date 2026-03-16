import { AuditService } from "../../core/audit.js";
import { DomainError } from "../../core/errors.js";
import type { ID } from "../../core/types.js";
import type {
  BenefitOutcome,
  BenefitRule,
  CapRule,
  DistributionRule,
  PolicyAchievementBinding,
  PolicyClaimContext,
  PolicyEvaluationRun,
  PolicyEvaluationTrace,
  PolicyFamily,
  PolicyOverrideRecord,
  PolicyScope,
  PolicyVersion,
  QualificationResult,
  QualificationRule,
} from "./policy.types.js";

export interface PolicyRepository {
  findPolicyFamilyByCode(tenantId: ID, code: string): Promise<PolicyFamily | null>;
  savePolicyFamily(family: PolicyFamily): Promise<void>;
  findPolicyVersionByCode(tenantId: ID, policyFamilyId: ID, versionCode: string): Promise<PolicyVersion | null>;
  savePolicyVersion(version: PolicyVersion): Promise<void>;
  listActivePolicyVersions(tenantId: ID, achievementType: string): Promise<PolicyVersion[]>;
  listPolicyScopes(policyVersionId: ID): Promise<PolicyScope[]>;
  savePolicyScope(scope: PolicyScope): Promise<void>;
  saveAchievementBinding(binding: PolicyAchievementBinding): Promise<void>;
  findBindingByAchievement(policyVersionId: ID, achievementType: string): Promise<PolicyAchievementBinding | null>;
  saveQualificationRule(rule: QualificationRule): Promise<void>;
  listQualificationRules(bindingId: ID): Promise<QualificationRule[]>;
  saveBenefitRule(rule: BenefitRule): Promise<void>;
  listBenefitRules(bindingId: ID): Promise<BenefitRule[]>;
  saveDistributionRule(rule: DistributionRule): Promise<void>;
  findDistributionRule(bindingId: ID): Promise<DistributionRule | null>;
  saveCapRule(rule: CapRule): Promise<void>;
  listCapRules(bindingId: ID): Promise<CapRule[]>;
  getClaimCountForClaimantInYear(tenantId: ID, claimantUserId: ID, year: number): Promise<number>;
  getApprovedBenefitTotalForClaimantInYear(tenantId: ID, claimantUserId: ID, year: number): Promise<number>;
  saveEvaluationRun(run: PolicyEvaluationRun): Promise<void>;
  findEvaluationRunById(runId: ID): Promise<PolicyEvaluationRun | null>;
  saveOverrideRecord(record: PolicyOverrideRecord): Promise<void>;
  claimKeyExists(tenantId: ID, achievementType: string, claimKey: string): Promise<boolean>;
}

function overlaps(aStart: string, aEnd: string | undefined, bStart: string, bEnd: string | undefined): boolean {
  const as = new Date(aStart).getTime();
  const ae = aEnd ? new Date(aEnd).getTime() : Number.POSITIVE_INFINITY;
  const bs = new Date(bStart).getTime();
  const be = bEnd ? new Date(bEnd).getTime() : Number.POSITIVE_INFINITY;
  return Math.max(as, bs) <= Math.min(ae, be);
}

export class PolicyEngineService {
  constructor(private readonly repo: PolicyRepository, private readonly audit: AuditService) {}

  async createPolicyFamily(family: PolicyFamily, actorId: ID): Promise<void> {
    const existing = await this.repo.findPolicyFamilyByCode(family.tenantId, family.code);
    if (existing) throw new DomainError(`Policy family code already exists: ${family.code}`);
    await this.repo.savePolicyFamily(family);
    await this.audit.record({ tenantId: family.tenantId, actorId, entity: "PolicyFamily", entityId: family.id, action: "CREATE", summary: `Created policy family ${family.code}` });
  }

  async createPolicyVersion(version: PolicyVersion, actorId: ID): Promise<void> {
    if (new Date(version.effectiveFrom).toString() === "Invalid Date") throw new DomainError("Invalid effectiveFrom date");
    if (version.effectiveTo && new Date(version.effectiveTo).getTime() < new Date(version.effectiveFrom).getTime()) {
      throw new DomainError("effectiveTo cannot be before effectiveFrom");
    }
    const existing = await this.repo.findPolicyVersionByCode(version.tenantId, version.policyFamilyId, version.versionCode);
    if (existing) throw new DomainError(`Policy version code already exists: ${version.versionCode}`);
    await this.repo.savePolicyVersion(version);
    await this.audit.record({ tenantId: version.tenantId, actorId, entity: "PolicyVersion", entityId: version.id, action: "CREATE", summary: `Created policy version ${version.versionCode}` });
  }

  async activatePolicyVersion(tenantId: ID, version: PolicyVersion, achievementTypes: string[], actorId: ID): Promise<void> {
    for (const achievementType of achievementTypes) {
      const actives = await this.repo.listActivePolicyVersions(tenantId, achievementType);
      for (const active of actives) {
        if (active.id === version.id) continue;
        if (!overlaps(active.effectiveFrom, active.effectiveTo, version.effectiveFrom, version.effectiveTo)) continue;
        const unresolved = version.precedencePriority === undefined && active.precedencePriority === undefined;
        if (unresolved) throw new DomainError(`Overlapping active policy versions without precedence for ${achievementType}`);
      }
    }
    await this.repo.savePolicyVersion({ ...version, status: "ACTIVE", activationDate: new Date().toISOString() });
    await this.audit.record({ tenantId, actorId, entity: "PolicyVersion", entityId: version.id, action: "ACTIVATE", summary: `Activated policy version ${version.versionCode}` });
  }

  async bindAchievement(binding: PolicyAchievementBinding, actorId: ID): Promise<void> {
    if (!binding.governingDateField.trim()) throw new DomainError("governingDateField is required");
    if (binding.workflowEnabled && !binding.workflowTemplateId) throw new DomainError("workflowTemplateId is required when workflow is enabled");
    if (binding.evidenceRequired && binding.allowedEvidenceExtensions.length === 0) {
      throw new DomainError("allowedEvidenceExtensions is required when evidence is mandatory");
    }
    await this.repo.saveAchievementBinding(binding);
    await this.audit.record({ tenantId: binding.tenantId, actorId, entity: "PolicyAchievementBinding", entityId: binding.id, action: "UPSERT", summary: `Bound ${binding.achievementType} to policy version` });
  }

  async addQualificationRule(rule: QualificationRule, actorId: ID): Promise<void> {
    await this.repo.saveQualificationRule(rule);
    await this.audit.record({ tenantId: rule.tenantId, actorId, entity: "QualificationRule", entityId: rule.id, action: "CREATE", summary: `Added qualification rule ${rule.ruleCode}` });
  }

  async addBenefitRule(rule: BenefitRule, actorId: ID): Promise<void> {
    if (rule.value < 0) throw new DomainError("Benefit value cannot be negative");
    await this.repo.saveBenefitRule(rule);
    await this.audit.record({ tenantId: rule.tenantId, actorId, entity: "BenefitRule", entityId: rule.id, action: "CREATE", summary: `Added benefit rule ${rule.benefitType}` });
  }

  async setDistributionRule(rule: DistributionRule, actorId: ID): Promise<void> {
    await this.repo.saveDistributionRule(rule);
    await this.audit.record({ tenantId: rule.tenantId, actorId, entity: "DistributionRule", entityId: rule.id, action: "UPSERT", summary: `Distribution set: ${rule.model}` });
  }

  async addCapRule(rule: CapRule, actorId: ID): Promise<void> {
    if (rule.threshold < 0) throw new DomainError("Cap threshold cannot be negative");
    await this.repo.saveCapRule(rule);
    await this.audit.record({ tenantId: rule.tenantId, actorId, entity: "CapRule", entityId: rule.id, action: "CREATE", summary: `Added cap ${rule.capKey}` });
  }

  async evaluateClaim(context: PolicyClaimContext, actorId: ID, persist = true): Promise<PolicyEvaluationRun> {
    const resolved = await this.resolvePolicyVersion(context);
    const binding = await this.repo.findBindingByAchievement(resolved.id, context.achievementType);
    if (!binding) throw new DomainError("No policy binding found for achievement type.");
    if (!context.governingDate) throw new DomainError("Governing date is required.");

    const resignedStatuses = new Set(["RELIEVED", "RETIRED", "INACTIVE"]);
    if (resignedStatuses.has(context.claimantStatus)) {
      if (binding.resignationAchievementPolicy === "DISALLOW") {
        throw new DomainError("Claimant is resigned/inactive and policy disallows post-resignation achievements.");
      }
      if (binding.resignationAchievementPolicy === "ALLOW_IF_ACTIVE_ON_GOVERNING_DATE" && !context.claimantWasActiveOnGoverningDate) {
        throw new DomainError("Claimant must be active on governing date for post-resignation capture.");
      }
    }

    if (binding.evidenceRequired) {
      const evidence = context.evidenceFiles ?? [];
      if (evidence.length === 0) throw new DomainError("At least one proof attachment is required by policy.");

      const allowed = new Set(binding.allowedEvidenceExtensions.map((ext) => ext.toLowerCase().replace(/^\./, "")));
      for (const file of evidence) {
        const ext = file.extension.toLowerCase().replace(/^\./, "");
        if (!allowed.has(ext)) {
          throw new DomainError(`Unsupported proof attachment extension: ${file.extension}`);
        }
      }
    }

    if (context.doiOrKey) {
      const duplicate = await this.repo.claimKeyExists(context.tenantId, context.achievementType, context.doiOrKey);
      if (duplicate && binding.duplicatePolicyBehavior === "BLOCK") throw new DomainError("Duplicate achievement key detected.");
    }

    const rules = await this.repo.listQualificationRules(binding.id);
    if (binding.qualificationRequired && rules.length === 0) {
      throw new DomainError("At least one qualification rule is required when qualificationRequired=true.");
    }

    const matchedRules: string[] = [];
    const failedRules: string[] = [];
    const warnings: string[] = [];
    const capsTriggered: string[] = [];
    let qualification: QualificationResult = "QUALIFIED";

    for (const rule of rules) {
      const passed = this.evaluateRule(rule, context);
      if (passed) {
        matchedRules.push(rule.ruleCode);
        continue;
      }
      failedRules.push(rule.ruleCode);
      if (rule.severity === "WARN") {
        warnings.push(rule.explanation);
        if (qualification === "QUALIFIED") qualification = "PARTIALLY_QUALIFIED";
      } else {
        qualification = rule.failureAction;
      }
    }

    const benefitRules = qualification === "REJECTED" ? [] : await this.repo.listBenefitRules(binding.id);
    let benefits = this.computeBenefits(
      benefitRules,
      context,
      binding,
      (await this.repo.findDistributionRule(binding.id)) ?? {
        id: `${binding.id}:default`,
        tenantId: binding.tenantId,
        policyBindingId: binding.id,
        model: "EQUAL_INTERNAL",
        excludeExternalContributors: true,
      },
    );

    const capRules = await this.repo.listCapRules(binding.id);
    const year = new Date(context.governingDate).getUTCFullYear();
    for (const cap of capRules) {
      if (cap.capKey === "CLAIMANT_ANNUAL_COUNT") {
        const count = await this.repo.getClaimCountForClaimantInYear(context.tenantId, context.claimantUserId, year);
        if (count + 1 > cap.threshold) {
          capsTriggered.push(cap.capKey);
          if (cap.actionOnBreach === "REJECT") {
            qualification = "REJECTED";
            benefits = [];
          } else if (cap.actionOnBreach === "HOLD") {
            qualification = "HELD";
          }
        }
      }
      if (cap.capKey === "CLAIMANT_ANNUAL_AMOUNT") {
        const used = await this.repo.getApprovedBenefitTotalForClaimantInYear(context.tenantId, context.claimantUserId, year);
        const thisAmount = benefits.reduce((a, b) => a + b.amount, 0);
        if (used + thisAmount > cap.threshold) {
          capsTriggered.push(cap.capKey);
          if (cap.actionOnBreach === "REJECT") {
            qualification = "REJECTED";
            benefits = [];
          } else if (cap.actionOnBreach === "HOLD") {
            qualification = "HELD";
          } else if (cap.actionOnBreach === "REDUCE") {
            const remaining = Math.max(0, cap.threshold - used);
            const ratio = thisAmount === 0 ? 0 : remaining / thisAmount;
            benefits = benefits.map((b) => ({ ...b, amount: Number((b.amount * ratio).toFixed(2)) }));
          }
        }
      }
    }

    const trace: PolicyEvaluationTrace = {
      policyVersionId: resolved.id,
      policyBindingId: binding.id,
      matchedRules,
      failedRules,
      warnings,
      capsTriggered,
      workflowTemplateId: binding.workflowTemplateId,
    };

    const run: PolicyEvaluationRun = {
      id: `${context.claimId}:run:${Date.now()}`,
      tenantId: context.tenantId,
      claimId: context.claimId,
      policyVersionId: resolved.id,
      qualificationResult: qualification,
      benefits,
      trace,
      policySnapshot: JSON.stringify({ version: resolved, binding, rules, benefitRules, capRules }),
      createdAt: new Date().toISOString(),
    };

    if (persist) {
      await this.repo.saveEvaluationRun(run);
      await this.audit.record({ tenantId: context.tenantId, actorId, entity: "PolicyEvaluationRun", entityId: run.id, action: "EVALUATE", summary: `Evaluated claim ${context.claimId} with ${resolved.versionCode}` });
    }
    return run;
  }

  async simulateClaim(context: PolicyClaimContext, actorId: ID): Promise<PolicyEvaluationRun> {
    return this.evaluateClaim(context, actorId, false);
  }

  async applyOverride(evaluationRunId: ID, overrideResult: QualificationResult, justification: string, actorId: ID): Promise<PolicyOverrideRecord> {
    if (!justification.trim()) throw new DomainError("Override justification is required.");
    const run = await this.repo.findEvaluationRunById(evaluationRunId);
    if (!run) throw new DomainError("Evaluation run not found.");

    const record: PolicyOverrideRecord = {
      id: `${evaluationRunId}:ovr:${Date.now()}`,
      tenantId: run.tenantId,
      evaluationRunId,
      actorId,
      originalResult: run.qualificationResult,
      overrideResult,
      justification,
      createdAt: new Date().toISOString(),
    };

    await this.repo.saveOverrideRecord(record);
    await this.audit.record({ tenantId: run.tenantId, actorId, entity: "PolicyOverrideRecord", entityId: record.id, action: "OVERRIDE", summary: `Overrode run ${evaluationRunId} to ${overrideResult}` });
    return record;
  }

  private async resolvePolicyVersion(context: PolicyClaimContext): Promise<PolicyVersion> {
    const candidates = (await this.repo.listActivePolicyVersions(context.tenantId, context.achievementType)).filter((v) => {
      const t = new Date(context.governingDate).getTime();
      const s = new Date(v.effectiveFrom).getTime();
      const e = v.effectiveTo ? new Date(v.effectiveTo).getTime() : Number.POSITIVE_INFINITY;
      return t >= s && t <= e;
    });

    if (candidates.length === 0) throw new DomainError("No active policy version found for governing date.");

    const scored = await Promise.all(candidates.map(async (version) => {
      const scopes = await this.repo.listPolicyScopes(version.id);
      const scopeSpecificity = scopes.length === 0 ? 0 : scopes.reduce((acc, s) => {
        let score = acc;
        if (s.departmentId && s.departmentId === context.unitId) score += 4;
        if (s.schoolId) score += 2;
        if (s.campusId) score += 1;
        return score;
      }, 0);
      return { version, score: scopeSpecificity, priority: version.precedencePriority ?? 0, activation: new Date(version.activationDate ?? 0).getTime() };
    }));

    scored.sort((a, b) => b.score - a.score || b.priority - a.priority || b.activation - a.activation);
    return scored[0].version;
  }

  private evaluateRule(rule: QualificationRule, context: PolicyClaimContext): boolean {
    if (rule.ruleType === "EMPLOYEE_STATUS") {
      if (rule.operator === "IN") {
        const allowed = rule.parameter.split(",").map((x) => x.trim());
        return allowed.includes(context.claimantStatus);
      }
      return context.claimantStatus === rule.parameter;
    }

    if (rule.ruleType === "METADATA") {
      const [field, expected = ""] = rule.parameter.split(":");
      const value = context.metadata[field];
      if (rule.operator === "EXISTS") return value !== undefined && value !== null && value !== "";
      if (rule.operator === "EQ") return String(value) === expected;
      if (rule.operator === "IN") return expected.split("|").includes(String(value));
      if (rule.operator === "GTE") return Number(value) >= Number(expected);
      if (rule.operator === "LTE") return Number(value) <= Number(expected);
    }

    return true;
  }

  private computeBenefits(
    rules: BenefitRule[],
    context: PolicyClaimContext,
    binding: PolicyAchievementBinding,
    distribution: DistributionRule,
  ): BenefitOutcome[] {
    if (!binding.benefitsEnabled) return [];

    return rules.map((r) => {
      const base = r.value;
      if (!binding.distributionEnabled) return { benefitType: r.benefitType, amount: base };

      const contributorPool = distribution.excludeExternalContributors
        ? context.contributors.filter((c) => c.isInternal)
        : context.contributors;

      if (distribution.model === "CLAIMANT_ONLY") {
        return { benefitType: r.benefitType, amount: base, perContributor: { [context.claimantUserId]: base } };
      }

      if (distribution.model === "WEIGHTED_AUTHOR") {
        const specials = contributorPool.filter((c) => c.role === "FIRST" || c.role === "CORRESPONDING");
        const regular = contributorPool.filter((c) => c.role !== "FIRST" && c.role !== "CORRESPONDING");
        const specialPool = base * 0.7;
        const regularPool = base * 0.3;
        const perContributor: Record<string, number> = {};

        if (specials.length > 0) {
          const eachSpecial = Number((specialPool / specials.length).toFixed(2));
          for (const c of specials) if (c.userId) perContributor[c.userId] = Number(((perContributor[c.userId] ?? 0) + eachSpecial).toFixed(2));
        }
        if (regular.length > 0) {
          const eachRegular = Number((regularPool / regular.length).toFixed(2));
          for (const c of regular) if (c.userId) perContributor[c.userId] = Number(((perContributor[c.userId] ?? 0) + eachRegular).toFixed(2));
        }

        return { benefitType: r.benefitType, amount: base, perContributor };
      }

      const each = contributorPool.length === 0 ? 0 : Number((base / contributorPool.length).toFixed(2));
      const perContributor: Record<string, number> = {};
      for (const c of contributorPool) if (c.userId) perContributor[c.userId] = each;
      return { benefitType: r.benefitType, amount: base, perContributor };
    });
  }
}
