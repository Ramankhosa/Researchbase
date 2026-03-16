import type { ID } from "../../core/types.js";

export type PolicyVersionStatus = "DRAFT" | "ACTIVE" | "RETIRED" | "SUPERSEDED";
export type QualificationResult = "QUALIFIED" | "PARTIALLY_QUALIFIED" | "REJECTED" | "MANUAL_REVIEW" | "HELD";
export type BenefitType = "CASH" | "POINTS" | "LEAVE" | "APPRAISAL" | "BADGE" | "NON_FINANCIAL";
export type CapAction = "REJECT" | "HOLD" | "REDUCE";
export type ResignationAchievementPolicy = "DISALLOW" | "ALLOW_ANYTIME" | "ALLOW_IF_ACTIVE_ON_GOVERNING_DATE";

export interface PolicyFamily {
  id: ID;
  tenantId: ID;
  code: string;
  name: string;
  description?: string;
  isActive: boolean;
}

export interface PolicyVersion {
  id: ID;
  tenantId: ID;
  policyFamilyId: ID;
  versionCode: string;
  versionName: string;
  effectiveFrom: string;
  effectiveTo?: string;
  status: PolicyVersionStatus;
  precedencePriority?: number;
  activationDate?: string;
}

export interface PolicyScope {
  id: ID;
  tenantId: ID;
  policyVersionId: ID;
  campusId?: ID;
  schoolId?: ID;
  departmentId?: ID;
  employeeCategory?: string;
  designationCategory?: string;
  roleCategory?: string;
}

export interface PolicyAchievementBinding {
  id: ID;
  tenantId: ID;
  policyVersionId: ID;
  achievementType: string;
  governingDateField: string;
  qualificationRequired: boolean;
  benefitsEnabled: boolean;
  distributionEnabled: boolean;
  workflowEnabled: boolean;
  workflowTemplateId?: ID;
  evidenceRequired: boolean;
  allowedEvidenceExtensions: string[];
  resignationAchievementPolicy: ResignationAchievementPolicy;
  duplicatePolicyBehavior: "BLOCK" | "HOLD" | "MANUAL_REVIEW";
}

export interface QualificationRule {
  id: ID;
  tenantId: ID;
  policyBindingId: ID;
  ruleCode: string;
  ruleType: string;
  operator: "EQ" | "IN" | "GTE" | "LTE" | "EXISTS";
  parameter: string;
  severity: "ERROR" | "WARN";
  failureAction: QualificationResult;
  explanation: string;
}

export interface BenefitRule {
  id: ID;
  tenantId: ID;
  policyBindingId: ID;
  benefitType: BenefitType;
  model: "FIXED" | "TIER";
  value: number;
  tierKey?: string;
}

export interface DistributionRule {
  id: ID;
  tenantId: ID;
  policyBindingId: ID;
  model: "EQUAL_INTERNAL" | "CLAIMANT_ONLY" | "WEIGHTED_AUTHOR";
  excludeExternalContributors: boolean;
}

export interface CapRule {
  id: ID;
  tenantId: ID;
  policyBindingId: ID;
  capKey: "CLAIMANT_ANNUAL_AMOUNT" | "CLAIMANT_ANNUAL_COUNT";
  threshold: number;
  actionOnBreach: CapAction;
}

export interface PolicyClaimContext {
  claimId: ID;
  tenantId: ID;
  achievementType: string;
  governingDate: string;
  claimantUserId: ID;
  claimantStatus: string;
  doiOrKey?: string;
  unitId?: ID;
  metadata: Record<string, string | number | boolean | null | undefined>;
  contributors: Array<{ userId?: ID; isInternal: boolean; role?: string }>;
  evidenceFiles?: Array<{ fileName: string; extension: string }>;
  claimantWasActiveOnGoverningDate?: boolean;
}

export interface BenefitOutcome {
  benefitType: BenefitType;
  amount: number;
  perContributor?: Record<string, number>;
}

export interface PolicyEvaluationTrace {
  policyVersionId: ID;
  policyBindingId: ID;
  matchedRules: string[];
  failedRules: string[];
  warnings: string[];
  capsTriggered: string[];
  workflowTemplateId?: ID;
}

export interface PolicyEvaluationRun {
  id: ID;
  tenantId: ID;
  claimId: ID;
  policyVersionId: ID;
  qualificationResult: QualificationResult;
  benefits: BenefitOutcome[];
  trace: PolicyEvaluationTrace;
  policySnapshot: string;
  createdAt: string;
}

export interface PolicyOverrideRecord {
  id: ID;
  tenantId: ID;
  evaluationRunId: ID;
  actorId: ID;
  originalResult: QualificationResult;
  overrideResult: QualificationResult;
  justification: string;
  createdAt: string;
}
