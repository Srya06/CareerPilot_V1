import PDFDocument from 'pdfkit';
import type { ResumeEntry, ResumeSkill, TailoredResumeVersion, UserProfile } from '../src/types.ts';

/**
 * Generates an ATS-safe single-column PDF binary from verified candidate data and tailored content.
 * Pure Node.js pdfkit (zero HTML/Puppeteer, zero external network fonts/assets).
 */
export async function generateTailoredResumePdf(params: {
  profile: UserProfile;
  tailored: TailoredResumeVersion;
  skills: ResumeSkill[];
  entries: ResumeEntry[];
  jobTitle: string;
  company: string;
}): Promise<Buffer> {
  const { profile, tailored, skills, entries, company } = params;

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 44, bottom: 44, left: 48, right: 48 },
      info: {
        Title: `${profile.full_name || 'Candidate'} - Tailored Resume (${company})`,
        Author: profile.full_name || 'CareerPilot Candidate',
        Subject: tailored.target_headline,
        Creator: 'CareerPilot ATS Builder',
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err: Error) => reject(err));

    const headerColor = '#111827';
    const bodyColor = '#1F2937';
    const mutedColor = '#4B5563';
    const ruleColor = '#D1D5DB';

    // Header
    doc
      .fillColor(headerColor)
      .font('Helvetica-Bold')
      .fontSize(18)
      .text(profile.full_name || 'Candidate', { align: 'left' });

    doc
      .moveDown(0.15)
      .fillColor('#1F6F5C')
      .font('Helvetica-Bold')
      .fontSize(10.5)
      .text(tailored.target_headline);

    const contactParts = [
      profile.email,
      profile.institution ? `${profile.degree ?? ''} ${profile.branch ?? ''} · ${profile.institution}`.trim() : null,
      profile.grad_year ? `Class of ${profile.grad_year}` : null,
    ].filter(Boolean);

    if (contactParts.length > 0) {
      doc
        .moveDown(0.2)
        .fillColor(mutedColor)
        .font('Helvetica')
        .fontSize(9)
        .text(contactParts.join('  |  '));
    }

    const drawSectionHeading = (title: string) => {
      doc.moveDown(0.65);
      doc.fillColor(headerColor).font('Helvetica-Bold').fontSize(10.5).text(title.toUpperCase());
      const y = doc.y + 2;
      doc.moveTo(48, y).lineTo(547, y).lineWidth(0.75).strokeColor(ruleColor).stroke();
      doc.moveDown(0.35);
    };

    // Summary
    if (tailored.summary?.text) {
      drawSectionHeading('Summary');
      doc
        .fillColor(bodyColor)
        .font('Helvetica')
        .fontSize(9.5)
        .lineGap(2)
        .text(tailored.summary.text, { align: 'left' });
    }

    // Highlighted & Verified Skills
    const verifiedSkillNames = Array.from(
      new Set([
        ...tailored.skills_highlighted,
        ...skills.filter((s) => s.confirmed).map((s) => s.name),
      ])
    ).slice(0, 18);

    if (verifiedSkillNames.length > 0) {
      drawSectionHeading('Technical Skills');
      doc
        .fillColor(bodyColor)
        .font('Helvetica')
        .fontSize(9.5)
        .lineGap(2)
        .text(verifiedSkillNames.join(' · '));
    }

    // Targeted Impact Highlights (Tailored Bullets)
    if (tailored.bullets.length > 0) {
      drawSectionHeading('Role-Aligned Highlights');
      for (const bullet of tailored.bullets) {
        doc
          .fillColor(bodyColor)
          .font('Helvetica')
          .fontSize(9.5)
          .lineGap(2)
          .text(`•  ${bullet.text}`, { indent: 6 });
        doc.moveDown(0.15);
      }
    }

    // Experience & Projects from Confirmed Entries
    const expEntries = entries.filter((e) => e.confirmed && e.kind === 'experience');
    if (expEntries.length > 0) {
      drawSectionHeading('Experience');
      for (const item of expEntries.slice(0, 4)) {
        const titleLine = [item.title, item.organisation].filter(Boolean).join(' — ');
        const dates = [item.start_date, item.end_date].filter(Boolean).join(' to ');
        doc.fillColor(headerColor).font('Helvetica-Bold').fontSize(9.5).text(titleLine);
        if (dates) {
          doc.fillColor(mutedColor).font('Helvetica').fontSize(8.5).text(dates);
        }
        if (item.description) {
          doc.fillColor(bodyColor).font('Helvetica').fontSize(9.2).lineGap(1.5).text(item.description);
        }
        doc.moveDown(0.35);
      }
    }

    const projectEntries = entries.filter((e) => e.confirmed && e.kind === 'project');
    if (projectEntries.length > 0) {
      drawSectionHeading('Projects');
      for (const item of projectEntries.slice(0, 4)) {
        const techSuffix = item.technologies.length > 0 ? ` (${item.technologies.slice(0, 5).join(', ')})` : '';
        doc.fillColor(headerColor).font('Helvetica-Bold').fontSize(9.5).text(`${item.title}${techSuffix}`);
        if (item.description) {
          doc.fillColor(bodyColor).font('Helvetica').fontSize(9.2).lineGap(1.5).text(item.description);
        }
        doc.moveDown(0.35);
      }
    }

    // Education & Certifications
    const eduEntries = entries.filter((e) => e.confirmed && e.kind === 'education');
    if (eduEntries.length > 0 || profile.degree || profile.institution) {
      drawSectionHeading('Education');
      if (eduEntries.length > 0) {
        for (const ed of eduEntries.slice(0, 2)) {
          const line = [ed.title, ed.organisation, ed.end_date].filter(Boolean).join(' · ');
          doc.fillColor(bodyColor).font('Helvetica').fontSize(9.5).text(line);
        }
      } else {
        const line = [
          [profile.degree, profile.branch].filter(Boolean).join(' in '),
          profile.institution,
          profile.grad_year ? String(profile.grad_year) : null,
        ]
          .filter(Boolean)
          .join(' · ');
        doc.fillColor(bodyColor).font('Helvetica').fontSize(9.5).text(line);
      }
    }

    doc.end();
  });
}
