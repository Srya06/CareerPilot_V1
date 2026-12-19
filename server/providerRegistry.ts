export type ProviderIntegrationStatus = 'live_active' | 'planned_investigation';

export interface ProviderRegistryEntry {
  id: string;
  display_name: string;
  category: 'ats_api' | 'public_feed';
  status: ProviderIntegrationStatus;
  official_api: boolean;
  requires_auth: boolean;
  terms_note: string;
  host: string | null;
  supports_incremental: boolean;
  supports_liveness: boolean;
}

export const JOB_PROVIDER_REGISTRY: readonly ProviderRegistryEntry[] = [
  {
    id: 'greenhouse',
    display_name: 'Greenhouse Boards API',
    category: 'ats_api',
    status: 'live_active',
    official_api: true,
    requires_auth: false,
    terms_note: 'Official public JSON job board endpoint.',
    host: 'boards-api.greenhouse.io',
    supports_incremental: true,
    supports_liveness: true,
  },
  {
    id: 'lever',
    display_name: 'Lever Postings API',
    category: 'ats_api',
    status: 'live_active',
    official_api: true,
    requires_auth: false,
    terms_note: 'Official public JSON postings endpoint.',
    host: 'api.lever.co',
    supports_incremental: true,
    supports_liveness: true,
  },
  {
    id: 'ashby',
    display_name: 'Ashby Public Job Board API',
    category: 'ats_api',
    status: 'live_active',
    official_api: true,
    requires_auth: false,
    terms_note: 'Official public Ashby posting API with compensation option.',
    host: 'api.ashbyhq.com',
    supports_incremental: true,
    supports_liveness: true,
  },
  {
    id: 'remotive',
    display_name: 'Remotive Remote Jobs API',
    category: 'public_feed',
    status: 'live_active',
    official_api: true,
    requires_auth: false,
    terms_note: 'Approved public remote software jobs JSON feed.',
    host: 'remotive.com',
    supports_incremental: false,
    supports_liveness: true,
  },
  {
    id: 'arbeitnow',
    display_name: 'Arbeitnow Job Board API',
    category: 'public_feed',
    status: 'live_active',
    official_api: true,
    requires_auth: false,
    terms_note: 'Approved public JSON job board feed.',
    host: 'www.arbeitnow.com',
    supports_incremental: true,
    supports_liveness: true,
  },
  {
    id: 'workday',
    display_name: 'Workday Career Sites',
    category: 'ats_api',
    status: 'planned_investigation',
    official_api: false,
    requires_auth: false,
    terms_note: 'Per-tenant terms/robots verification required before enabling adapter.',
    host: null,
    supports_incremental: true,
    supports_liveness: false,
  },
  {
    id: 'bamboohr',
    display_name: 'BambooHR',
    category: 'ats_api',
    status: 'planned_investigation',
    official_api: true,
    requires_auth: false,
    terms_note: 'Tenant-specific public XML/JSON career feed; pending adapter review.',
    host: null,
    supports_incremental: false,
    supports_liveness: false,
  },
  {
    id: 'teamtailor',
    display_name: 'Teamtailor',
    category: 'ats_api',
    status: 'planned_investigation',
    official_api: true,
    requires_auth: true,
    terms_note: 'Public job API requires tenant token / RSS review.',
    host: null,
    supports_incremental: true,
    supports_liveness: false,
  },
  {
    id: 'breezy',
    display_name: 'Breezy HR',
    category: 'ats_api',
    status: 'planned_investigation',
    official_api: true,
    requires_auth: false,
    terms_note: 'JSON positions feed under evaluation for robots/ToS compliance.',
    host: null,
    supports_incremental: false,
    supports_liveness: false,
  },
  {
    id: 'smartrecruiters',
    display_name: 'SmartRecruiters',
    category: 'ats_api',
    status: 'planned_investigation',
    official_api: true,
    requires_auth: false,
    terms_note: 'Official public posting API candidate for Phase 2 expansion.',
    host: 'api.smartrecruiters.com',
    supports_incremental: true,
    supports_liveness: false,
  },
  {
    id: 'recruitee',
    display_name: 'Recruitee',
    category: 'ats_api',
    status: 'planned_investigation',
    official_api: true,
    requires_auth: false,
    terms_note: 'Public offers JSON endpoint candidate for Phase 2 expansion.',
    host: null,
    supports_incremental: false,
    supports_liveness: false,
  },
] as const;

export interface CareerDomainEvent {
  id: string;
  event_type: string;
  actor_scope: 'system' | 'user' | 'admin';
  detail: string;
  created_at: string;
}

const MAX_EVENTS = 120;
const recentEvents: CareerDomainEvent[] = [];

export function emitCareerEvent(event_type: string, actor_scope: CareerDomainEvent['actor_scope'], detail: string): CareerDomainEvent {
  const evt: CareerDomainEvent = {
    id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    event_type,
    actor_scope,
    detail: detail.slice(0, 240),
    created_at: new Date().toISOString(),
  };
  recentEvents.unshift(evt);
  if (recentEvents.length > MAX_EVENTS) {
    recentEvents.length = MAX_EVENTS;
  }
  return evt;
}

export function listRecentCareerEvents(limit = 40): CareerDomainEvent[] {
  return recentEvents.slice(0, Math.max(1, Math.min(limit, MAX_EVENTS)));
}
