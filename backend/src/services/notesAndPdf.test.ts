import { describe, expect, it } from 'vitest';
import { StructuredLectureNotes } from '@teaching-workspace/shared';
import { detectTranscriptLanguage } from './transcriptService';
import { validateNotesAgainstTranscript } from './geminiNotesService';
import { buildLecturePdfBuffer } from './pdfGeneratorService';
import {
  decryptSecret,
  encryptSecret,
  generateSignedState,
  verifySignedState,
} from '../utils/crypto';

describe('crypto utilities', () => {
  it('encrypts and decrypts OAuth refresh tokens', () => {
    const secret = '1//0gRefreshTokenExampleSecret';
    const encrypted = encryptSecret(secret);
    expect(encrypted).not.toContain(secret);
    expect(decryptSecret(encrypted)).toBe(secret);
  });

  it('signs and verifies OAuth state tokens', () => {
    const token = generateSignedState({ uid: 'teacher-1', exp: Date.now() + 60000 });
    const verified = verifySignedState<{ uid: string; exp: number }>(token);
    expect(verified.uid).toBe('teacher-1');
  });
});

describe('language detection & transcript validation', () => {
  it('detects English, Hindi, and Hinglish transcripts', () => {
    expect(
      detectTranscriptLanguage('Today we will study binary search trees and recursion.')
    ).toBe('en');
    expect(
      detectTranscriptLanguage('आज हम बाइनरी सर्च ट्री और रिकर्शन के बारे में पढ़ेंगे। यह बहुत महत्वपूर्ण विषय है।')
    ).toBe('hi');
    expect(
      detectTranscriptLanguage(
        'Dekho aaj hum binary tree samjhe, kyunki yeh interview mein bahut aata hai aur isme recursion use hota hai.'
      )
    ).toBe('hinglish');
  });

  it('flags unreferenced assignments or unmentioned languages', () => {
    const report = validateNotesAgainstTranscript(
      {
        lectureInfo: {
          title: 'Trees',
          subject: 'DSA',
          date: '2026-12-27',
          teacherName: 'Prof. A',
        },
        topicsCovered: [
          {
            mainTopic: 'Trees',
            subtopics: [],
            explanation: 'Intro',
            transcriptRefs: ['00:01'],
          },
        ],
        detailedNotes: [],
        programmingContent: [
          {
            language: 'rust',
            title: 'Demo',
            sourceCode: 'fn main() {}',
            explanation: 'Demo',
            importantSyntax: [],
            commonErrors: [],
            transcriptRefs: [],
          },
        ],
        mathematics: [],
        revisionSection: {
          importantPoints: [],
          keyTakeaways: [],
          quickSummary: 'Summary',
        },
        assignments: [{ question: 'Solve 5 problems', transcriptRefs: [] }],
        studentQuestions: [],
      },
      'Today we discussed binary trees in Python.'
    );

    expect(report.verifiedAgainstTranscript).toBe(false);
    expect(report.warnings.length).toBe(2);
  });
});

describe('PDF generator', () => {
  it('generates a valid multi-page A4 PDF buffer with code blocks', async () => {
    const notes: StructuredLectureNotes = {
      id: 'note-1',
      meetingId: 'meet-1',
      transcriptId: 'tr-1',
      teacherUid: 'u-1',
      outputLanguage: 'en',
      sourceLanguage: 'en',
      lectureInfo: {
        title: 'Binary Search Trees',
        subject: 'Data Structures & Algorithms',
        date: '2026-12-27',
        duration: '55 mins',
        teacherName: 'Dr. Mehta',
      },
      topicsCovered: [
        {
          mainTopic: 'BST Properties',
          subtopics: ['Left subtree', 'Right subtree'],
          explanation: 'Left child keys are strictly less than parent.',
          transcriptRefs: ['00:05:10'],
        },
      ],
      detailedNotes: [
        {
          heading: 'Insertion Algorithm',
          definitions: [{ term: 'BST', definition: 'Ordered binary tree' }],
          concepts: ['Recursive traversal down the tree'],
          stepByStepSolutions: ['Compare key with root', 'Recurse left or right'],
          examples: ['Insert 15 into [10, 20]'],
          unclearMarkers: [],
          transcriptRefs: ['00:12:00'],
        },
      ],
      programmingContent: [
        {
          language: 'python',
          title: 'BST Insert',
          sourceCode: 'def insert(root, key):\n    if not root:\n        return Node(key)\n    return root',
          explanation: 'Recursive insertion.',
          expectedOutput: 'Inorder: 10 15 20',
          importantSyntax: ['class Node'],
          commonErrors: ['Forgetting base case'],
          transcriptRefs: ['00:20:00'],
        },
      ],
      mathematics: [
        {
          title: 'Average Search Complexity',
          formula: 'T(n) = O(log n)',
          derivation: 'Balanced tree height h = log2(n)',
          transcriptRefs: ['00:30:00'],
        },
      ],
      revisionSection: {
        importantPoints: ['Inorder gives sorted keys'],
        keyTakeaways: ['Worst case is O(n) when skewed'],
        quickSummary: 'We covered BST fundamentals and Python implementation.',
      },
      assignments: [
        {
          question: 'Implement BST deletion in Python',
          dueDate: '2026-12-30',
          transcriptRefs: ['00:50:00'],
        },
      ],
      studentQuestions: [],
      validationReport: { verifiedAgainstTranscript: true, warnings: [] },
      createdAt: '2026-12-27T00:00:00Z',
      updatedAt: '2026-12-27T00:00:00Z',
    };

    const { buffer, pageCount } = await buildLecturePdfBuffer(notes, {
      uid: 'u-1',
      institutionName: 'National Institute of Technology',
      subjects: ['DSA'],
      defaultNotesLanguage: 'en',
      autoGenerateNotes: true,
      autoUploadToDrive: false,
      updatedAt: '2026-12-27T00:00:00Z',
    });

    expect(buffer.subarray(0, 5).toString('utf8')).toBe('%PDF-');
    expect(pageCount).toBeGreaterThanOrEqual(2);
    expect(buffer.length).toBeGreaterThan(1500);
  });
});
