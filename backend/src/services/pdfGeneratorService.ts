import PDFDocument from 'pdfkit';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import hljs from 'highlight.js';
import {
  GeneratedPdfRecord,
  StructuredLectureNotes,
  TeacherProfile,
} from '@teaching-workspace/shared';
import { getFirestoreDb } from '../config/firebase';
import { savePdfBuffer } from './pdfStorageService';
import { AppError } from '../middleware/errorHandler';

interface TocEntry {
  title: string;
  dest: string;
  pageNumber: number;
}

function findUnicodeFontPath(): { regular?: string; bold?: string } {
  const candidates = [
    path.resolve(process.cwd(), 'assets/fonts/NotoSans-Regular.ttf'),
    'C:\\Windows\\Fonts\\Nirmala.ttf',
    'C:\\Windows\\Fonts\\arial.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
    '/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf',
  ];
  const boldCandidates = [
    path.resolve(process.cwd(), 'assets/fonts/NotoSans-Bold.ttf'),
    'C:\\Windows\\Fonts\\NirmalaB.ttf',
    'C:\\Windows\\Fonts\\arialbd.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
    '/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf',
  ];

  return {
    regular: candidates.find((p) => fs.existsSync(p)),
    bold: boldCandidates.find((p) => fs.existsSync(p)),
  };
}

function ensureSpace(doc: PDFKit.PDFDocument, requiredHeight: number) {
  const bottomLimit = doc.page.height - doc.page.margins.bottom - 24;
  if (doc.y + requiredHeight > bottomLimit) {
    doc.addPage();
  }
}

function renderCodeBlock(
  doc: PDFKit.PDFDocument,
  title: string,
  language: string,
  code: string
) {
  const padding = 10;
  const maxWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const lines = code.split('\n');
  const estimatedHeight = Math.min(lines.length * 12 + 34, 340);
  ensureSpace(doc, estimatedHeight);

  doc
    .fontSize(9.5)
    .fillColor('#1e293b')
    .text(`${title} (${language.toUpperCase()})`, { continued: false });
  doc.moveDown(0.25);

  const boxTop = doc.y;
  const boxHeight = Math.max(36, lines.length * 12.5 + padding * 2);

  // If code block is taller than remaining page, render line-by-line with page breaks
  if (boxTop + boxHeight > doc.page.height - doc.page.margins.bottom - 24) {
    doc.font('Courier').fontSize(8.5).fillColor('#0f172a');
    for (const line of lines) {
      ensureSpace(doc, 16);
      doc.text(line, doc.page.margins.left + 8, doc.y, {
        width: maxWidth - 16,
      });
    }
    doc.moveDown(0.5);
    return;
  }

  doc
    .save()
    .roundedRect(doc.page.margins.left, boxTop, maxWidth, boxHeight, 4)
    .fill('#0f172a')
    .restore();

  doc.y = boxTop + padding;
  doc.font('Courier').fontSize(8.5);

  // Simple token colorization via highlight.js keywords/strings/comments
  let highlighted = '';
  try {
    highlighted = hljs.highlight(code, {
      language: language.toLowerCase(),
      ignoreIllegals: true,
    }).value;
  } catch {
    highlighted = code;
  }
  void highlighted; // Keep line-accurate layout in PDFKit

  for (const line of lines) {
    const trimmed = line.trim();
    const isComment =
      trimmed.startsWith('#') || trimmed.startsWith('//') || trimmed.startsWith('/*');
    doc
      .fillColor(isComment ? '#94a3b8' : '#e2e8f0')
      .text(line || ' ', doc.page.margins.left + padding, doc.y, {
        width: maxWidth - padding * 2,
        lineBreak: true,
      });
  }

  doc.y = boxTop + boxHeight + 8;
}

export async function buildLecturePdfBuffer(
  notes: StructuredLectureNotes,
  profile?: TeacherProfile
): Promise<{ buffer: Buffer; pageCount: number }> {
  const fonts = findUnicodeFontPath();

  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 56, bottom: 52, left: 50, right: 50 },
    bufferPages: true,
    info: {
      Title: notes.lectureInfo.title,
      Author: notes.lectureInfo.teacherName,
      Subject: notes.lectureInfo.subject,
      Creator: 'AI Teaching Workspace',
    },
  });

  if (fonts.regular) {
    doc.registerFont('Body', fonts.regular);
  }
  if (fonts.bold) {
    doc.registerFont('BodyBold', fonts.bold);
  }

  const bodyFont = fonts.regular ? 'Body' : 'Helvetica';
  const boldFont = fonts.bold ? 'BodyBold' : 'Helvetica-Bold';

  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));

  const tocEntries: TocEntry[] = [];
  const registerSection = (label: string, dest: string) => {
    const pdfWithDest = doc as unknown as {
      addNamedDestination?: (name: string) => void;
    };
    pdfWithDest.addNamedDestination?.(dest);
    const range = doc.bufferedPageRange();
    tocEntries.push({
      title: label,
      dest,
      pageNumber: range.count,
    });
  };

  // ==================== PAGE 1: COVER + TOC PLACEHOLDER ====================
  if (profile?.institutionName) {
    doc
      .font(boldFont)
      .fontSize(11)
      .fillColor('#4f46e5')
      .text(profile.institutionName.toUpperCase(), { align: 'left' });
    doc.moveDown(0.3);
  }

  doc
    .font(boldFont)
    .fontSize(22)
    .fillColor('#0f172a')
    .text(notes.lectureInfo.title);

  doc.moveDown(0.4);
  doc
    .font(bodyFont)
    .fontSize(11)
    .fillColor('#475569')
    .text(
      `Subject: ${notes.lectureInfo.subject}   |   Teacher: ${notes.lectureInfo.teacherName}`
    )
    .text(
      `Date: ${notes.lectureInfo.date}${
        notes.lectureInfo.duration ? `   |   Duration: ${notes.lectureInfo.duration}` : ''
      }`
    );

  doc.moveDown(1);
  doc
    .moveTo(doc.page.margins.left, doc.y)
    .lineTo(doc.page.width - doc.page.margins.right, doc.y)
    .strokeColor('#cbd5e1')
    .stroke();
  doc.moveDown(1);

  doc.font(boldFont).fontSize(14).fillColor('#0f172a').text('Table of Contents');
  doc.moveDown(0.5);
  const tocStartPage = 0;
  const tocStartY = doc.y;

  // Move to Page 2 for lecture content
  doc.addPage();

  // ==================== TOPICS COVERED ====================
  if (notes.topicsCovered.length > 0) {
    registerSection('1. Topics Covered', 'sec_topics');
    doc.font(boldFont).fontSize(15).fillColor('#1e293b').text('1. Topics Covered');
    doc.moveDown(0.5);

    for (const topic of notes.topicsCovered) {
      ensureSpace(doc, 60);
      doc.font(boldFont).fontSize(12).fillColor('#0f172a').text(`• ${topic.mainTopic}`);
      if (topic.subtopics.length > 0) {
        doc
          .font(bodyFont)
          .fontSize(9.5)
          .fillColor('#4f46e5')
          .text(`  Subtopics: ${topic.subtopics.join(', ')}`);
      }
      doc.font(bodyFont).fontSize(10.5).fillColor('#334155').text(topic.explanation);
      doc.moveDown(0.6);
    }
  }

  // ==================== DETAILED NOTES ====================
  if (notes.detailedNotes.length > 0) {
    ensureSpace(doc, 50);
    registerSection('2. Detailed Lecture Notes', 'sec_detailed');
    doc
      .font(boldFont)
      .fontSize(15)
      .fillColor('#1e293b')
      .text('2. Detailed Lecture Notes');
    doc.moveDown(0.5);

    for (const sec of notes.detailedNotes) {
      ensureSpace(doc, 50);
      doc.font(boldFont).fontSize(12.5).fillColor('#0f172a').text(sec.heading);
      doc.moveDown(0.25);

      for (const def of sec.definitions) {
        ensureSpace(doc, 28);
        doc
          .font(boldFont)
          .fontSize(10.5)
          .fillColor('#0f172a')
          .text(`${def.term}: `, { continued: true })
          .font(bodyFont)
          .fillColor('#334155')
          .text(def.definition);
        doc.moveDown(0.2);
      }

      for (const concept of sec.concepts) {
        ensureSpace(doc, 24);
        doc.font(bodyFont).fontSize(10.5).fillColor('#334155').text(`• ${concept}`);
      }

      if (sec.stepByStepSolutions.length > 0) {
        doc.moveDown(0.25);
        doc.font(boldFont).fontSize(10).fillColor('#1e293b').text('Step-by-Step:');
        sec.stepByStepSolutions.forEach((step, idx) => {
          ensureSpace(doc, 20);
          doc
            .font(bodyFont)
            .fontSize(10)
            .fillColor('#334155')
            .text(`${idx + 1}. ${step}`);
        });
      }

      if (sec.examples.length > 0) {
        doc.moveDown(0.25);
        doc.font(boldFont).fontSize(10).fillColor('#1e293b').text('Examples:');
        for (const ex of sec.examples) {
          ensureSpace(doc, 20);
          doc.font(bodyFont).fontSize(10).fillColor('#334155').text(`- ${ex}`);
        }
      }

      doc.moveDown(0.6);
    }
  }

  // ==================== PROGRAMMING CONTENT ====================
  if (notes.programmingContent.length > 0) {
    ensureSpace(doc, 60);
    registerSection('3. Programming & Code Examples', 'sec_code');
    doc
      .font(boldFont)
      .fontSize(15)
      .fillColor('#1e293b')
      .text('3. Programming & Code Examples');
    doc.moveDown(0.5);

    for (const prog of notes.programmingContent) {
      renderCodeBlock(doc, prog.title, prog.language, prog.sourceCode);
      doc.font(bodyFont).fontSize(10).fillColor('#334155').text(prog.explanation);
      if (prog.expectedOutput) {
        doc
          .font('Courier')
          .fontSize(9)
          .fillColor('#0f172a')
          .text(`Expected Output: ${prog.expectedOutput}`);
      }
      if (prog.commonErrors.length > 0) {
        doc
          .font(bodyFont)
          .fontSize(9.5)
          .fillColor('#b91c1c')
          .text(`Common Errors: ${prog.commonErrors.join('; ')}`);
      }
      doc.moveDown(0.7);
    }
  }

  // ==================== MATHEMATICS ====================
  if (notes.mathematics.length > 0) {
    ensureSpace(doc, 50);
    registerSection('4. Mathematical Formulas & Derivations', 'sec_math');
    doc
      .font(boldFont)
      .fontSize(15)
      .fillColor('#1e293b')
      .text('4. Mathematical Formulas & Derivations');
    doc.moveDown(0.5);

    for (const m of notes.mathematics) {
      ensureSpace(doc, 45);
      doc.font(boldFont).fontSize(11).fillColor('#0f172a').text(m.title);
      doc.font('Courier').fontSize(10).fillColor('#4f46e5').text(m.formula);
      if (m.derivation) {
        doc.font(bodyFont).fontSize(10).fillColor('#334155').text(m.derivation);
      }
      if (m.solvedExample) {
        doc
          .font(bodyFont)
          .fontSize(10)
          .fillColor('#334155')
          .text(`Solved Example: ${m.solvedExample}`);
      }
      doc.moveDown(0.5);
    }
  }

  // ==================== REVISION & ASSIGNMENTS ====================
  ensureSpace(doc, 80);
  registerSection('5. Quick Revision Summary', 'sec_revision');
  doc
    .font(boldFont)
    .fontSize(15)
    .fillColor('#1e293b')
    .text('5. Quick Revision Summary');
  doc.moveDown(0.4);
  doc
    .font(bodyFont)
    .fontSize(10.5)
    .fillColor('#334155')
    .text(notes.revisionSection.quickSummary);
  doc.moveDown(0.4);

  for (const pt of notes.revisionSection.keyTakeaways) {
    ensureSpace(doc, 20);
    doc.font(bodyFont).fontSize(10).fillColor('#0f172a').text(`✓ ${pt}`);
  }

  if (notes.assignments.length > 0) {
    doc.moveDown(0.8);
    ensureSpace(doc, 50);
    registerSection('6. Assignments Discussed', 'sec_assignments');
    doc
      .font(boldFont)
      .fontSize(15)
      .fillColor('#1e293b')
      .text('6. Assignments Discussed');
    doc.moveDown(0.4);
    notes.assignments.forEach((a, idx) => {
      ensureSpace(doc, 24);
      doc
        .font(bodyFont)
        .fontSize(10.5)
        .fillColor('#0f172a')
        .text(`${idx + 1}. ${a.question}${a.dueDate ? ` (Due: ${a.dueDate})` : ''}`);
    });
  }

  // ==================== FILL CLICKABLE TOC ON PAGE 1 ====================
  doc.switchToPage(tocStartPage);
  doc.y = tocStartY;
  for (const entry of tocEntries) {
    doc
      .font(bodyFont)
      .fontSize(11)
      .fillColor('#4f46e5')
      .text(`${entry.title}  (Page ${entry.pageNumber})`, {
        goTo: entry.dest,
        underline: false,
      });
    doc.moveDown(0.35);
  }

  // ==================== HEADERS & FOOTERS ON ALL PAGES ====================
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(i);
    if (i > 0) {
      doc
        .font(bodyFont)
        .fontSize(8.5)
        .fillColor('#64748b')
        .text(
          `${notes.lectureInfo.title} — ${notes.lectureInfo.subject}`,
          doc.page.margins.left,
          24,
          { align: 'left' }
        );
    }
    doc
      .font(bodyFont)
      .fontSize(8.5)
      .fillColor('#64748b')
      .text(
        `Page ${i + 1} of ${range.count}`,
        doc.page.margins.left,
        doc.page.height - 34,
        {
          width: doc.page.width - doc.page.margins.left - doc.page.margins.right,
          align: 'right',
        }
      );
  }

  doc.end();
  const buffer = await new Promise<Buffer>((resolve) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
  });

  return { buffer, pageCount: range.count };
}

export async function generateAndStoreLecturePdf(
  uid: string,
  notesId: string
): Promise<GeneratedPdfRecord> {
  const db = getFirestoreDb();
  const noteSnap = await db.collection('lectureNotes').doc(notesId).get();
  if (!noteSnap.exists) {
    throw new AppError('Lecture notes not found.', 404);
  }

  const notes = noteSnap.data() as StructuredLectureNotes;
  if (notes.teacherUid !== uid) {
    throw new AppError('Forbidden.', 403);
  }

  const profileSnap = await db.collection('teacherProfiles').doc(uid).get();
  const profile = profileSnap.exists
    ? (profileSnap.data() as TeacherProfile)
    : undefined;

  const { buffer, pageCount } = await buildLecturePdfBuffer(notes, profile);
  const pdfId = crypto.randomUUID();
  const safeSlug = notes.lectureInfo.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 60);
  const fileName = `${safeSlug || 'lecture-notes'}.pdf`;
  const storagePath = `pdfs/${uid}/${pdfId}.pdf`;

  await savePdfBuffer(storagePath, buffer);

  const record: GeneratedPdfRecord = {
    id: pdfId,
    notesId,
    meetingId: notes.meetingId,
    teacherUid: uid,
    title: notes.lectureInfo.title,
    subject: notes.lectureInfo.subject,
    fileName,
    storagePath,
    fileSizeBytes: buffer.length,
    pageCount,
    uploadSource: 'ai',
    createdAt: new Date().toISOString(),
  };

  await db.collection('generatedPdfs').doc(pdfId).set(record);
  return record;
}
