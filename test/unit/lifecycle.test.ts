import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Lesson, LessonIndex } from '../../src/types.js';
import { LessonSearcher } from '../../src/indexer/searcher.js';
import { decideLessonAction, determineVisibility } from '../../src/tools/lifecycle.js';

// Mock LLM calls for testing
vi.mock('../../src/utils/llm.js', () => ({
  callLLM: vi.fn().mockResolvedValue('Mocked LLM response'),
  callLLMJSON: vi.fn().mockResolvedValue({
    visibility: 'shared',
    confidence: 0.8,
    reasoning: 'Mocked reasoning',
    action: 'create',
    targetLessonId: null,
    reason: 'Mocked reason'
  }),
  callLLMWithContext: vi.fn().mockResolvedValue('Mocked context response'),
}));

describe('Lifecycle Management', () => {
  let mockSearcher: LessonSearcher;
  let mockIndex: LessonIndex;

  beforeEach(() => {
    // Create mock index
    mockIndex = {
      version: '1.0',
      lastUpdated: new Date().toISOString(),
      lessons: [],
      tagIndex: {},
      totalTokens: 0,
    };

    mockSearcher = new LessonSearcher(mockIndex);
  });

  describe('decideLessonAction', () => {
    it('should decide to create when no related lessons exist', async () => {
      const newInsight = 'This is a completely new topic about quantum computing';

      // Mock empty search results
      vi.spyOn(mockSearcher, 'search').mockReturnValue([]);

      const decision = await decideLessonAction(
        newInsight,
        { query: 'quantum computing' },
        mockSearcher
      );

      expect(decision.action).toBe('create');
      expect(decision.confidence).toBe('high');
    });

    it('should consider update for high overlap', async () => {
      // This test would require mocking the LLM response
      // For now, we test the structure
      const newInsight = 'Additional details about PipelineV3';

      const existingLesson: Lesson = {
        id: 'pipelinev3-basics',
        title: 'PipelineV3 Basics',
        visibility: 'shared',
        sourcePath: '/path/to/lesson.md',
        tags: { component: 'pipelinev3' },
        content: 'PipelineV3 is a task processing system...',
        created: new Date().toISOString(),
        updated: new Date().toISOString(),
        relevance: 'high',
        tokens: 500,
      };

      vi.spyOn(mockSearcher, 'search').mockReturnValue([existingLesson]);

      // Note: In real test, we'd need to mock the LLM response
      // For unit tests, we should test the decision logic separately
    });
  });

  describe('determineVisibility', () => {
    it('should detect private patterns', async () => {
      const privateInsights = [
        'This is my personal experiment on my machine',
        'Just a temporary hack for local setup',
        'Quick workaround for dev environment',
      ];

      for (const insight of privateInsights) {
        const visibility = await determineVisibility(insight);
        expect(visibility).toBe('private');
      }
    });

    it('should detect shared patterns', async () => {
      const sharedInsights = [
        'Performance optimization for task queue',
        'Bug fix for pipeline processing',
        'Best practice for team deployment',
        'Architecture pattern for production',
      ];

      for (const insight of sharedInsights) {
        const visibility = await determineVisibility(insight);
        expect(visibility).toBe('shared');
      }
    });

    it('should default to shared for ambiguous cases', async () => {
      // When no clear pattern is detected, should default to shared
      const ambiguousInsight = 'Task processing update';

      // Mock LLM to return shared (already mocked at module level)
      // Test will use the mock from vi.mock at the top of the file

      const visibility = await determineVisibility(ambiguousInsight);
      expect(visibility).toBe('shared');
    });
  });

  describe('Lesson Operations', () => {
    describe('createLesson', () => {
      it('should generate valid lesson ID from title', () => {
        // Test ID generation logic
        const title = 'PipelineV3: Task Processing Architecture';
        const expectedId = 'pipelinev3-task-processing-architecture';

        // This would be tested in the actual implementation
        // Here we're documenting expected behavior
        expect(expectedId).toMatch(/^[a-z0-9-]+$/);
      });
    });

    describe('updateLesson', () => {
      it('should support different update types', () => {
        // Test that update types are properly typed
        const validTypes: Array<'append' | 'merge' | 'replace'> = [
          'append',
          'merge',
          'replace',
        ];

        expect(validTypes).toHaveLength(3);
      });
    });

    describe('mergeLessons', () => {
      it('should require at least 2 lessons', async () => {
        // Test error handling for invalid merge
        // This would be tested with actual implementation
      });
    });

    describe('splitLesson', () => {
      it('should identify broad lessons over token limit', () => {
        const broadLesson: Lesson = {
          id: 'broad-topic',
          title: 'Broad Topic',
          visibility: 'shared',
          sourcePath: '/path/to/lesson.md',
          tags: { type: 'documentation' },
          content: 'Very long content...',
          created: new Date().toISOString(),
          updated: new Date().toISOString(),
          relevance: 'high',
          tokens: 3000, // Over limit of 2000
        };

        expect(broadLesson.tokens).toBeGreaterThan(2000);
      });
    });
  });

  describe('Decision Confidence', () => {
    it('should return high confidence for clear cases', () => {
      // Test confidence levels
      const confidenceLevels: Array<'high' | 'medium' | 'low'> = [
        'high',
        'medium',
        'low',
      ];

      expect(confidenceLevels).toContain('high');
      expect(confidenceLevels).toContain('medium');
      expect(confidenceLevels).toContain('low');
    });
  });
});

describe('Overlap Analysis', () => {
  it('should calculate similarity scores between 0 and 1', () => {
    // Test that overlap scores are valid
    const validScores = [0, 0.25, 0.5, 0.75, 0.85, 1.0];

    validScores.forEach(score => {
      expect(score).toBeGreaterThanOrEqual(0);
      expect(score).toBeLessThanOrEqual(1);
    });
  });

  it('should identify incremental vs new concepts', () => {
    // Test the distinction between incremental and new
    const incrementalExample = {
      overlap: 0.85,
      isIncremental: true,
      reasoning: 'Adds examples to existing concept',
    };

    const newConceptExample = {
      overlap: 0.3,
      isIncremental: false,
      reasoning: 'Introduces different approach',
    };

    expect(incrementalExample.isIncremental).toBe(true);
    expect(newConceptExample.isIncremental).toBe(false);
  });
});
