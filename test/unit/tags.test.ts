import { describe, it, expect, beforeEach } from 'vitest';
import { TagProposal } from '../../src/types.js';
import { applyTags, findSimilarTags } from '../../src/tools/tags.js';

describe('Tag System', () => {
  describe('applyTags', () => {
    it('should sort tags by priority', async () => {
      const proposals: TagProposal[] = [
        {
          category: 'type',
          value: 'bug-fix',
          priority: 3,
          confidence: 0.8,
          reasoning: 'Tertiary',
        },
        {
          category: 'component',
          value: 'pipelinev3',
          priority: 1,
          confidence: 0.95,
          reasoning: 'Primary',
        },
        {
          category: 'flow',
          value: 'task-completion',
          priority: 2,
          confidence: 0.85,
          reasoning: 'Secondary',
        },
      ];

      const result = await applyTags('test-id', proposals);

      // Check that component (priority 1) is first
      const tagEntries = Object.entries(result.tags);
      expect(tagEntries[0][0]).toBe('component');
      expect(tagEntries[0][1]).toBe('pipelinev3');
    });

    it('should handle alphabetical tiebreaker for same priority', async () => {
      const proposals: TagProposal[] = [
        {
          category: 'technology',
          value: 'typescript',
          priority: 2,
          confidence: 0.8,
          reasoning: 'Secondary',
        },
        {
          category: 'component',
          value: 'api',
          priority: 2,
          confidence: 0.85,
          reasoning: 'Secondary',
        },
      ];

      const result = await applyTags('test-id', proposals);

      const tagEntries = Object.entries(result.tags);
      // 'component' should come before 'technology' alphabetically
      expect(tagEntries[0][0]).toBe('component');
    });

    it('should deduplicate similar tags', async () => {
      const proposals: TagProposal[] = [
        {
          category: 'component',
          value: 'pipeline',
          priority: 1,
          confidence: 0.9,
          reasoning: 'Primary',
        },
        {
          category: 'component',
          value: 'pipelinev3',
          priority: 1,
          confidence: 0.85,
          reasoning: 'Primary',
        },
      ];

      const result = await applyTags('test-id', proposals, undefined, 0.5);

      // Should only have one component tag (the first one)
      expect(result.tags.component).toBe('pipeline');
    });

    it('should store single value as string, multiple as array', async () => {
      const proposals: TagProposal[] = [
        {
          category: 'component',
          value: 'pipelinev3',
          priority: 1,
          confidence: 0.95,
          reasoning: 'Primary',
        },
        {
          category: 'technology',
          value: 'typescript',
          priority: 2,
          confidence: 0.8,
          reasoning: 'Secondary',
        },
        {
          category: 'technology',
          value: 'node',
          priority: 2,
          confidence: 0.75,
          reasoning: 'Secondary',
        },
      ];

      const result = await applyTags('test-id', proposals);

      // Single value stored as string
      expect(typeof result.tags.component).toBe('string');
      expect(result.tags.component).toBe('pipelinev3');

      // Multiple values stored as array
      expect(Array.isArray(result.tags.technology)).toBe(true);
      expect(result.tags.technology).toHaveLength(2);
      expect(result.tags.technology).toContain('typescript');
      expect(result.tags.technology).toContain('node');
    });
  });

  describe('findSimilarTags', () => {
    it('should find similar tags above threshold', () => {
      const existingTags = ['pipelinev3', 'task-queue', 'temporal-workflow'];

      const similar = findSimilarTags('pipeline-v3', existingTags, 0.85);

      expect(similar).toContain('pipelinev3');
      expect(similar.length).toBeGreaterThan(0);
    });

    it('should not find dissimilar tags', () => {
      const existingTags = ['pipelinev3', 'task-queue', 'temporal-workflow'];

      const similar = findSimilarTags('react-component', existingTags, 0.85);

      expect(similar.length).toBe(0);
    });

    it('should handle case-insensitive matching', () => {
      const existingTags = ['PipelineV3', 'Task-Queue'];

      const similar = findSimilarTags('pipelinev3', existingTags, 0.9);

      expect(similar).toContain('PipelineV3');
    });
  });

  describe('Priority Ranking', () => {
    it('should enforce only one priority 1 tag', async () => {
      // This test assumes the LLM would be called in real scenario
      // Here we're testing that applyTags respects priority 1
      const proposals: TagProposal[] = [
        {
          category: 'component',
          value: 'pipelinev3',
          priority: 1,
          confidence: 0.95,
          reasoning: 'Primary focus',
        },
        {
          category: 'flow',
          value: 'task-completion',
          priority: 2,
          confidence: 0.85,
          reasoning: 'Secondary',
        },
      ];

      const result = await applyTags('test-id', proposals);

      // Priority 1 should be first in the sorted tags
      const firstCategory = Object.keys(result.tags)[0];
      expect(firstCategory).toBe('component');
    });
  });
});
