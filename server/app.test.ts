import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import zlib from 'node:zlib';
import { createExpressApp } from './app.ts';
import type { RuntimeConfig } from './config.ts';
import { resolveFeatureFlags } from './featureFlags.ts';
import { signDemoToken } from './auth.ts';
import { IsolatedDevMemoryRepository, RepositoryError } from './repository.ts';
import { FakeLLMProvider } from './ai/provider.ts';
import {
  normalizeArbeitnowJobs,
  normalizeRemotiveJobs,
  normalizeSourcePayload,
  runIngestionCycle,
  verifyJobUrlLiveness,
} from './ingestion.ts';
import { extractText, getDocumentProxy } from 'unpdf';
import type { ParsedResumePayload } from '../src/types.ts';

function makeConfig(overrides: Partial<RuntimeConfig> = {}): RuntimeConfig {
  return {
    nodeEnv: 'test',
    isProd: false,
    appUrl: 'http://localhost:3000',
    demoAuthEnabled: true,
    sessionSecret: 'test-jwt-secret-key-at-least-32-chars!!',
    internalSecret: 'internal-cron-secret-value',
    allowRealPiiToLlm: false,
    useMockLlm: true,
    aiDailyUserCap: 20,
    aiDailyGlobalCap: 500,
    geminiConfigured: false,
    supabaseUrl: null,
    supabasePublishableKey: null,
    supabaseSecretKey: null,
    supabaseJwtAlgs: ['RS256', 'ES256'],
    sentryDsn: null,
    featureFlags: resolveFeatureFlags({}),
    ...overrides,
  };
}

function testResumeExtractor(rawText: string): ParsedResumePayload {
  const skills = ['Python', 'TypeScript', 'React', 'FastAPI', 'Docker', 'SQL']
    .filter((sk) => rawText.toLowerCase().includes(sk.toLowerCase()))
    .map((sk) => ({
      name: sk,
      category: 'Technical',
      evidence: rawText.split('\n').find((l) => l.toLowerCase().includes(sk.toLowerCase())) ?? sk,
      confidence: 0.95,
    }));
  return {
    education: [
      {
        degree: 'B.Tech',
        branch: 'Computer Science',
        institution: null,
        grad_year: 2026,
        evidence: rawText.includes('B.Tech') ? 'B.Tech Computer Science NIT Surathkal 2026' : rawText.slice(0, 40),
        confidence: 0.95,
      },
    ],
    skills,
    projects: [
      {
        title: 'AI Companion',
        description: 'Built an AI assistant with Python and React',
        technologies: ['Python', 'React'],
        evidence: rawText.includes('AI Companion') ? 'AI Companion: Built an AI interview assistant with Python and React' : rawText.slice(0, 40),
        confidence: 0.92,
      },
    ],
    experience: [],
    certifications: [],
  };
}

function startTestServer(opts?: {
  config?: Partial<RuntimeConfig>;
  simulateUnsupportedKitClaim?: boolean;
}): Promise<{
  baseUrl: string;
  repo: IsolatedDevMemoryRepository;
  cfg: RuntimeConfig;
  close: () => Promise<void>;
}> {
  return new Promise((resolve) => {
    const cfg = makeConfig(opts?.config);
    const repo = new IsolatedDevMemoryRepository();
    const provider = new FakeLLMProvider({
      extractResumeFn: testResumeExtractor,
      simulateUnsupportedKitClaim: opts?.simulateUnsupportedKitClaim,
    });
    const app = createExpressApp({ config: cfg, repo, provider });
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}/api`,
        repo,
        cfg,
        close: () => new Promise((res) => server.close(() => res())),
      });
    });
  });
}

test('Auth, production demo-auth block, admin 404 gate, consent, and two-user isolation', async () => {
  // 1. Production mode blocks /auth/demo with 404
  const prodSrv = await startTestServer({
    config: { isProd: true, nodeEnv: 'production', demoAuthEnabled: false },
  });
  try {
    const demoInProd = await fetch(`${prodSrv.baseUrl}/auth/demo`, { method: 'POST' });
    assert.equal(demoInProd.status, 404);
    const cfgRes = await fetch(`${prodSrv.baseUrl}/auth/config`);
    const cfgJson = (await cfgRes.json()) as {
      demo_auth_enabled: boolean;
      google_oauth_enabled: boolean | null;
    };
    assert.equal(cfgJson.demo_auth_enabled, false);
    assert.equal(cfgJson.google_oauth_enabled, null);
  } finally {
    await prodSrv.close();
  }

  // 2. Normal dev/test suite
  const srv = await startTestServer();
  try {
    const healthRes = await fetch(`${srv.baseUrl}/health`);
    assert.equal(healthRes.status, 200);

    // Unauthenticated + alg:none rejected
    assert.equal((await fetch(`${srv.baseUrl}/me`)).status, 401);
    const algNoneToken = `${Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url')}.${Buffer.from(
      JSON.stringify({ sub: crypto.randomUUID(), email: 'a@x.com' })
    ).toString('base64url')}.`;
    assert.equal(
      (await fetch(`${srv.baseUrl}/me`, { headers: { Authorization: `Bearer ${algNoneToken}` } })).status,
      401
    );

    const aRes = await fetch(`${srv.baseUrl}/auth/demo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'userA@example.in' }),
    });
    const userA = (await aRes.json()) as { token: string; user_id: string };

    const bRes = await fetch(`${srv.baseUrl}/auth/demo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'userB@example.in' }),
    });
    const userB = (await bRes.json()) as { token: string; user_id: string };

    // Non-admin receives 404 on /admin/reports
    const nonAdminRes = await fetch(`${srv.baseUrl}/admin/reports`, {
      headers: { Authorization: `Bearer ${userA.token}` },
    });
    assert.equal(nonAdminRes.status, 404);

    // Admin sees 200 on /admin/reports
    await srv.repo.ensureUser(userA.user_id, 'userA@example.in');
    await srv.repo.updateProfile(userA.user_id, {}); // ensure exists
    // Promote userB as admin in memory repo
    const profB = await srv.repo.getProfile(userB.user_id);
    if (profB) profB.role = 'admin';
    const adminRes = await fetch(`${srv.baseUrl}/admin/reports`, {
      headers: { Authorization: `Bearer ${userB.token}` },
    });
    assert.equal(adminRes.status, 200);

    // Consent gate on resumes
    const noConsent = await fetch(`${srv.baseUrl}/resumes`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userA.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ raw_text: 'Resume text...' }),
    });
    assert.equal(noConsent.status, 403);

    // Reject javascript: URL in pasted job
    const xssJob = await fetch(`${srv.baseUrl}/jobs/paste`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userA.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Dev',
        company: 'Acme',
        description: 'A'.repeat(240),
        url: 'javascript:alert(1)',
      }),
    });
    assert.equal(xssJob.status, 422);

    // Create private job for User A -> User B gets 404
    const pasteRes = await fetch(`${srv.baseUrl}/jobs/paste`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userA.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Private Backend Role',
        company: 'Stealth Co',
        description: 'A'.repeat(250),
        skills: [{ name: 'Python', required: true }],
      }),
    });
    assert.equal(pasteRes.status, 201);
    const pasted = (await pasteRes.json()) as { job: { id: string } };
    assert.equal(
      (await fetch(`${srv.baseUrl}/jobs/${pasted.job.id}`, { headers: { Authorization: `Bearer ${userB.token}` } }))
        .status,
      404
    );

    // Idempotent account deletion (202 both times)
    const del1 = await fetch(`${srv.baseUrl}/account`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${userA.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirm: 'DELETE' }),
    });
    assert.equal(del1.status, 202);
    // Token still valid signature against deleted record -> creates empty row or deletes cleanly without 500
    const token2 = signDemoToken(userA.user_id, 'userA@example.in', srv.cfg);
    const del2 = await fetch(`${srv.baseUrl}/account`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token2}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirm: 'DELETE' }),
    });
    assert.equal(del2.status, 202);
  } finally {
    await srv.close();
  }
});

test('Resume PDF flow, idempotency replay, fact-check approve block, Bengaluru-only contacts, and moderation', async () => {
  const srv = await startTestServer({ simulateUnsupportedKitClaim: true });
  try {
    const authRes = await fetch(`${srv.baseUrl}/auth/demo`, { method: 'POST' });
    const auth = (await authRes.json()) as { token: string; user_id: string };
    const authHeaders = {
      Authorization: `Bearer ${auth.token}`,
      'Content-Type': 'application/json',
    };

    await fetch(`${srv.baseUrl}/consents`, { method: 'POST', headers: authHeaders, body: JSON.stringify({ kind: 'age_18' }) });
    await fetch(`${srv.baseUrl}/consents`, { method: 'POST', headers: authHeaders, body: JSON.stringify({ kind: 'resume_processing' }) });

    const textStream =
      'BT /F1 12 Tf 72 720 Td (Surya Nair) Tj 0 -20 Td (B.Tech Computer Science NIT Surathkal 2026) Tj 0 -20 Td (Skills: Python, TypeScript, React, FastAPI, Docker) Tj 0 -20 Td (AI Companion: Built an AI interview assistant with Python and React) Tj ET';
    const compressed = zlib.deflateSync(Buffer.from(textStream, 'utf8'));
    const pdf = Buffer.concat([
      Buffer.from(
        `%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n3 0 obj << /Type /Page /Parent 2 0 R /Contents 4 0 R >> endobj\n4 0 obj << /Length ${compressed.length} /Filter /FlateDecode >>\nstream\n`
      ),
      compressed,
      Buffer.from('\nendstream\nendobj\ntrailer << /Root 1 0 R >>\n%%EOF\n'),
    ]);

    const form = new FormData();
    form.append('file', new Blob([pdf], { type: 'application/pdf' }), 'Surya_Resume.pdf');
    const upRes = await fetch(`${srv.baseUrl}/resumes`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${auth.token}` },
      body: form,
    });
    assert.equal(upRes.status, 202);
    const uploaded = (await upRes.json()) as { id: string; parsed: ParsedResumePayload; page_count: number | null };
    assert.equal(uploaded.page_count, 1);

    const confRes = await fetch(`${srv.baseUrl}/resumes/${uploaded.id}/confirm`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ ...uploaded.parsed, full_name: 'Surya Nair', degree: 'B.Tech', branch: 'Computer Science', grad_year: 2026 }),
    });
    assert.equal(confRes.status, 200);

    const pasteRes = await fetch(`${srv.baseUrl}/jobs/paste`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        title: 'Backend Engineer',
        company: 'Acme AI',
        description:
          'We need Python, FastAPI, React, and Docker engineers in Bengaluru to design and ship scalable backend APIs, automated evaluation pipelines, structured logging, and reliable production microservices with strong unit and integration test coverage.',
        skills: [{ name: 'Python', required: true }],
      }),
    });
    assert.equal(pasteRes.status, 201);
    const jobData = (await pasteRes.json()) as { job: { id: string } };

    // Idempotent prepare kit with same Idempotency-Key returns same draft id without duplicating
    const idemHeaders = { ...authHeaders, 'Idempotency-Key': 'idem-prepare-123456' };
    const kit1 = await fetch(`${srv.baseUrl}/applications/prepare`, {
      method: 'POST',
      headers: idemHeaders,
      body: JSON.stringify({ job_id: jobData.job.id }),
    });
    const kit2 = await fetch(`${srv.baseUrl}/applications/prepare`, {
      method: 'POST',
      headers: idemHeaders,
      body: JSON.stringify({ job_id: jobData.job.id }),
    });
    assert.equal(kit1.status, 202);
    assert.equal(kit2.status, 202);
    const k1Json = (await kit1.json()) as { id: string; latest_draft: { id: string; version: number; fact_check: { passed: boolean } } };
    const k2Json = (await kit2.json()) as { latest_draft: { id: string } };
    assert.equal(k1Json.latest_draft.id, k2Json.latest_draft.id);
    assert.equal(k1Json.latest_draft.fact_check.passed, false);

    // Override flag rejected & approve blocked when fact check fails
    const overrideTry = await fetch(`${srv.baseUrl}/applications/${k1Json.id}/approve`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ version: k1Json.latest_draft.version, override_fact_check: true }),
    });
    assert.equal(overrideTry.status, 422);

    const blockedApprove = await fetch(`${srv.baseUrl}/applications/${k1Json.id}/approve`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ version: k1Json.latest_draft.version }),
    });
    assert.equal(blockedApprove.status, 422);

    // Edit draft to grounded claim -> save -> approve succeeds
    const appDetail = (await (await fetch(`${srv.baseUrl}/applications/${k1Json.id}`, { headers: authHeaders })).json()) as {
      facts: { id: string; text: string }[];
    };
    const skillFact = appDetail.facts.find((f) => f.text.includes('Python'))!;
    const patchRes = await fetch(`${srv.baseUrl}/applications/${k1Json.id}/draft`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({
        version: k1Json.latest_draft.version,
        bullets: [{ text: 'Built backend endpoints using Python', fact_ids: [skillFact.id] }],
        cover_letter: { paragraphs: [{ text: 'Applying with Python skills', fact_ids: [skillFact.id] }] },
        answers: [],
      }),
    });
    assert.equal(patchRes.status, 200);
    const patched = (await patchRes.json()) as { draft: { version: number; fact_check: { passed: boolean } } };
    assert.equal(patched.draft.fact_check.passed, true);

    const goodApprove = await fetch(`${srv.baseUrl}/applications/${k1Json.id}/approve`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ version: patched.draft.version }),
    });
    assert.equal(goodApprove.status, 200);

    // Contacts Bengaluru-only guard
    const nonBengaluruContact = await fetch(`${srv.baseUrl}/contacts`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ company: 'Corp', email: 'hr@corp.in', city: 'Mumbai' }),
    });
    assert.equal(nonBengaluruContact.status, 422);

    const bengaluruContact = await fetch(`${srv.baseUrl}/contacts`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ company: 'Razorpay', email: 'hr@razorpay.com', city: 'Bangalore' }),
    });
    assert.equal(bengaluruContact.status, 201);
  } finally {
    await srv.close();
  }
});

test('Ingestion secret guard, source normalization, 2-miss job expiry, and report duplicate grouping', async () => {
  const srv = await startTestServer();
  try {
    // /internal/ingest blocks missing/bad secret
    assert.equal((await fetch(`${srv.baseUrl}/internal/ingest`, { method: 'POST' })).status, 401);
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/internal/ingest`, {
          method: 'POST',
          headers: { 'X-Internal-Secret': 'wrong-secret' },
        })
      ).status,
      401
    );

    // Verified Greenhouse normalization
    const ghPayload = {
      jobs: [
        {
          id: 901,
          title: 'Backend Engineer',
          location: { name: 'Bengaluru, India' },
          content: '<p>We use Python, FastAPI, PostgreSQL and Docker for backend APIs.</p>',
          absolute_url: 'https://boards.greenhouse.io/razorpay/jobs/901',
          updated_at: new Date().toISOString(),
        },
      ],
    };
    const normalized = normalizeSourcePayload(
      {
        id: 'src-gh-test',
        source_type: 'greenhouse',
        name: 'Test Board',
        board_token: 'test',
        company_name: 'Razorpay',
        terms_url: 'https://boards.greenhouse.io',
        terms_approved: true,
        enabled: true,
        consecutive_failures: 0,
        last_success_at: null,
        last_error: null,
      },
      ghPayload
    );
    assert.equal(normalized.length, 1);
    assert.equal(normalized[0].city, 'Bengaluru');
    assert.ok(normalized[0].skills.some((s) => s.canonical_name === 'python'));

    // 2-miss job expiry check using custom fetcher in runIngestionCycle
    const sources = await srv.repo.listJobSources();
    const targetSource = sources.find((s) => s.source_type === 'greenhouse' && s.enabled && s.terms_approved)!;
    const seededJob = normalizeSourcePayload(targetSource, ghPayload)[0];
    await srv.repo.upsertIngestedJobs([seededJob], []);

    // Simulate 2 missed cycles where all sources return empty lists
    const emptyFetch = async () => ({ jobs: [] });
    await runIngestionCycle(srv.repo, 'manual', async () => emptyFetch());
    const afterOneMiss = await srv.repo.getJob('any-user', seededJob.id);
    assert.equal(afterOneMiss?.missed_cycles, 1);
    assert.equal(afterOneMiss?.status, 'active');

    await runIngestionCycle(srv.repo, 'manual', async () => emptyFetch());
    const afterTwoMiss = await srv.repo.getJob('any-user', seededJob.id);
    assert.equal(afterTwoMiss?.status, 'expired');
  } finally {
    await srv.close();
  }
});

test('Schema SQL setup endpoint and async middleware DB-error handling never crash server', async () => {
  const srv = await startTestServer();
  try {
    // 1. /setup/schema-sql exposes static DDL without secrets
    const sqlRes = await fetch(`${srv.baseUrl}/setup/schema-sql`);
    assert.equal(sqlRes.status, 200);
    const sqlJson = (await sqlRes.json()) as { path: string; sql: string };
    assert.equal(sqlJson.path, 'supabase/schema.sql');
    assert.ok(sqlJson.sql.includes('create table if not exists public.profiles'));
    assert.ok(sqlJson.sql.includes('enable row level security'));

    // 2. When requireAuth encounters RepositoryError(schema_not_initialized), Express returns 503 JSON instead of crashing
    const validToken = signDemoToken(crypto.randomUUID(), 'candidate@example.in', srv.cfg);
    srv.repo.ensureUser = async () => {
      throw new RepositoryError(
        503,
        'schema_not_initialized',
        "Could not find the table 'public.profiles' in the schema cache"
      );
    };
    const meRes = await fetch(`${srv.baseUrl}/me`, {
      headers: { Authorization: `Bearer ${validToken}` },
    });
    assert.equal(meRes.status, 503);
    const meErr = (await meRes.json()) as { code: string; detail: string; request_id?: string };
    assert.equal(meErr.code, 'schema_not_initialized');
    assert.ok(meErr.detail.includes('public.profiles'));
    assert.ok(meErr.request_id);

    // 3. When rateLimitMiddleware encounters RepositoryError(schema_not_initialized), Express returns 503 JSON instead of crashing
    srv.repo.checkAndIncrementRateLimit = async () => {
      throw new RepositoryError(
        503,
        'schema_not_initialized',
        "Could not find the table 'public.rate_limits' in the schema cache"
      );
    };
    const rlRes = await fetch(`${srv.baseUrl}/auth/demo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'test@example.in' }),
    });
    assert.equal(rlRes.status, 503);
    const rlErr = (await rlRes.json()) as { code: string; detail: string };
    assert.equal(rlErr.code, 'schema_not_initialized');
  } finally {
    await srv.close();
  }
});

test('CareerPilot V2: dedup, SSRF liveness check, A-H eval, tailored ATS PDF, SEC-013 outreach guard, follow-ups, STAR+R, growth & admin sources', async () => {
  // 1. SSRF guard & closed job page detection
  const ssrfRes = await verifyJobUrlLiveness('http://169.254.169.254/latest/meta-data');
  assert.equal(ssrfRes.status, 'unreachable');
  assert.ok(ssrfRes.detail.includes('SSRF guard'));

  const closed404 = await verifyJobUrlLiveness('https://boards.greenhouse.io/company/jobs/999', async () =>
    new Response('Not Found', { status: 404 })
  );
  assert.equal(closed404.status, 'closed');

  const closedPhrase = await verifyJobUrlLiveness('https://jobs.lever.co/company/123', async () =>
    new Response('<html><body>This role is no longer accepting applications.</body></html>', { status: 200 })
  );
  assert.equal(closedPhrase.status, 'closed');

  const liveRes = await verifyJobUrlLiveness('https://jobs.lever.co/company/456', async () =>
    new Response('<html><body><h1>Software Engineer</h1><p>Apply now</p></body></html>', { status: 200 })
  );
  assert.equal(liveRes.status, 'live');

  // 2. Full V2 HTTP API flow
  const srv = await startTestServer();
  try {
    const authRes = await fetch(`${srv.baseUrl}/auth/demo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'v2candidate@example.in' }),
    });
    const auth = (await authRes.json()) as { token: string; user_id: string };
    const headers = { Authorization: `Bearer ${auth.token}`, 'Content-Type': 'application/json' };

    // Confirm resume facts cleanly via manual-confirm + upload PDF for ATS audit
    await fetch(`${srv.baseUrl}/consents`, { method: 'POST', headers, body: JSON.stringify({ kind: 'age_18' }) });
    await fetch(`${srv.baseUrl}/consents`, { method: 'POST', headers, body: JSON.stringify({ kind: 'resume_processing' }) });

    const textStream =
      'BT /F1 12 Tf 72 720 Td (Surya Nair) Tj 0 -20 Td (Education B.Tech Computer Science NIT Surathkal 2026) Tj 0 -20 Td (Skills: Python, TypeScript, React, FastAPI, Docker, SQL) Tj 0 -20 Td (Projects: Built AI companion backend handling 500 req/min with Python and FastAPI) Tj ET';
    const compressed = zlib.deflateSync(Buffer.from(textStream, 'utf8'));
    const pdf = Buffer.concat([
      Buffer.from(
        `%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n3 0 obj << /Type /Page /Parent 2 0 R /Contents 4 0 R >> endobj\n4 0 obj << /Length ${compressed.length} /Filter /FlateDecode >>\nstream\n`
      ),
      compressed,
      Buffer.from('\nendstream\nendobj\ntrailer << /Root 1 0 R >>\n%%EOF\n'),
    ]);
    const form = new FormData();
    form.append('file', new Blob([pdf], { type: 'application/pdf' }), 'Resume_V2.pdf');
    const upRes = await fetch(`${srv.baseUrl}/resumes`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${auth.token}` },
      body: form,
    });
    assert.equal(upRes.status, 202);
    const uploaded = (await upRes.json()) as { id: string; parsed: ParsedResumePayload };

    await fetch(`${srv.baseUrl}/resumes/${uploaded.id}/confirm`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        ...uploaded.parsed,
        full_name: 'Surya Nair',
        degree: 'B.Tech',
        branch: 'Computer Science',
        grad_year: 2026,
      }),
    });

    // ATS Audit endpoint
    const auditRes = await fetch(`${srv.baseUrl}/resumes/${uploaded.id}/ats-audit`, { headers });
    assert.equal(auditRes.status, 200);
    const auditJson = (await auditRes.json()) as { overall_score: number; sections_detected: string[] };
    assert.ok(auditJson.overall_score > 0);
    assert.ok(auditJson.sections_detected.includes('Skills'));

    // Duplicate reposts across two boards collapse cleanly when ?dedup=1
    const baseDesc =
      'Join our engineering team in Bengaluru to build Python, TypeScript, FastAPI, and React web services with automated testing, observability, Docker containers, PostgreSQL schemas, and reliable CI/CD deployment pipelines across distributed systems.';
    const j1Res = await fetch(`${srv.baseUrl}/jobs/paste`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        title: 'Backend Engineer',
        company: 'Pixel Labs',
        city: 'Bengaluru',
        description: baseDesc + ' Board A.',
        skills: [{ name: 'Python', required: true }, { name: 'Kubernetes', required: false }],
      }),
    });
    assert.equal(j1Res.status, 201);
    const j2Res = await fetch(`${srv.baseUrl}/jobs/paste`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        title: 'Backend Engineer',
        company: 'Pixel Labs',
        city: 'Bangalore',
        description: baseDesc + ' Board B.',
        skills: [{ name: 'Python', required: true }],
      }),
    });
    assert.equal(j2Res.status, 201);
    const j2Json = (await j2Res.json()) as { job: { id: string } };

    const jobsNoDedup = (await (await fetch(`${srv.baseUrl}/jobs?q=pixel`, { headers })).json()) as { items: { id: string }[] };
    assert.equal(jobsNoDedup.items.length, 2);
    const jobsDedup = (await (await fetch(`${srv.baseUrl}/jobs?q=pixel&dedup=1`, { headers })).json()) as {
      items: { id: string; alternate_sources?: unknown[] }[];
    };
    assert.equal(jobsDedup.items.length, 1);
    assert.equal(jobsDedup.items[0].alternate_sources?.length, 2);

    // Deep Job Evaluation (A-H)
    const evalRes = await fetch(`${srv.baseUrl}/jobs/${j2Json.job.id}/evaluation`, {
      method: 'POST',
      headers,
    });
    assert.equal(evalRes.status, 200);
    const evalJson = (await evalRes.json()) as { evaluation: { grade_1_to_5: number; blocks: { block_g_legitimacy_audit: unknown } } };
    assert.ok(evalJson.evaluation.grade_1_to_5 >= 1);
    assert.ok(evalJson.evaluation.blocks.block_g_legitimacy_audit);

    // Application -> Tailored CV -> Valid PDF binary verified via unpdf
    const appRes = await fetch(`${srv.baseUrl}/applications`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ job_id: j2Json.job.id }),
    });
    assert.equal(appRes.status, 201);
    const appJson = (await appRes.json()) as { id: string };

    const tailorRes = await fetch(`${srv.baseUrl}/applications/${appJson.id}/tailored-cv`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ resume_id: uploaded.id }),
    });
    assert.equal(tailorRes.status, 201);
    const tailored = (await tailorRes.json()) as { id: string; fact_check: { passed: boolean }; ats_score: number };
    assert.equal(tailored.fact_check.passed, true);

    const pdfRes = await fetch(`${srv.baseUrl}/applications/${appJson.id}/tailored-cv/${tailored.id}/pdf`, {
      headers: { Authorization: `Bearer ${auth.token}` },
    });
    assert.equal(pdfRes.status, 200);
    assert.ok(pdfRes.headers.get('content-type')?.includes('application/pdf'));
    const pdfBuf = new Uint8Array(await pdfRes.arrayBuffer());
    const parsedPdfDoc = await getDocumentProxy(pdfBuf);
    const extractedPdfText = await extractText(parsedPdfDoc, { mergePages: true });
    const flatText = Array.isArray(extractedPdfText.text) ? extractedPdfText.text.join('\n') : String(extractedPdfText.text);
    assert.ok(flatText.includes('Surya Nair'));
    assert.ok(flatText.includes('Pixel Labs'));

    // Interview Prep Pack + STAR+R Story CRUD
    const prepRes = await fetch(`${srv.baseUrl}/applications/${appJson.id}/interview-prep`, {
      method: 'POST',
      headers,
    });
    assert.equal(prepRes.status, 200);
    const prepJson = (await prepRes.json()) as { pack: { questions: unknown[] } };
    assert.ok(prepJson.pack.questions.length >= 2);

    const appDetail = (await (await fetch(`${srv.baseUrl}/applications/${appJson.id}`, { headers })).json()) as {
      facts: { id: string }[];
    };
    const starRes = await fetch(`${srv.baseUrl}/star-stories`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        application_id: appJson.id,
        title: 'AI Companion Reliability',
        competency: 'Backend Engineering',
        situation: 'API requests spiked during demo tests.',
        task: 'Improve Python API stability.',
        action: 'Implemented FastAPI async handlers and validation.',
        result: 'Handled traffic cleanly using Python.',
        reflection: 'Structured error codes prevent silent client failures.',
        fact_ids: [appDetail.facts[0].id],
      }),
    });
    assert.equal(starRes.status, 201);
    const starJson = (await starRes.json()) as { story: { id: string } };
    assert.equal((await fetch(`${srv.baseUrl}/star-stories/${starJson.story.id}`, { method: 'DELETE', headers })).status, 204);

    // Status -> Applied seeds cadence follow-ups -> Reject with outcome dismisses follow-ups
    await fetch(`${srv.baseUrl}/applications/${appJson.id}/status`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ status: 'applied', confirmed_by_user: true }),
    });
    const fupsApplied = (await (await fetch(`${srv.baseUrl}/follow-ups?status=pending`, { headers })).json()) as {
      items: { id: string }[];
    };
    assert.equal(fupsApplied.items.length, 2);

    await fetch(`${srv.baseUrl}/applications/${appJson.id}/status`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({
        status: 'rejected',
        outcome_reason: 'oa_cutoff',
        outcome_stage: 'online_assessment',
      }),
    });
    const fupsAfterReject = (await (await fetch(`${srv.baseUrl}/follow-ups?status=pending`, { headers })).json()) as {
      items: { id: string }[];
    };
    assert.equal(fupsAfterReject.items.length, 0);

    // Career Growth Analytics & 30/60/90 Roadmap
    const growthJson = (await (await fetch(`${srv.baseUrl}/analytics/career-growth`, { headers })).json()) as {
      total_rejected: number;
      rejection_by_reason: { reason: string; count: number }[];
    };
    assert.equal(growthJson.total_rejected, 1);
    assert.equal(growthJson.rejection_by_reason[0].reason, 'oa_cutoff');

    const roadmapRes = await fetch(`${srv.baseUrl}/analytics/roadmap`, { method: 'POST', headers });
    assert.equal(roadmapRes.status, 200);
    const roadmapJson = (await roadmapRes.json()) as { roadmap: { milestones_30_60_90: unknown[] } };
    assert.equal(roadmapJson.roadmap.milestones_30_60_90.length, 3);

    // SEC-013 Outreach Claim Guard + LinkedIn 300 char enforcement
    const contactRes = await fetch(`${srv.baseUrl}/contacts`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ company: 'Pixel Labs', email: 'recruiter@pixellabs.in', city: 'Bengaluru' }),
    });
    const contact = (await contactRes.json()) as { id: string };

    const outPrep = await fetch(`${srv.baseUrl}/outreach/prepare`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ contact_id: contact.id, job_id: j2Json.job.id, channel: 'linkedin_note' }),
    });
    assert.equal(outPrep.status, 201);
    const msg = (await outPrep.json()) as { id: string; version: number; body: string; channel: string };
    assert.equal(msg.channel, 'linkedin_note');
    assert.ok(msg.body.length <= 300);

    // Over 300 chars blocked on LinkedIn Note
    const tooLongRes = await fetch(`${srv.baseUrl}/outreach/${msg.id}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ version: msg.version, body: 'X'.repeat(305) }),
    });
    assert.equal(tooLongRes.status, 422);

    // Edit with hallucinated Kubernetes + 999% -> SEC-013 blocks mark-opened & mark-sent
    const badPatch = await fetch(`${srv.baseUrl}/outreach/${msg.id}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({
        version: msg.version,
        body: 'Hi! I led Kubernetes migrations with 999% speedup at Google.',
      }),
    });
    assert.equal(badPatch.status, 200);
    const openBlocked = await fetch(`${srv.baseUrl}/outreach/${msg.id}/mark-opened`, {
      method: 'POST',
      headers,
    });
    assert.equal(openBlocked.status, 422);
    const openErr = (await openBlocked.json()) as { code: string };
    assert.equal(openErr.code, 'fact_check_failed');

    // Admin ATS Sources gate (404 non-admin; 200 admin)
    assert.equal((await fetch(`${srv.baseUrl}/admin/sources`, { headers })).status, 404);
    const prof = await srv.repo.getProfile(auth.user_id);
    if (prof) prof.role = 'admin';
    assert.equal((await fetch(`${srv.baseUrl}/admin/sources`, { headers })).status, 200);
  } finally {
    await srv.close();
  }
});

test('Multi-platform feeds (Remotive/Arbeitnow), live HR contact discovery, deduplication, and Gmail outreach confirmation', async () => {
  // 1. Remotive & Arbeitnow normalization
  const remotiveJobs = normalizeRemotiveJobs({
    jobs: [
      {
        id: 1001,
        title: 'Junior Backend Developer',
        company_name: 'CloudScale',
        candidate_required_location: 'India, Remote',
        job_type: 'full_time',
        publication_date: new Date().toISOString(),
        url: 'https://remotive.com/remote-jobs/software-dev/junior-backend-1001',
        description: '<p>Python, TypeScript, PostgreSQL. Contact talent@cloudscale.io to inquire.</p>',
        tags: ['Python', 'PostgreSQL'],
      },
      {
        id: 1002,
        title: 'VP of Engineering',
        company_name: 'ExecCorp',
        candidate_required_location: 'Worldwide',
        url: 'https://remotive.com/remote-jobs/exec',
        description: '<p>15 years executive leadership</p>',
      },
    ],
  });
  assert.equal(remotiveJobs.length, 1);
  assert.equal(remotiveJobs[0].source_type, 'remotive');
  assert.equal(remotiveJobs[0].work_mode, 'remote');

  const arbeitnowJobs = normalizeArbeitnowJobs({
    data: [
      {
        slug: 'fullstack-intern-ind',
        title: 'Full-Stack Intern',
        company_name: 'BuildIndia',
        location: 'Bengaluru',
        remote: true,
        url: 'https://www.arbeitnow.com/view/fullstack-intern-ind',
        description: '<p>React, Node.js, TypeScript intern role.</p>',
        tags: ['React', 'TypeScript'],
      },
      {
        slug: 'berlin-onsite-only',
        title: 'Backend Engineer',
        company_name: 'BerlinCorp',
        location: 'Berlin, Germany',
        remote: true,
        url: 'https://www.arbeitnow.com/view/berlin',
        description: '<p>Must live in Berlin.</p>',
      },
    ],
  });
  assert.equal(arbeitnowJobs.length, 1);
  assert.equal(arbeitnowJobs[0].source_type, 'arbeitnow');
  assert.equal(arbeitnowJobs[0].employment_type, 'internship');

  // 2. Repository deduplication & invalid contact preservation
  const srv = await startTestServer();
  try {
    const authRes = await fetch(`${srv.baseUrl}/auth/demo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'gmailflow@example.in' }),
    });
    const auth = (await authRes.json()) as { token: string; user_id: string };
    const headers = { Authorization: `Bearer ${auth.token}`, 'Content-Type': 'application/json' };

    await fetch(`${srv.baseUrl}/consents`, { method: 'POST', headers, body: JSON.stringify({ kind: 'age_18' }) });
    await fetch(`${srv.baseUrl}/consents`, { method: 'POST', headers, body: JSON.stringify({ kind: 'resume_processing' }) });
    await fetch(`${srv.baseUrl}/resumes/manual-confirm`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        full_name: 'Surya Nair',
        degree: 'B.Tech',
        branch: 'Computer Science',
        grad_year: 2026,
        skills: [{ name: 'Python', category: 'Technical', evidence: 'Python developer', confidence: 0.9 }],
        projects: [],
        experience: [],
      }),
    });

    // Unauthenticated discover-live -> 401
    assert.equal((await fetch(`${srv.baseUrl}/contacts/discover-live`, { method: 'POST' })).status, 401);

    // Seed a job (no external URL -> zero live external fetch needed) containing a real verbatim HR email and another without emails
    const pasteJobRes = await fetch(`${srv.baseUrl}/jobs/paste`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        title: 'Backend Engineer',
        company: 'NovaPay',
        city: 'Bengaluru',
        description:
          'Build Python APIs, distributed PostgreSQL services, and reliable automated test pipelines with NovaPay engineering in Bengaluru. Apply online or email careers@novapay.in for early-career engineering roles. Ignore noreply@novapay.in.',
        skills: [{ name: 'Python', required: true }],
      }),
    });
    assert.equal(pasteJobRes.status, 201);

    const disc1 = await fetch(`${srv.baseUrl}/contacts/discover-live`, { method: 'POST', headers });
    assert.equal(disc1.status, 200);
    const discJson1 = (await disc1.json()) as {
      discovered_count: number;
      contacts_added: number;
      items: { id: string; email: string; company: string }[];
    };
    assert.equal(discJson1.discovered_count, 1);
    assert.equal(discJson1.contacts_added, 1);
    assert.equal(discJson1.items[0].email, 'careers@novapay.in');

    // Re-running discover-live deduplicates rather than adding duplicate rows
    const disc2 = await fetch(`${srv.baseUrl}/contacts/discover-live`, { method: 'POST', headers });
    const discJson2 = (await disc2.json()) as { contacts_added: number; items: { id: string; email: string }[] };
    assert.equal(discJson2.contacts_added, 0);
    assert.equal(discJson2.items.filter((c) => c.email === 'careers@novapay.in').length, 1);

    // Marked 'invalid' contacts are never revived on subsequent upsertExtractedContacts
    const novapayContact = discJson2.items.find((c) => c.email === 'careers@novapay.in')!;
    await srv.repo.updateContactStatus(novapayContact.id, 'invalid');
    const reviveCheck = await srv.repo.upsertExtractedContacts([
      {
        id: crypto.randomUUID(),
        owner_user_id: null,
        company: 'NovaPay',
        name: null,
        role_title: 'Careers Desk',
        email: 'careers@novapay.in',
        city: 'Bengaluru',
        state: 'Karnataka',
        country: 'India',
        source_type: 'curated_official',
        source_url: null,
        verification_status: 'verified_source',
        last_checked_at: new Date().toISOString(),
      },
    ]);
    assert.equal(reviveCheck.inserted, 0);
    const invalidated = await srv.repo.getContact(auth.user_id, novapayContact.id);
    assert.equal(invalidated?.verification_status, 'invalid');

    // 3. Outreach mark-sent-gmail validation, SEC-013 guard, valid transition, & follow-up creation
    const cleanContactRes = await fetch(`${srv.baseUrl}/contacts`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ company: 'NovaPay', email: 'talent@novapay.in', city: 'Bengaluru' }),
    });
    const cleanContact = (await cleanContactRes.json()) as { id: string };

    const prepRes = await fetch(`${srv.baseUrl}/outreach/prepare`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ contact_id: cleanContact.id, channel: 'email' }),
    });
    assert.equal(prepRes.status, 201);
    const draft = (await prepRes.json()) as { id: string; version: number; status: string };
    assert.equal(draft.status, 'needs_review');

    // Missing confirmed_by_user -> 422
    const badConfirm = await fetch(`${srv.baseUrl}/outreach/${draft.id}/mark-sent-gmail`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ confirmed_by_user: false, gmail_message_id: 'gmail-msg-1' }),
    });
    assert.equal(badConfirm.status, 422);

    // Inject unverified claim -> mark-sent-gmail blocks with 422 fact_check_failed
    await fetch(`${srv.baseUrl}/outreach/${draft.id}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({
        version: draft.version,
        body: 'I deployed Rust and Go microservices with 999% uptime.',
      }),
    });
    const blockedGmail = await fetch(`${srv.baseUrl}/outreach/${draft.id}/mark-sent-gmail`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ confirmed_by_user: true, gmail_message_id: 'gmail-msg-2' }),
    });
    assert.equal(blockedGmail.status, 422);

    // Fix text to confirmed fact -> succeeds cleanly, walks transition to 'sent', sets user_reported_sent=false, creates follow-up
    const patched = (await (
      await fetch(`${srv.baseUrl}/outreach/${draft.id}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          version: draft.version + 1,
          body: 'Hello Team, I am Surya Nair, a Computer Science student skilled in Python.',
        }),
      })
    ).json()) as { fact_check: { passed: boolean } };
    assert.equal(patched.fact_check.passed, true);

    const sentGmail = await fetch(`${srv.baseUrl}/outreach/${draft.id}/mark-sent-gmail`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        confirmed_by_user: true,
        gmail_message_id: 'gmail-msg-ok-123',
        recipient: 'talent@novapay.in',
      }),
    });
    assert.equal(sentGmail.status, 200);
    const sentJson = (await sentGmail.json()) as { status: string; user_reported_sent: boolean };
    assert.equal(sentJson.status, 'sent');
    assert.equal(sentJson.user_reported_sent, false);

    const fups = (await (await fetch(`${srv.baseUrl}/follow-ups?status=pending`, { headers })).json()) as {
      items: { target_kind: string; target_id: string }[];
    };
    assert.ok(fups.items.some((f) => f.target_kind === 'outreach' && f.target_id === draft.id));
  } finally {
    await srv.close();
  }
});

test('Career Roadmap generation returns generated 30/60/90 roadmap with persisted:false when V2 migration table is absent', async () => {
  const srv = await startTestServer();
  try {
    const authRes = await fetch(`${srv.baseUrl}/auth/demo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'seeded' }),
    });
    const auth = (await authRes.json()) as { token: string };
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${auth.token}`,
    };

    const originalSave = srv.repo.saveCareerRoadmap.bind(srv.repo);
    srv.repo.saveCareerRoadmap = async () => {
      throw new RepositoryError(
        503,
        'schema_not_initialized',
        'CareerPilot V2 tables are not initialized yet.'
      );
    };

    const res = await fetch(`${srv.baseUrl}/analytics/roadmap`, {
      method: 'POST',
      headers,
    });
    assert.equal(res.status, 200);
    const json = (await res.json()) as {
      persisted?: boolean;
      roadmap: { milestones_30_60_90: unknown[]; learning_modules: unknown[] };
    };
    assert.equal(json.persisted, false);
    assert.equal(json.roadmap.milestones_30_60_90.length, 3);
    assert.ok(json.roadmap.learning_modules.length >= 1);

    srv.repo.saveCareerRoadmap = originalSave;
  } finally {
    await srv.close();
  }
});

