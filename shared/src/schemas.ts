import { z } from 'zod';

export const supportedLanguageSchema = z.enum([
  'c',
  'cpp',
  'python',
  'java',
  'javascript',
  'typescript',
  'go',
  'rust',
  'html',
  'css',
  'json',
  'xml',
  'markdown',
  'php',
  'ruby',
]);

export const codeExecutionRequestSchema = z.object({
  language: supportedLanguageSchema,
  sourceCode: z.string().min(1).max(100_000),
  stdin: z.string().max(50_000).optional().default(''),
});

export const codeProjectUpsertSchema = z.object({
  id: z.string().optional(),
  meetingId: z.string().optional(),
  title: z.string().min(1).max(140),
  description: z.string().max(500).optional(),
  language: supportedLanguageSchema,
  files: z
    .array(
      z.object({
        name: z.string().min(1).max(100),
        language: supportedLanguageSchema,
        content: z.string().max(200_000),
      })
    )
    .min(1)
    .max(20),
  activeFileName: z.string().min(1).max(100),
  stdin: z.string().max(50_000).optional().default(''),
});

export const teacherProfileUpdateSchema = z.object({
  institutionName: z.string().max(150).optional(),
  department: z.string().max(150).optional(),
  subjects: z.array(z.string().min(1).max(80)).max(30).optional(),
  defaultNotesLanguage: z.enum(['en', 'hi']).optional(),
  autoGenerateNotes: z.boolean().optional(),
  autoUploadToDrive: z.boolean().optional(),
});

export const generateNotesRequestSchema = z.object({
  meetingId: z.string().min(1),
  outputLanguage: z.enum(['en', 'hi']).default('en'),
  forceRegenerate: z.boolean().optional().default(false),
});

export const createShareLinkSchema = z.object({
  resourceType: z.enum(['pdf', 'code']),
  resourceId: z.string().min(1),
  title: z.string().min(1).max(200),
  visibility: z.enum(['public_link', 'restricted_students']).default('public_link'),
  allowedEmails: z.array(z.string().email()).max(500).optional().default([]),
  classroomCourseId: z.string().optional(),
  expiresInHours: z.number().int().min(1).max(8760).optional(),
});

export const updateShareLinkSchema = z.object({
  visibility: z.enum(['public_link', 'restricted_students']).optional(),
  allowedEmails: z.array(z.string().email()).max(500).optional(),
  expiresInHours: z.number().int().min(1).max(8760).nullable().optional(),
  revoked: z.boolean().optional(),
});

export const whiteboardUpsertSchema = z.object({
  id: z.string().optional(),
  meetingId: z.string().optional(),
  title: z.string().min(1).max(150),
  background: z.enum(['blank', 'grid']).default('grid'),
  elementsJson: z.string().max(2_000_000),
  thumbnailDataUrl: z.string().max(500_000).optional(),
});

export const structuredLectureNotesOutputSchema = z.object({
  lectureInfo: z.object({
    title: z.string(),
    subject: z.string(),
    date: z.string(),
    duration: z.string().optional(),
    teacherName: z.string(),
  }),
  detectedLanguage: z.enum(['en', 'hi', 'hinglish', 'unknown']),
  topicsCovered: z.array(
    z.object({
      mainTopic: z.string(),
      subtopics: z.array(z.string()),
      explanation: z.string(),
      transcriptRefs: z.array(z.string()),
    })
  ),
  detailedNotes: z.array(
    z.object({
      heading: z.string(),
      definitions: z.array(z.object({ term: z.string(), definition: z.string() })),
      concepts: z.array(z.string()),
      stepByStepSolutions: z.array(z.string()),
      examples: z.array(z.string()),
      unclearMarkers: z.array(z.string()),
      transcriptRefs: z.array(z.string()),
    })
  ),
  programmingContent: z.array(
    z.object({
      language: z.string(),
      title: z.string(),
      sourceCode: z.string(),
      explanation: z.string(),
      expectedOutput: z.string().optional(),
      importantSyntax: z.array(z.string()),
      commonErrors: z.array(z.string()),
      transcriptRefs: z.array(z.string()),
    })
  ),
  mathematics: z.array(
    z.object({
      title: z.string(),
      formula: z.string(),
      derivation: z.string().optional(),
      solvedExample: z.string().optional(),
      transcriptRefs: z.array(z.string()),
    })
  ),
  revisionSection: z.object({
    importantPoints: z.array(z.string()),
    keyTakeaways: z.array(z.string()),
    quickSummary: z.string(),
  }),
  assignments: z.array(
    z.object({
      question: z.string(),
      dueDate: z.string().optional(),
      notes: z.string().optional(),
      transcriptRefs: z.array(z.string()),
    })
  ),
  studentQuestions: z.array(
    z.object({
      question: z.string(),
      teacherResponse: z.string().optional(),
      timestamp: z.string().optional(),
    })
  ),
});

export const aiAnalysisModeSchema = z.enum(['quick', 'deep', 'explain']);

export const aiCodeAnalysisRequestSchema = z.object({
  mode: aiAnalysisModeSchema.default('quick'),
  language: supportedLanguageSchema,
  files: z
    .array(
      z.object({
        name: z.string().min(1).max(100),
        language: supportedLanguageSchema,
        content: z.string().max(100_000),
      })
    )
    .min(1)
    .max(20),
  activeFileName: z.string().min(1).max(100),
});

export const aiCodeAnalysisModelOutputSchema = z.object({
  summary: z.string(),
  findings: z
    .array(
      z.object({
        title: z.string(),
        severity: z.enum([
          'Critical',
          'High',
          'Medium',
          'Low',
          'Informational',
        ]),
        category: z.enum([
          'Input Validation',
          'Logical Error',
          'Missing Error Handling',
          'Code Quality',
          'Security',
        ]),
        certainty: z.enum([
          'confirmed_error',
          'potential_bug',
          'style_suggestion',
        ]),
        fileName: z.string(),
        startLine: z.number().int().min(1),
        endLine: z.number().int().min(1),
        problem: z.string(),
        whyItMatters: z.string(),
        suggestedCorrection: z.string(),
        correctedSnippet: z.string().optional(),
        expectedBehavior: z.string().optional(),
        confidence: z.number().min(0).max(1),
      })
    )
    .default([]),
  explanation: z
    .object({
      overview: z.string(),
      stepByStep: z.array(
        z.object({
          fileName: z.string(),
          lineRange: z.string(),
          explanation: z.string(),
        })
      ),
      variablesAndFunctions: z.array(
        z.object({
          name: z.string(),
          role: z.string(),
        })
      ),
      inputOutputFlow: z.string(),
    })
    .optional(),
});
