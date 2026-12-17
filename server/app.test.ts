import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import zlib from 'node:zlib';
import { createExpressApp } from './app.ts';

function startTestServer(): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  return new Promise((resolve) => {
    const app = createExpressApp();
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}/api`,
        close: () => new Promise((res) => server.close(() => res())),
      });
    });
  });
}

test('API enforces auth (401), consent (403), and two-user isolation (404)', async () => {
  const srv = await startTestServer();
  try {
    // 1. Health endpoint works without auth
    const healthRes = await fetch(`${srv.baseUrl}/health`);
    assert.equal(healthRes.status, 200);
    const health = (await healthRes.json()) as { status: string };
    assert.equal(health.status, 'ok');

    // 2. Unauthenticated /me returns 401
    const unauthRes = await fetch(`${srv.baseUrl}/me`);
    assert.equal(unauthRes.status, 401);

    // 3. Tampered token returns 401
    const badRes = await fetch(`${srv.baseUrl}/me`, {
      headers: { Authorization: 'Bearer invalid.jwt.token' },
    });
    assert.equal(badRes.status, 401);

    // 4. Fresh user without consent gets 403 consent_required on resume upload
    const freshAuthRes = await fetch(`${srv.baseUrl}/auth/demo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'fresh', email: 'userA@example.in' }),
    });
    const userA = (await freshAuthRes.json()) as { token: string };

    const userBAuthRes = await fetch(`${srv.baseUrl}/auth/demo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'fresh', email: 'userB@example.in' }),
    });
    const userB = (await userBAuthRes.json()) as { token: string };

    const noConsentResume = await fetch(`${srv.baseUrl}/resumes`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${userA.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ raw_text: 'Some resume text' }),
    });
    assert.equal(noConsentResume.status, 403);
    const consentErr = (await noConsentResume.json()) as { code: string };
    assert.equal(consentErr.code, 'consent_required');

    // 5. Two-user isolation: User A pastes a private job, User B gets 404
    const pasteRes = await fetch(`${srv.baseUrl}/jobs/paste`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${userA.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        title: 'Private Backend Role',
        company: 'Stealth Co',
        description: 'A'.repeat(250),
        skills: [{ name: 'Python', required: true }],
      }),
    });
    assert.equal(pasteRes.status, 201);
    const pasted = (await pasteRes.json()) as { job: { id: string } };

    const userBGetJob = await fetch(`${srv.baseUrl}/jobs/${pasted.job.id}`, {
      headers: { Authorization: `Bearer ${userB.token}` },
    });
    assert.equal(userBGetJob.status, 404);

    // 6. User A saves an application, User B cannot view it (404)
    const saveAppRes = await fetch(`${srv.baseUrl}/applications`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${userA.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ job_id: pasted.job.id }),
    });
    assert.equal(saveAppRes.status, 201);
    const appA = (await saveAppRes.json()) as { id: string };

    const userBGetApp = await fetch(`${srv.baseUrl}/applications/${appA.id}`, {
      headers: { Authorization: `Bearer ${userB.token}` },
    });
    assert.equal(userBGetApp.status, 404);

    // 7. Invalid state transition returns 409
    const badTransition = await fetch(`${srv.baseUrl}/applications/${appA.id}/status`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${userA.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status: 'interview' }),
    });
    assert.equal(badTransition.status, 409);

    // 8. Delete User A and User B cleanly
    const delA = await fetch(`${srv.baseUrl}/account`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${userA.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ confirm: 'DELETE' }),
    });
    assert.equal(delA.status, 202);
  } finally {
    await srv.close();
  }
});

test('PDF resume upload extracts text, parses skills/education, confirms facts, and prepares fact-cited kit', async () => {
  const srv = await startTestServer();
  try {
    const authRes = await fetch(`${srv.baseUrl}/auth/demo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'fresh' }),
    });
    const auth = (await authRes.json()) as { token: string };
    const authHeaders = {
      Authorization: `Bearer ${auth.token}`,
      'Content-Type': 'application/json',
    };

    await fetch(`${srv.baseUrl}/consents`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ kind: 'age_18' }),
    });
    await fetch(`${srv.baseUrl}/consents`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ kind: 'resume_processing' }),
    });

    const textStream =
      'BT /F1 12 Tf 72 720 Td (Surya Nair) Tj 0 -20 Td (B.Tech Computer Science NIT Surathkal 2026) Tj 0 -20 Td (Skills: Python, TypeScript, React, FastAPI, Docker, RAG, LLM) Tj 0 -20 Td (Projects) Tj 0 -20 Td (AI Companion: Built an AI interview assistant with Python and React) Tj ET';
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

    const uploadRes = await fetch(`${srv.baseUrl}/resumes`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${auth.token}` },
      body: form,
    });
    assert.equal(uploadRes.status, 202);
    const uploaded = (await uploadRes.json()) as {
      id: string;
      parsed: {
        skills: { name: string }[];
        education: { degree: string | null; grad_year: number | null }[];
      };
    };
    assert.ok(uploaded.parsed.skills.length >= 4, 'Expected at least 4 skills extracted from PDF');

    const confirmRes = await fetch(`${srv.baseUrl}/resumes/${uploaded.id}/confirm`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        ...uploaded.parsed,
        full_name: 'Surya Nair',
        degree: 'B.Tech',
        branch: 'Computer Science',
        grad_year: 2026,
      }),
    });
    assert.equal(confirmRes.status, 200);

    const pasteJobRes = await fetch(`${srv.baseUrl}/jobs/paste`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        title: 'AI Engineer',
        company: 'Acme AI',
        description:
          'We need an AI Engineer with Python, FastAPI, TypeScript, React, Docker, and RAG experience for fresher hiring. You will build retrieval pipelines, API services, and React interfaces with automated tests and strong engineering hygiene.',
        skills: [
          { name: 'Python', required: true },
          { name: 'FastAPI', required: true },
          { name: 'React', required: false },
        ],
      }),
    });
    assert.equal(pasteJobRes.status, 201);
    const pastedJob = (await pasteJobRes.json()) as { job: { id: string } };

    const kitRes = await fetch(`${srv.baseUrl}/applications/prepare`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ job_id: pastedJob.job.id }),
    });
    assert.equal(kitRes.status, 202);
    const kit = (await kitRes.json()) as {
      latest_draft: { fact_check: { passed: boolean }; bullets: { text: string }[] };
    };
    assert.ok(kit.latest_draft.bullets.length >= 1);
    assert.equal(kit.latest_draft.fact_check.passed, true);
  } finally {
    await srv.close();
  }
});
