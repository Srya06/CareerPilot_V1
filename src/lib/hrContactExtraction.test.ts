import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractCompanyLinksFromHtml,
  extractVerifiedHrEmailsFromContent,
  toRecruiterContactRecord,
} from './hrContactExtraction.ts';
import { buildRawGmailMime, formatGmailAuthError } from './gmailMime.ts';

test('extractVerifiedHrEmailsFromContent extracts verbatim mailto/plain HR emails and rejects non-HR/system addresses', () => {
  const html = `
    <div>
      <p>Apply now at Pixel Labs! Send questions to Ananya Rao (ananya.rao@pixellabs.in) or
      <a href="mailto:campus.hiring@pixellabs.in">campus.hiring@pixellabs.in</a>.</p>
      <p>System emails to ignore: noreply@pixellabs.in, privacy@pixellabs.in, support@pixellabs.in,
      accommodations@pixellabs.in, bot@boards.greenhouse.io, foo@example.com,
      9f8b2a1c3d4e5f6a7b8c9d0e1f2a3b4c@pixellabs.in</p>
    </div>
  `;

  const extracted = extractVerifiedHrEmailsFromContent({
    company: 'Pixel Labs',
    htmlOrText: html,
    sourceUrl: 'https://boards.greenhouse.io/pixellabs/jobs/123',
    city: 'Bengaluru',
  });

  const emails = extracted.map((c) => c.email).sort();
  assert.deepEqual(emails, ['ananya.rao@pixellabs.in', 'campus.hiring@pixellabs.in']);

  const ananya = extracted.find((c) => c.email === 'ananya.rao@pixellabs.in');
  assert.equal(ananya?.name, 'Ananya Rao');
  assert.equal(ananya?.verification_status, 'verified_source');
  assert.equal(ananya?.source_type, 'curated_official');
  assert.equal(ananya?.source_url, 'https://boards.greenhouse.io/pixellabs/jobs/123');

  const campus = extracted.find((c) => c.email === 'campus.hiring@pixellabs.in');
  assert.equal(campus?.role_title, 'Early-Career & Campus Recruiting');

  const record = toRecruiterContactRecord(campus!, 'contact-1');
  assert.equal(record.id, 'contact-1');
  assert.equal(record.email, 'campus.hiring@pixellabs.in');
  assert.equal(record.owner_user_id, null);
});

test('extractVerifiedHrEmailsFromContent never fabricates emails when none exist in content', () => {
  const empty = extractVerifiedHrEmailsFromContent({
    company: 'Razorpay',
    htmlOrText: '<p>We are hiring Backend Engineers in Bengaluru using Python and FastAPI. Apply on portal.</p>',
    sourceUrl: 'https://boards.greenhouse.io/razorpay/jobs/999',
  });
  assert.deepEqual(empty, []);
});

test('extractCompanyLinksFromHtml extracts official company career/contact pages while skipping blocked ATS social hosts', () => {
  const links = extractCompanyLinksFromHtml(
    `
      <a href="https://www.linkedin.com/company/acme">LinkedIn</a>
      <a href="https://acme.in/careers">Careers</a>
      <a href="https://boards.greenhouse.io/acme/jobs/2">Same ATS</a>
      <a href="https://acme.in/contact">Contact</a>
    `,
    'https://boards.greenhouse.io/acme/jobs/1'
  );
  assert.deepEqual(links, ['https://acme.in/careers', 'https://acme.in/contact']);
});

test('buildRawGmailMime creates RFC 2822 base64url MIME and blocks CR/LF header injection', () => {
  const encoded = buildRawGmailMime({
    to: 'talent@pixellabs.in',
    subject: 'Backend Engineer Application — Surya',
    body: 'Hello Team,\n\nI noticed the Backend Engineer role at Pixel Labs.',
  });
  assert.ok(!encoded.includes('+'));
  assert.ok(!encoded.includes('/'));
  assert.ok(!encoded.includes('='));

  const padded = encoded.replace(/-/g, '+').replace(/_/g, '/');
  const decoded = Buffer.from(padded, 'base64').toString('utf8');
  assert.ok(decoded.includes('To: talent@pixellabs.in\r\n'));
  assert.ok(decoded.includes('Subject: =?UTF-8?B?'));
  assert.ok(decoded.includes('\r\n\r\nHello Team,\r\n\r\n'));

  assert.throws(
    () =>
      buildRawGmailMime({
        to: 'talent@pixellabs.in\r\nBcc: attacker@evil.test',
        subject: 'Hi',
        body: 'Hello',
      }),
    /Invalid recipient email header/
  );
  assert.throws(
    () =>
      buildRawGmailMime({
        to: 'talent@pixellabs.in',
        subject: 'Hi\nCc: attacker@evil.test',
        body: 'Hello',
      }),
    /Invalid email subject header/
  );
});

test('formatGmailAuthError translates Firebase Auth popup, domain, and access errors cleanly', () => {
  const closedMsg = formatGmailAuthError({ code: 'auth/popup-closed-by-user', message: 'Firebase: Error (auth/popup-closed-by-user).' });
  assert.match(closedMsg, /Continue/i);
  assert.match(closedMsg, /unverified|verified/i);

  const blockedMsg = formatGmailAuthError({ code: 'auth/popup-blocked' });
  assert.match(blockedMsg, /Allow popups/i);

  const domainMsg = formatGmailAuthError({ code: 'auth/unauthorized-domain' }, 'careerpilot.vercel.app');
  assert.match(domainMsg, /careerpilot\.vercel\.app/);
  assert.match(domainMsg, /Authorized domains/i);

  const deniedMsg = formatGmailAuthError({ code: 'auth/access-denied' });
  assert.match(deniedMsg, /Test users/i);
});
