import { describe, expect, it } from 'vitest';
import {
  codeExecutionRequestSchema,
  createShareLinkSchema,
  structuredLectureNotesOutputSchema,
} from './schemas';

describe('shared schemas', () => {
  it('validates supported code execution payloads', () => {
    const parsed = codeExecutionRequestSchema.parse({
      language: 'cpp',
      sourceCode: '#include <iostream>\nint main() { return 0; }',
      stdin: '42',
    });
    expect(parsed.language).toBe('cpp');
    expect(parsed.stdin).toBe('42');
  });

  it('rejects unsupported languages', () => {
    expect(() =>
      codeExecutionRequestSchema.parse({
        language: 'cobol',
        sourceCode: 'puts 1',
      })
    ).toThrow();
  });

  it('validates share link creation payload', () => {
    const parsed = createShareLinkSchema.parse({
      resourceType: 'pdf',
      resourceId: 'pdf-123',
      title: 'Binary Trees Lecture',
      visibility: 'restricted_students',
      allowedEmails: ['student@university.edu'],
      expiresInHours: 72,
    });
    expect(parsed.allowedEmails).toEqual(['student@university.edu']);
  });

  it('validates structured lecture notes schema', () => {
    const sample = {
      lectureInfo: {
        title: 'Binary Search Trees',
        subject: 'Data Structures',
        date: '2026-12-27',
        teacherName: 'Prof. Sharma',
      },
      detectedLanguage: 'hinglish',
      topicsCovered: [
        {
          mainTopic: 'BST Insertion',
          subtopics: ['Recursive insert'],
          explanation: 'Insert smaller values left and larger values right.',
          transcriptRefs: ['00:02:15'],
        },
      ],
      detailedNotes: [],
      programmingContent: [],
      mathematics: [],
      revisionSection: {
        importantPoints: ['Inorder traversal yields sorted order.'],
        keyTakeaways: ['Average search is O(log n).'],
        quickSummary: 'Covered BST properties and insertion.',
      },
      assignments: [],
      studentQuestions: [],
    };

    const parsed = structuredLectureNotesOutputSchema.parse(sample);
    expect(parsed.detectedLanguage).toBe('hinglish');
  });
});
