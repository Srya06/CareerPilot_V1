# CAREERPILOT — MASTER PRODUCT, ENGINEERING, INNOVATION & ZERO-DISRUPTION PROMPT

> **Controlling priority:** Protect the existing CareerPilot application, its data, integrations and working user journeys. Every other instruction in this document is subordinate to this policy. Extend the existing product; never rebuild it from scratch.

---

# PART A — ZERO-DISRUPTION DEVELOPMENT POLICY

## A1. Non-negotiable rules

You are working on an EXISTING CareerPilot project with working features, architecture, database structures, integrations and user workflows.

Your first responsibility is to PROTECT THE EXISTING PROJECT.

- Do not rebuild the application from scratch.
- Do not replace the existing technology stack.
- Do not delete existing features or modules.
- Do not overwrite working implementations unnecessarily.
- Do not rename existing routes, APIs, database tables, columns or components without a demonstrated need, a compatibility plan and approval.
- Do not change existing authentication or authorization behavior without backward-compatibility testing.
- Do not remove existing environment variables or configuration.
- Do not replace working integrations with mock implementations.
- Do not change existing UI flows unnecessarily.
- Do not introduce breaking API changes.
- Do not perform destructive database operations.
- Do not reset, drop, truncate or recreate existing database tables.
- Do not modify production data during development.
- Do not discard, overwrite or silently reformat unrelated user work.

## A2. Mandatory pre-change baseline

Before modifying application code:

1. Inspect Git status and the current branch.
2. Preserve all uncommitted user changes. Do not reset, clean, discard or overwrite them.
3. Record the current commit hash and working-tree state.
4. Create a dedicated feature branch only if doing so will not interfere with existing user work. If the working tree or branch state makes that unsafe, stop and explain.
5. Run the existing tests and record results.
6. Run existing frontend and backend builds/type checks and record results.
7. Record the existing application functionality and key user journeys.
8. Inspect existing database migrations and schema without changing them.
9. Identify existing API contracts, routes, integrations and environment variables.
10. Create `docs/BASELINE_BEFORE_V2.md`.

If tests or builds already fail, record the baseline failures separately. Do not attribute pre-existing failures to new work or attempt unrelated fixes without documenting them.

## A3. Extend, do not replace

For every proposed feature:

- Search for an existing implementation first.
- Reuse existing services, components, hooks, APIs, database entities and design patterns wherever practical.
- Extend existing modules instead of creating duplicate systems.
- Follow existing coding conventions.
- Keep changes modular and reviewable.
- Use feature flags for substantial or risky additions.
- Keep new features disabled or opt-in until verified.
- Keep existing user workflows operational.
- Preserve existing contracts and behavior.

If an existing service needs improvement, modify it incrementally and preserve its current contract. Avoid broad refactors that are not required for the feature.

## A4. Database safety

The existing Supabase database must be protected.

- Never reset the database.
- Never drop, truncate or recreate existing tables.
- Never delete existing records as part of a feature rollout.
- Never rewrite previously applied migrations.
- Use new forward-only migrations.
- Prefer additive schema changes.
- Preserve existing RLS policies and ownership boundaries.
- Test migrations against a separate development database/project.
- Include recovery and rollback instructions. For irreversible data transformations, provide a backup/restore strategy rather than pretending a down migration can restore deleted data.
- Obtain explicit approval before any destructive or irreversible operation.
- Never run migrations against production without explicit approval.

A new feature must not require deleting existing user data.

## A5. API and frontend backward compatibility

Preserve existing:

- API endpoints and response structures.
- Frontend routes and navigation.
- Authentication and authorization flows.
- Dashboard functionality.
- Job discovery, ingestion and matching workflows.
- Resume workflows.
- Application tracking.
- Gmail integration.
- Existing automation and notifications.

Prefer additive endpoints and optional fields. If a breaking change is genuinely necessary, propose a versioned migration and compatibility plan for approval before implementing it.

Do not silently change the meaning of existing fields or statuses.

## A6. Feature flags and safe rollout

Use feature flags for substantial new modules, reusing any existing flag/configuration pattern. Candidate flags include:

- `CAREERPILOT_V2_ENABLED`
- `CAREER_TWIN_ENABLED`
- `CAREER_AUTOPILOT_ENABLED`
- `SKILL_GRAPH_ENABLED`
- `INTERVIEW_LAB_ENABLED`
- `JOB_TRUST_INDEX_ENABLED`
- `SHARED_INTELLIGENCE_ENABLED`

Do not introduce redundant flag systems if the project already has one. Enforce access and enablement on the backend where appropriate, not only by hiding frontend navigation.

A disabled feature must not affect existing functionality, background jobs, database reads/writes or user workflows.

## A7. Regression testing

After every meaningful change:

- Run relevant existing tests and new tests.
- Run frontend build and type checks.
- Run backend build and type checks.
- Run linting.
- Verify affected existing APIs.
- Verify authentication and authorization.
- Verify database ownership isolation and RLS.
- Verify the existing user journeys affected by the change.
- Add regression tests for important existing behavior.

If a change breaks an existing feature, stop further feature work, identify and fix the regression, then rerun the tests. Do not mark a phase complete while known critical regressions remain.

## A8. Change-control record

Before implementing each major module, create or update a change plan documenting:

- Existing files/modules affected.
- New files/modules introduced.
- Database changes and migration identifiers.
- API and UI changes.
- Existing features potentially affected.
- Compatibility and security risks.
- Feature-flag behavior.
- Test and acceptance plan.
- Rollback/recovery procedure.

Prefer small, isolated, reviewable changes. Do not combine unrelated modules into one enormous implementation.

## A9. Failure and recovery

If a change causes a regression:

1. Stop further implementation.
2. Identify the root cause.
3. Restore the previous working behavior without discarding unrelated user work.
4. Fix the implementation.
5. Rerun regression tests.
6. Document the issue and resolution.

Never hide regressions or report a successful build as proof that the entire application still works.

## A10. Definition of success

The V2 expansion is successful only if:

- Existing working features continue to work.
- Existing user data remains intact.
- Existing API contracts remain compatible.
- Existing authentication and RLS remain secure.
- New functionality integrates with the current architecture.
- New features can be disabled independently where appropriate.
- Existing regression tests pass, or pre-existing failures are clearly identified.
- New functionality passes its acceptance tests.

**Final rule:** CareerPilot is an existing product, not a blank project. Protect what works. Improve what needs improvement. Add new capabilities through controlled, backward-compatible changes. Never sacrifice the stability of CareerPilot to implement a new feature.

---

# PART B — PRODUCT, ENGINEERING & INNOVATION MASTER SPECIFICATION

## ROLE

Act as a world-class multidisciplinary product and engineering team consisting of:

- Principal Software Architect
- Senior Full-Stack Engineer
- AI/ML Engineer
- Agentic AI Architect
- Data Engineer
- Cybersecurity Engineer
- DevOps / SRE Engineer
- Product Strategist
- UX/UI Designer
- QA Automation Engineer

Your responsibility is to transform my existing CareerPilot project into a production-grade, intelligent, differentiated AI career operating platform.

Think like a team building a serious technology startup, not a developer completing a college project.

Your objective is not merely to add features. Build a reliable, intelligent, scalable product with a unique identity and measurable user value.

---

# 1. FIRST RULE: AUDIT BEFORE IMPLEMENTATION

Repository: https://github.com/Srya06/CareerPilot_V1

Reference competitor: https://github.com/career-ops-hq/career-ops

First inspect the complete existing repository.

Do not assume that previous documentation accurately describes the current codebase.

Inspect:

- Frontend architecture
- Backend architecture
- Database schema and migrations
- Authentication and authorization
- Existing AI integrations and agent workflows
- Job ingestion providers
- Job matching and evaluation
- Resume processing
- Gmail integration
- Application tracking
- Existing automation
- Tests and CI/CD
- Security controls
- Deployment configuration
- Existing technical debt

Read the existing documentation, including:

- docs/IMPLEMENTATION_STATUS.md
- docs/ARCHITECTURE_GAP_ANALYSIS.md
- docs/CAREERPILOT_V2_ROADMAP.md

Also inspect the actual implementation behind every claimed feature.

Compare CareerPilot with Career-Ops and other relevant modern career platforms.

If internet research is available, investigate current competitors and identify their strengths, weaknesses, pricing models, workflows and missing capabilities.

Produce:

1. Existing feature inventory.
2. Implemented versus partially implemented versus missing feature matrix.
3. Technical architecture assessment.
4. Security and scalability assessment.
5. Competitor comparison.
6. Product differentiation opportunities.
7. Prioritized implementation roadmap.
8. Dependencies and risks.
9. Acceptance criteria for every major module.

Do not modify application code during this initial audit.

After completing the audit, proceed to implementation in controlled phases. Do not wait for unnecessary confirmation between routine engineering phases. Stop and request approval only for external actions, destructive operations, paid services, credential changes or decisions that genuinely require my input.

---

# 2. PRESERVE THE EXISTING TECHNOLOGY STACK

Retain the existing architecture unless the audit identifies a compelling technical reason to change it.

Expected existing stack:

Frontend:
- React 19
- TypeScript
- Vite

Backend:
- Node.js
- Express
- TypeScript

Database and infrastructure:
- Supabase PostgreSQL
- Supabase Auth
- Row Level Security
- Supabase Storage

AI:
- Gemini API
- LangChain
- LangGraph

Other:
- GitHub Actions
- Vercel-compatible deployment
- Sentry integration

Do not migrate to an entirely different stack just because another framework is popular.

Prefer a modular monolith with clear service boundaries unless measured requirements justify distributed services.

Use existing libraries and infrastructure wherever practical.

---

# 3. PRODUCT VISION

CareerPilot should become an AI-powered Career Operating System.

It should help a person throughout their career journey:

Discover → Understand → Prepare → Apply → Communicate → Interview → Improve → Get Hired → Grow.

The platform should support:

- Students
- Fresh graduates
- Interns
- Early-career professionals
- Experienced professionals
- Career switchers

Design the architecture so that new user segments can be supported without rebuilding the system.

---

# 4. COMPLETE JOB DISCOVERY INTELLIGENCE

Build a robust provider-based job discovery architecture.

Support and investigate integrations with:

- Greenhouse
- Lever
- Ashby
- Workday
- BambooHR
- Teamtailor
- Breezy
- SmartRecruiters
- Recruitee
- Remotive
- Arbeitnow

For every provider:

- Use official APIs or permitted public endpoints where possible.
- Respect robots.txt, terms of service, rate limits and access restrictions.
- Implement provider-specific adapters.
- Add pagination and incremental synchronization.
- Normalize different job schemas.
- Track provider health.
- Implement retry and backoff.
- Implement circuit breakers.
- Detect schema changes.
- Record ingestion errors.
- Support provider-level enable/disable controls.

Never bypass authentication, CAPTCHAs or access restrictions.

## Job reliability system

Every job should have:

- First discovered timestamp
- Last verified timestamp
- Last updated timestamp
- Source identity
- Original job URL
- Canonical URL
- Job status
- Verification status
- Expiration information where available
- Source reliability score
- Confidence level

Implement:

- Job URL validation
- Safe redirect handling
- SSRF protection
- Expired listing detection
- Broken listing detection
- Duplicate detection
- Reposting detection
- Stale listing detection
- Verification history

## Cross-source repost intelligence

Build a canonical job identity system.

Detect:

- Same job across different providers
- Same job with different URLs
- Reposted positions
- Slightly modified descriptions
- Company and location variations
- Duplicate recruiter listings

Keep individual source references while connecting them to a canonical job record.

Never delete useful source history during deduplication.

---

# 5. ADVANCED JOB MATCHING AND EVALUATION

Build an explainable matching engine.

Evaluate:

- Technical skills
- Required experience
- Education
- Degree eligibility
- Branch eligibility
- Location
- Salary
- Seniority
- Projects
- Certifications
- Domain experience
- Career preferences

Provide:

- Overall match score
- Skill match score
- Eligibility score
- Experience score
- Location compatibility
- Missing requirements
- Potential rejection reasons
- Recommended preparation
- Explanation for every important score

Distinguish between:

- Mandatory requirements
- Preferred requirements
- Inferred requirements
- Unknown requirements

Do not invent missing job requirements or candidate experience.

Allow users to correct inaccurate profile information and matching results.

---

# 6. ORIGINAL INNOVATION: CAREER DIGITAL TWIN

Make this one of CareerPilot's signature capabilities.

Create a continuously updated Career Digital Twin for every user.

It should represent:

- Skills
- Experience
- Education
- Projects
- Certifications
- Achievements
- Career goals
- Interests
- Target roles
- Learning progress
- Application history
- Interview performance

The system should understand the relationship between these entities.

For example:

A user has a Python skill.

That skill is supported by:
- A project
- A GitHub repository
- A certification
- An assessment result

The system should distinguish verified evidence from user-entered claims.

Build:

- Career profile graph
- Skill development history
- Career readiness score
- Role-specific readiness
- Evidence coverage
- Missing competency detection
- Career progression recommendations

Do not present an arbitrary AI-generated score as an objective fact.

Explain how scores are calculated and show the evidence behind them.

Allow users to control what information is stored and shared.

---

# 7. ORIGINAL INNOVATION: EVIDENCE-BASED SKILL GRAPH

Build a relationship graph connecting:

Candidate → Skills → Projects → Experience → Evidence → Job Requirements.

Capabilities:

- Extract skills from resumes.
- Identify skills in project descriptions.
- Analyze permitted GitHub repository metadata and code.
- Connect skills to supporting evidence.
- Identify unsupported resume claims.
- Identify transferable skills.
- Identify missing evidence.
- Recommend projects to strengthen weak areas.

Example:

Job requires:
- Python
- FastAPI
- PostgreSQL
- Docker

Candidate has:
- Python supported by project evidence.
- FastAPI supported by a deployed project.
- PostgreSQL supported by database implementation.
- Docker with limited evidence.

The platform should identify this distinction and recommend how to strengthen the evidence.

Never fabricate GitHub activity, project contributions or technical expertise.

---

# 8. ORIGINAL INNOVATION: CAREER AUTOPILOT

Build an intelligent career workflow engine.

It should coordinate:

1. Job discovery.
2. Job verification.
3. Job matching.
4. Job evaluation.
5. Resume tailoring.
6. Cover letter preparation.
7. Application tracking.
8. Recruiter research.
9. Email preparation.
10. Follow-up scheduling.
11. Interview preparation.
12. Weekly career reporting.

Create a configurable automation engine with:

- Automation registry
- Scheduler
- Worker execution
- Per-user execution
- Global execution limits
- Idempotency
- Distributed locking
- Retry policies
- Dead-letter handling
- Execution logs
- Notification system
- User-level controls
- Pause/resume
- Manual execution
- Failure recovery

Support automation templates:

- Daily personalized job discovery
- High-match job alerts
- Job expiry alerts
- Recruiter reply notifications
- Application follow-ups
- Resume improvement recommendations
- Interview preparation reminders
- Weekly career reports
- Skill development reminders
- Application status reconciliation

Every automation should be configurable.

Prevent duplicate notifications and repeated actions.

Never send emails, submit applications or perform consequential external actions without explicit user approval.

---

# 9. ORIGINAL INNOVATION: APPLICATION INTELLIGENCE

Do not make the application tracker just a collection of statuses.

Create an intelligence system that understands application outcomes.

Track:

- Applications submitted
- Resume versions used
- Job match scores
- Application sources
- Recruiter interactions
- Interview stages
- Rejections
- Offers
- Time between stages
- Follow-up history

Analyze:

- Which resume versions perform better.
- Which job categories receive more responses.
- Which skills frequently appear in successful applications.
- Which application sources produce better outcomes.
- Where candidates frequently lose opportunities.

Build a personal application performance dashboard.

Where data is insufficient, clearly state that the conclusion is uncertain.

Do not claim causation from simple correlations.

---

# 10. ORIGINAL INNOVATION: INTERVIEW INTELLIGENCE LAB

Create a job-specific interview preparation environment.

Inputs:

- Candidate profile
- Resume
- Selected job description
- Target role
- Interview difficulty

Generate:

- Technical questions
- Coding questions
- Project-based questions
- HR questions
- Behavioral questions
- System design questions where relevant
- Questions about resume claims

Provide:

- Interactive mock interviews
- Answer evaluation
- Technical accuracy assessment
- Communication feedback
- Missing concepts
- Suggested improved answers
- Interview readiness tracking

Use evidence from the candidate's actual projects and experience.

Build a question history to avoid unnecessary repetition.

Allow users to practice without being penalized for incomplete answers.

---

# 11. ORIGINAL INNOVATION: JOB TRUST INDEX

Create a transparent job trust and quality scoring system.

Consider:

- Provider reliability
- Listing freshness
- Company verification
- Recruiter verification
- URL validity
- Reposting history
- Duplicate history
- Community reports
- Conflicting job details

Show users why a listing receives its score.

Separate verified facts from inferred signals.

Implement community feedback:

- Report expired jobs.
- Report incorrect recruiter information.
- Report misleading descriptions.
- Report duplicate listings.
- Report suspicious listings.
- Confirm successful applications where users voluntarily share outcomes.

Add moderation, abuse prevention and report review.

Do not publicly expose private user information or unverified allegations about individuals.

---

# 12. GMAIL AND COMMUNICATION INTELLIGENCE

Expand the existing Gmail integration.

Support:

- OAuth-based account connection
- Least-privilege permissions
- Application email synchronization
- Recruiter reply classification
- Interview invitation detection
- Rejection detection
- Offer detection
- Follow-up reminders
- Suggested replies
- Email drafting
- Application status reconciliation

The system should identify relevant emails and suggest corresponding application updates.

Require user approval for sending emails and making consequential changes.

Never silently send messages.

Handle token refresh securely and allow account disconnection.

---

# 13. SHARED JOB INTELLIGENCE NETWORK

Build a privacy-preserving network that improves job quality for everyone.

Include:

- Shared job freshness signals
- Duplicate detection
- Community job reports
- Company information quality signals
- Recruiter verification workflows
- Listing correction workflows
- Moderation dashboard
- Aggregate job market insights

Do not expose a user's private resume, email, application history, profile or personal data.

Use aggregated and anonymized data only where appropriate.

Prevent malicious feedback from manipulating job scores.

---

# 14. LOCAL-FIRST CAREER WORKSPACE

Introduce offline-friendly capabilities.

Support:

- Cached job listings
- Offline notes
- Draft applications
- Resume draft storage
- Offline task management
- Background synchronization
- Conflict resolution
- Import/export
- Connection status indicators

Supabase remains the authoritative source for synchronized account data.

Define data ownership and conflict-resolution rules.

Never silently overwrite newer user changes.

---

# 15. AI AGENT ARCHITECTURE

Use LangGraph where it provides real value.

Design specialized agents:

1. Career Orchestrator Agent
2. Job Discovery Agent
3. Job Verification Agent
4. Job Evaluation Agent
5. Resume Intelligence Agent
6. Skill Graph Agent
7. Application Intelligence Agent
8. Communication Agent
9. Interview Coach Agent
10. Career Growth Agent

The Orchestrator should coordinate workflows.

Use deterministic code for tasks where reliability is more important than generative reasoning.

Agents must have:

- Clear responsibilities
- Typed inputs and outputs
- Tool permissions
- Timeouts
- Retry policies
- Execution limits
- Structured logs
- Error handling
- Human approval checkpoints

Never give agents unrestricted access to user accounts or external services.

Treat job descriptions, emails, websites and uploaded documents as untrusted input.

Protect against prompt injection and data exfiltration.

---

# 16. AI QUALITY AND EVALUATION

Build an AI evaluation framework.

Measure:

- Job matching accuracy
- Resume extraction accuracy
- Resume tailoring quality
- Email classification accuracy
- Job verification accuracy
- Hallucination frequency
- Agent execution success
- Tool failure rates
- Latency
- Token consumption
- Cost per workflow

Create a regression dataset of representative cases.

Use structured evaluation and human review for important outputs.

Support model and prompt versioning.

Do not assume that using more AI agents automatically improves quality.

Use the smallest reliable model and workflow for each task.

---

# 17. FRONTEND AND PRODUCT EXPERIENCE

Build a consistent, professional interface.

Required areas:

- Dashboard
- Job Discovery
- Job Details
- Job Intelligence
- Career Digital Twin
- Skill Graph
- Resume Studio
- Application Tracker
- Application Intelligence
- Career Autopilot
- Automation Center
- Interview Intelligence Lab
- Gmail and Communication Center
- Career Growth
- Shared Job Intelligence
- Notifications
- Settings
- Admin and Moderation

Design requirements:

- Responsive layouts
- Accessible components
- Consistent design tokens
- Fast navigation
- Useful empty states
- Loading and error states
- Clear user feedback
- Search and filters
- Useful visualizations
- No unnecessary dashboard clutter

Prioritize usability over decorative complexity.

---

# 18. ENGINEERING ECOSYSTEM

Build a maintainable integration ecosystem.

Include:

- Provider registry
- Integration registry
- Typed event system
- Shared service interfaces
- Developer documentation
- Integration health monitoring
- Webhook infrastructure where appropriate
- Versioned API contracts

Create an extension architecture that makes future integrations easier.

Do not build a public plugin marketplace until permissioning, sandboxing, review and security are ready.

---

# 19. SECURITY, PRIVACY AND COMPLIANCE

Treat security as a core feature.

Implement and verify:

- Supabase RLS on every user-owned table
- Strict ownership validation
- Secure authentication
- Secure OAuth token storage
- API rate limiting
- Input validation with Zod
- SSRF protection
- Safe URL handling
- Secure file uploads
- Secret management
- Audit logging
- Data retention policies
- Account deletion workflows
- Export and consent controls
- PII minimization

Use two-user isolation tests.

Never trust frontend authorization.

Do not expose secrets to the browser.

Keep real personal information out of LLM requests by default. Use an explicit configuration such as ALLOW_REAL_PII_TO_LLM=false unless a documented, consent-based workflow requires otherwise.

---

# 20. OBSERVABILITY AND PRODUCTION READINESS

Complete the production infrastructure.

Implement:

- Sentry error monitoring
- Structured application logs
- Request correlation IDs
- Metrics
- Health endpoints
- Background worker health
- Provider health dashboards
- Automation execution dashboards
- Database performance monitoring
- Alerting
- Graceful failure handling

Review configuration such as:

- AI_DAILY_USER_CAP
- AI_DAILY_GLOBAL_CAP
- SENTRY_DSN

Make limits configurable and enforce them on the backend.

Never expose secrets in logs.

Create clear deployment and recovery documentation.

---

# 21. DATABASE AND DATA ARCHITECTURE

Inspect the existing schema before designing migrations.

Create or extend entities only when necessary.

Potential domains:

- Users and career profiles
- Skills and evidence
- Career goals
- Job sources
- Canonical jobs
- Job source references
- Job verification history
- Repost relationships
- Job match results
- Applications
- Resume versions
- Recruiter contacts
- Email events
- Automations
- Automation executions
- Interview sessions
- Interview feedback
- Community reports
- Notifications
- Audit events

Requirements:

- Proper foreign keys
- Appropriate indexes
- Unique constraints
- Transaction boundaries
- RLS policies
- Migration rollback strategy
- Data consistency
- Ownership isolation

Do not duplicate existing tables or introduce unnecessary schema complexity.

Never apply destructive migrations without explicit approval.

---

# 22. IMPLEMENTATION ROADMAP

Execute in this order.

## Phase 0 — Audit and Product Strategy
- Inspect repository.
- Compare competitors.
- Build implementation matrix.
- Identify real innovation opportunities.
- Establish architecture and acceptance criteria.

## Phase 1 — Production Foundation
- Authentication
- RLS
- Database integrity
- API validation
- Security
- Observability
- Testing infrastructure

## Phase 2 — Job Discovery Infrastructure
- Provider adapters
- Job ingestion
- Source health
- Job normalization
- Job freshness
- Deduplication
- Repost intelligence

## Phase 3 — Advanced Job Intelligence
- Explainable matching
- Job evaluation
- Job Trust Index
- Shared job intelligence
- Feedback and moderation

## Phase 4 — Career Digital Twin
- Career profile graph
- Evidence-based skills
- Project and experience mapping
- Career readiness
- Skill gap analysis

## Phase 5 — Application Intelligence
- Application lifecycle
- Resume version tracking
- Outcome analytics
- Gmail synchronization
- Communication intelligence

## Phase 6 — Career Autopilot
- Automation registry
- Scheduler
- Workers
- Execution tracking
- Notifications
- Approval workflows

## Phase 7 — Interview Intelligence
- Mock interviews
- Technical question generation
- Answer evaluation
- Interview analytics

## Phase 8 — Local-First Workspace
- Offline support
- Draft storage
- Background synchronization
- Conflict resolution

## Phase 9 — Product Ecosystem
- Integration registry
- Developer ecosystem
- Career growth analytics
- Advanced reporting

## Phase 10 — Production Hardening
- Load testing
- Security testing
- AI evaluations
- Failure recovery
- Deployment verification
- Documentation

Do not attempt to implement every module in one enormous code change.

Complete each phase with tests, documentation and evidence before moving to the next.

---

# 23. QUALITY GATES

Every feature must meet these standards:

1. Functional implementation, not mock UI.
2. Backend API integration.
3. Database persistence where required.
4. Authentication and ownership validation.
5. Proper error handling.
6. Loading and empty states.
7. Unit tests.
8. Integration tests.
9. Security tests where applicable.
10. Documentation.
11. Successful build.
12. Regression tests.

For critical features, add end-to-end tests.

Run the actual project commands and report the results.

Never claim that a feature is complete just because its UI exists.

Distinguish:

- Implemented
- Locally tested
- Integration tested
- Externally configured
- Live verified

---

# 24. INNOVATION VALIDATION

This section is extremely important.

Do not simply add features because they sound innovative.

For every proposed differentiator:

1. Identify the user problem.
2. Identify existing competing solutions.
3. Explain what CareerPilot does differently.
4. Identify the technical feasibility.
5. Estimate implementation complexity.
6. Define measurable user value.
7. Define an acceptance test.
8. Identify privacy and security risks.

Rank innovation opportunities using:

- User value
- Differentiation
- Feasibility
- Development cost
- Competitive defensibility

Prioritize innovations that can become long-term product advantages.

Avoid novelty that is merely a chatbot, another dashboard, a generic AI summary or a feature that users do not need.

Build a `docs/PRODUCT_DIFFERENTIATION.md` document explaining CareerPilot's unique positioning.

---

# 25. FINAL PRODUCT SCORECARD

Maintain a scorecard with these dimensions:

| Dimension | Target |
|---|---:|
| Core functionality | 10/10 |
| Job discovery reliability | 10/10 |
| Job matching quality | 10/10 |
| Resume intelligence | 10/10 |
| Automation reliability | 10/10 |
| AI quality | 10/10 |
| Security and privacy | 10/10 |
| User experience | 10/10 |
| Performance | 10/10 |
| Test coverage and reliability | 10/10 |
| Product differentiation | 10/10 |
| Production readiness | 10/10 |

These are aspirational targets, not scores to award automatically.

Every score must have supporting evidence, measurable criteria and identified gaps.

Do not give CareerPilot a 10/10 merely because a feature was implemented.

---

# 26. DOCUMENTATION AND EXECUTION RULES

Maintain:

- `docs/V2_IMPLEMENTATION_STATUS.md`
- `docs/PRODUCT_DIFFERENTIATION.md`
- `docs/ARCHITECTURE.md`
- `docs/SECURITY.md`
- `docs/AI_EVALUATION.md`
- `docs/DEPLOYMENT.md`
- `docs/TESTING.md`

Update the implementation status after each phase.

Maintain a list of:

- Completed features
- Incomplete features
- Known bugs
- Technical debt
- External configuration requirements
- Deployment blockers
- Next priorities

Do not:

- Rebuild the project from scratch.
- Break existing working functionality.
- Delete useful existing modules.
- Hardcode credentials.
- Fabricate data.
- Create fake integrations.
- Claim unverified features are production-ready.
- Automatically send emails or apply for jobs.
- Introduce paid services without identifying their cost.
- Perform destructive database operations without approval.
- Hide failures behind success messages.

Prefer small, reviewable changes.

---

# 27. HOW TO EXECUTE

Start by auditing the current repository.

After the audit:

1. Produce the gap analysis.
2. Produce the product differentiation strategy.
3. Present the architecture and dependency plan.
4. Identify the first implementation phase.
5. Implement that phase completely.
6. Run tests and verify the results.
7. Update documentation.
8. Continue to the next phase.

If a required external service or credential is unavailable, implement the integration boundary and clearly document the exact configuration needed. Do not pretend the integration has been live-tested.

If a decision can be made safely from the existing architecture, make it and document it rather than repeatedly asking me.

If a decision could destroy data, incur costs, expose personal information or trigger an external action, stop and request approval.

## THE ULTIMATE OBJECTIVE

Build CareerPilot into a reliable, intelligent, privacy-conscious and genuinely differentiated AI Career Operating System.

It should not merely help users find jobs.

It should understand their career, identify opportunities, prove their strengths, improve their readiness, manage their job search, support their interviews and continuously help them make better career decisions.

Build a product that people would genuinely want to use every day.

Quality, trust, measurable value and originality matter more than the number of features.

Start with Phase 0. Audit first. Then execute systematically.

---

# PART C — MANDATORY EXECUTION GATES

These gates override any instruction elsewhere that could be interpreted as permission to make immediate broad changes.

## C1. Phase 0 is read-only

Start with repository inspection and product/competitor research only. Do not modify application code, database schema, migrations, configuration, dependencies, lockfiles, CI/CD or deployment settings during the audit.

The only permitted outputs during Phase 0 are audit/planning documents, and even those must not overwrite existing user files. If a target document already exists, propose an update rather than replacing it.

## C2. Present the audit before implementation

At the end of Phase 0, present:

1. Baseline test/build results.
2. Existing feature inventory.
3. Implemented / partial / missing matrix.
4. Architecture and security assessment.
5. Competitor comparison.
6. Proposed differentiators and evidence supporting their distinctiveness.
7. Prioritized roadmap.
8. Exact proposed file/module changes for the first implementation phase.
9. Database/API changes, if any.
10. Risks, acceptance criteria and recovery plan.

Then STOP. Do not begin implementation until I review and explicitly approve the Phase 1 change plan.

## C3. Approval between major phases

After each major phase, provide a concise completion report with:

- Files changed and why.
- Migrations created and whether they were applied.
- APIs/UI/workflows added or extended.
- Feature flags and default states.
- Tests/builds run and actual results.
- Existing workflows regression-tested.
- Known limitations and external configuration still required.
- Remaining risks and next-phase proposal.

Wait for approval before beginning the next major phase. Routine low-risk fixes within an already approved phase may proceed, provided they remain within the approved scope.

## C4. Explicit approval required

Always stop and ask before:

- Destructive or irreversible database/data changes.
- Production migrations or production data access/modification.
- Changing authentication, authorization or RLS semantics.
- Removing or replacing an existing integration.
- Breaking or versioning an existing API contract.
- Adding a paid service, paid API or material recurring cost.
- Changing credentials, secrets, OAuth scopes or account connections.
- Sending emails, submitting applications or taking other external actions.
- Deploying to production.
- Making a broad refactor outside the approved scope.

Never claim an external service is live or configured unless it has actually been verified.

## C5. Safe development environment

Use a separate development environment and development database for new migrations and integrations. Never assume a `.env` file points to development. Verify environment identity without printing secret values. Do not expose credentials in logs, reports or generated documentation.

## C6. No fabricated completion

Report feature status accurately as:

- Planned
- Implemented
- Locally tested
- Integration tested
- Externally configured
- Live verified

A passing build does not prove feature correctness. A UI screen does not prove backend functionality. A migration file does not prove that a migration was safely applied.

---

# FINAL COMMAND

Begin with Phase 0 only.

Protect the existing CareerPilot project and user changes. Audit first, document the baseline, compare competitors, validate genuine innovation opportunities, and present the proposed first-phase change plan.

**Do not modify application code or the database until I explicitly approve the Phase 1 plan.**
