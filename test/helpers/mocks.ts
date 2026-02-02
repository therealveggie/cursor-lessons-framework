import { vi } from 'vitest';
import { Lesson, LessonIndex, TagProposal, LessonDecision, OverlapAnalysis } from '../../src/types.js';

// Mock LLM responses for predictable testing
export const mockLLMResponses = {
  tagProposals: [
    {
      category: 'component',
      value: 'react',
      priority: 1,
      confidence: 0.95,
      reasoning: 'Content focuses on React components',
      similarExisting: ['reactjs']
    },
    {
      category: 'flow',
      value: 'performance-optimization',
      priority: 2,
      confidence: 0.85,
      reasoning: 'Content discusses optimization patterns'
    },
    {
      category: 'technology',
      value: 'javascript',
      priority: 3,
      confidence: 0.75,
      reasoning: 'Implementation uses JavaScript'
    }
  ] as TagProposal[],

  lessonDecision: {
    action: 'create' as const,
    reason: 'No existing lesson covers this topic',
    confidence: 'high' as const
  } as LessonDecision,

  overlapAnalysis: {
    overlap: 0.3,
    isIncremental: false,
    relatedCount: 2,
    bestMatch: {} as Lesson, // Will be filled in tests
    mergeCandidates: [],
    currentLessonTooBroad: false
  } as OverlapAnalysis,

  contentReview: {
    hasPersonalReferences: true,
    personalPatterns: ['/Users/myname/projects', '~/notes'],
    hasHardcodedPaths: true,
    hasCredentials: false,
    warnings: [
      'Found personal path: /Users/myname/projects/debug-helpers',
      'Found personal path: ~/notes/debugging.txt'
    ],
    suggestedReplacements: [
      { original: '/Users/myname/projects', suggested: '${PROJECT_ROOT}' },
      { original: '~/notes/debugging.txt', suggested: 'your local notes' }
    ]
  }
};

// Mock lesson factory
export function createMockLesson(overrides?: Partial<Lesson>): Lesson {
  return {
    id: 'test-lesson-1',
    title: 'Test Lesson',
    visibility: 'shared',
    sourcePath: '/test/path/test-lesson.md',
    tags: {
      component: 'react',
      flow: 'performance-optimization',
      technology: ['react', 'javascript']
    },
    content: '# Test Lesson\n\nTest content',
    created: '2026-01-15T10:00:00Z',
    updated: '2026-01-15T10:00:00Z',
    relevance: 'medium',
    tokens: 100,
    ...overrides
  };
}

// Mock index factory
export function createMockIndex(lessons?: Lesson[]): LessonIndex {
  const defaultLessons = lessons || [
    createMockLesson({ id: 'lesson-1', title: 'Lesson 1', visibility: 'shared' }),
    createMockLesson({ id: 'lesson-2', title: 'Lesson 2', visibility: 'private' }),
    createMockLesson({ id: 'lesson-3', title: 'Lesson 3', visibility: 'shared' })
  ];

  const tagIndex: Record<string, string[]> = {};
  let totalTokens = 0;

  defaultLessons.forEach(lesson => {
    totalTokens += lesson.tokens;
    Object.values(lesson.tags).forEach(tagValue => {
      const tags = Array.isArray(tagValue) ? tagValue : [tagValue];
      tags.forEach(tag => {
        if (!tagIndex[tag]) tagIndex[tag] = [];
        if (!tagIndex[tag].includes(lesson.id)) {
          tagIndex[tag].push(lesson.id);
        }
      });
    });
  });

  return {
    version: '1.0',
    lastUpdated: '2026-01-20T10:00:00Z',
    lessons: defaultLessons,
    tagIndex,
    totalTokens
  };
}

// Mock git operations
export const mockGitOperations = {
  createBranch: vi.fn().mockResolvedValue(undefined),
  commit: vi.fn().mockResolvedValue(undefined),
  push: vi.fn().mockResolvedValue(undefined),
  createPR: vi.fn().mockResolvedValue({
    url: 'https://github.com/test/repo/pull/123',
    number: 123
  }),
  rollback: vi.fn().mockResolvedValue(undefined)
};

// Mock file system operations
export const mockFileSystem = {
  readFile: vi.fn(),
  writeFile: vi.fn().mockResolvedValue(undefined),
  mkdir: vi.fn().mockResolvedValue(undefined),
  rm: vi.fn().mockResolvedValue(undefined),
  access: vi.fn().mockResolvedValue(undefined),
  readdir: vi.fn().mockResolvedValue([])
};

// Helper to reset all mocks
export function resetAllMocks(): void {
  vi.clearAllMocks();
  Object.values(mockGitOperations).forEach(mock => mock.mockClear());
  Object.values(mockFileSystem).forEach(mock => mock.mockClear());
}
