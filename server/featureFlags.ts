import type { Request, Response, NextFunction } from 'express';

export interface CareerPilotFeatureFlags {
  CAREERPILOT_V2_ENABLED: boolean;
  CAREER_TWIN_ENABLED: boolean;
  CAREER_AUTOPILOT_ENABLED: boolean;
  SKILL_GRAPH_ENABLED: boolean;
  INTERVIEW_LAB_ENABLED: boolean;
  JOB_TRUST_INDEX_ENABLED: boolean;
  SHARED_INTELLIGENCE_ENABLED: boolean;
}

export type FeatureFlagName = keyof CareerPilotFeatureFlags;

export const FEATURE_FLAG_NAMES: readonly FeatureFlagName[] = [
  'CAREERPILOT_V2_ENABLED',
  'CAREER_TWIN_ENABLED',
  'CAREER_AUTOPILOT_ENABLED',
  'SKILL_GRAPH_ENABLED',
  'INTERVIEW_LAB_ENABLED',
  'JOB_TRUST_INDEX_ENABLED',
  'SHARED_INTELLIGENCE_ENABLED',
] as const;

function parseFlag(raw: string | undefined, defaultValue: boolean): boolean {
  if (raw === undefined || raw.trim() === '') return defaultValue;
  const v = raw.trim().toLowerCase();
  if (v === 'false' || v === '0' || v === 'off' || v === 'no') return false;
  if (v === 'true' || v === '1' || v === 'on' || v === 'yes') return true;
  return defaultValue;
}

/**
 * Unified backend-enforced feature flag registry.
 * Flags default to true so V2 OS capabilities work out of the box locally/in preview,
 * and can be independently shut off via env var=false with zero impact on core V1 flows.
 */
export function resolveFeatureFlags(env: NodeJS.ProcessEnv = process.env): CareerPilotFeatureFlags {
  const master = parseFlag(env.CAREERPILOT_V2_ENABLED, true);
  return {
    CAREERPILOT_V2_ENABLED: master,
    CAREER_TWIN_ENABLED: master && parseFlag(env.CAREER_TWIN_ENABLED, true),
    CAREER_AUTOPILOT_ENABLED: master && parseFlag(env.CAREER_AUTOPILOT_ENABLED, true),
    SKILL_GRAPH_ENABLED: master && parseFlag(env.SKILL_GRAPH_ENABLED, true),
    INTERVIEW_LAB_ENABLED: master && parseFlag(env.INTERVIEW_LAB_ENABLED, true),
    JOB_TRUST_INDEX_ENABLED: master && parseFlag(env.JOB_TRUST_INDEX_ENABLED, true),
    SHARED_INTELLIGENCE_ENABLED: master && parseFlag(env.SHARED_INTELLIGENCE_ENABLED, true),
  };
}

export function requireFeatureFlag(
  flag: FeatureFlagName,
  getFlags: () => CareerPilotFeatureFlags
) {
  return (_req: Request, res: Response, next: NextFunction) => {
    const flags = getFlags();
    if (!flags[flag]) {
      res.status(404).json({
        detail: `Feature "${flag}" is currently disabled.`,
        code: 'feature_disabled',
        flag,
      });
      return;
    }
    next();
  };
}
