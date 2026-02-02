import { describe, it, expect, beforeEach } from 'vitest';
import { LessonSearcher } from '../../src/indexer/searcher.js';
import { createMockIndex, createMockLesson } from '../helpers/mocks.js';
import { LessonIndex, Lesson } from '../../src/types.js';

describe('LessonSearcher', () => {
  let searcher: LessonSearcher;
  let testIndex: LessonIndex;

  beforeEach(() => {
    // Create test lessons with various properties
    const lessons: Lesson[] = [
      createMockLesson({
        id: 'react-perf',
        title: 'React Performance Optimization',
        visibility: 'shared',
        tags: {
          component: 'react',
          flow: 'performance-optimization',
          technology: ['react', 'javascript']
        },
        relevance: 'high',
        tokens: 450
      }),
      createMockLesson({
        id: 'mongodb-agg',
        title: 'MongoDB Aggregation Pipeline',
        visibility: 'shared',
        tags: {
          component: 'database',
          flow: 'data-processing',
          technology: 'mongodb'
        },
        relevance: 'medium',
        tokens: 350
      }),
      createMockLesson({
        id: 'ts-generics',
        title: 'TypeScript Generics',
        visibility: 'shared',
        tags: {
          component: 'typescript',
          technology: 'typescript',
          type: 'concept'
        },
        relevance: 'low',
        tokens: 200
      }),
      createMockLesson({
        id: 'my-debug',
        title: 'Personal Debugging Workflow',
        visibility: 'private',
        tags: {
          component: 'debugging',
          flow: 'local-development',
          type: 'personal-trick'
        },
        relevance: 'high',
        tokens: 150
      }),
      createMockLesson({
        id: 'temporal-exp',
        title: 'Temporal Workflow Experiment',
        visibility: 'private',
        tags: {
          component: 'temporal',
          flow: 'workflow-orchestration',
          technology: 'temporal',
          type: 'experiment'
        },
        relevance: 'medium',
        tokens: 250
      })
    ];

    testIndex = createMockIndex(lessons);
    searcher = new LessonSearcher(testIndex);
  });

  describe('search', () => {
    it('should perform fuzzy search by query', () => {
      const results = searcher.search({ query: 'performance' });

      expect(results.length).toBeGreaterThan(0);
      expect(results.some(l => l.title.includes('Performance'))).toBe(true);
    });

    it('should filter by visibility (shared)', () => {
      const results = searcher.search({ visibility: 'shared' });

      expect(results.every(l => l.visibility === 'shared')).toBe(true);
      expect(results.some(l => l.id === 'react-perf')).toBe(true);
      expect(results.some(l => l.id === 'my-debug')).toBe(false);
    });

    it('should filter by visibility (private)', () => {
      const results = searcher.search({ visibility: 'private' });

      expect(results.every(l => l.visibility === 'private')).toBe(true);
      expect(results.some(l => l.id === 'my-debug')).toBe(true);
      expect(results.some(l => l.id === 'react-perf')).toBe(false);
    });

    it('should filter by tags', () => {
      const results = searcher.search({ tags: ['react'] });

      expect(results.every(l => {
        const tags = Object.values(l.tags).flat();
        return tags.includes('react');
      })).toBe(true);
    });

    it('should filter by multiple tags (OR logic)', () => {
      const results = searcher.search({ tags: ['react', 'mongodb'] });

      expect(results.length).toBeGreaterThan(0);
      expect(results.some(l => l.id === 'react-perf')).toBe(true);
      expect(results.some(l => l.id === 'mongodb-agg')).toBe(true);
    });

    it('should prioritize private lessons first', () => {
      const results = searcher.search({ maxResults: 10 });

      // Find first private and first shared
      const firstPrivateIndex = results.findIndex(l => l.visibility === 'private');
      const firstSharedIndex = results.findIndex(l => l.visibility === 'shared');

      if (firstPrivateIndex >= 0 && firstSharedIndex >= 0) {
        expect(firstPrivateIndex).toBeLessThan(firstSharedIndex);
      }
    });

    it('should filter by relevance', () => {
      const results = searcher.search({ relevance: 'high' });

      expect(results.every(l => l.relevance === 'high')).toBe(true);
    });

    it('should limit results by maxResults', () => {
      const results = searcher.search({ maxResults: 2 });

      expect(results.length).toBeLessThanOrEqual(2);
    });

    it('should combine multiple filters', () => {
      const results = searcher.search({
        visibility: 'shared',
        tags: ['react'],
        relevance: 'high',
        maxResults: 5
      });

      expect(results.every(l =>
        l.visibility === 'shared' &&
        l.relevance === 'high'
      )).toBe(true);
    });

    it('should handle no results gracefully', () => {
      const results = searcher.search({
        query: 'nonexistent-topic-xyz',
        tags: ['nonexistent-tag']
      });

      expect(results).toEqual([]);
    });

    it('should search across both shared and private when no visibility specified', () => {
      const results = searcher.search({ maxResults: 10 });

      expect(results.some(l => l.visibility === 'shared')).toBe(true);
      expect(results.some(l => l.visibility === 'private')).toBe(true);
    });
  });

  describe('helper methods', () => {
    it('searchAll should search both shared and private', () => {
      const results = searcher.searchAll({ query: 'workflow' });

      expect(results.some(l => l.visibility === 'private')).toBe(true);
    });

    it('searchShared should only return shared lessons', () => {
      const results = searcher.searchShared({ maxResults: 10 });

      expect(results.every(l => l.visibility === 'shared')).toBe(true);
    });

    it('searchPrivate should only return private lessons', () => {
      const results = searcher.searchPrivate({ maxResults: 10 });

      expect(results.every(l => l.visibility === 'private')).toBe(true);
    });
  });

  describe('getByTag', () => {
    it('should return lessons with specific tag', () => {
      const results = searcher.getByTag('react');

      expect(results.length).toBeGreaterThan(0);
      expect(results.every(l => {
        const tags = Object.values(l.tags).flat();
        return tags.includes('react');
      })).toBe(true);
    });

    it('should return empty array for non-existent tag', () => {
      const results = searcher.getByTag('nonexistent-tag');

      expect(results).toEqual([]);
    });
  });

  describe('getAllTags', () => {
    it('should return all unique tags sorted alphabetically', () => {
      const tags = searcher.getAllTags();

      expect(tags.length).toBeGreaterThan(0);
      expect(tags).toContain('react');
      expect(tags).toContain('mongodb');
      expect(tags).toContain('typescript');

      // Check sorted
      const sorted = [...tags].sort();
      expect(tags).toEqual(sorted);
    });
  });

  describe('getById', () => {
    it('should return lesson by id', () => {
      const lesson = searcher.getById('react-perf');

      expect(lesson).toBeDefined();
      expect(lesson?.id).toBe('react-perf');
      expect(lesson?.title).toBe('React Performance Optimization');
    });

    it('should return undefined for non-existent id', () => {
      const lesson = searcher.getById('nonexistent-id');

      expect(lesson).toBeUndefined();
    });
  });

  describe('fuzzy search scoring', () => {
    it('should rank exact matches higher', () => {
      const results = searcher.search({ query: 'React' });

      // Exact title match should be first or near first
      const reactIndex = results.findIndex(l => l.title.includes('React'));
      expect(reactIndex).toBeGreaterThanOrEqual(0);
      expect(reactIndex).toBeLessThanOrEqual(2); // Should be in top 3
    });

    it('should handle partial matches', () => {
      const results = searcher.search({ query: 'perf' });

      // Should find "Performance"
      expect(results.some(l => l.title.toLowerCase().includes('performance'))).toBe(true);
    });

    it('should handle typos within threshold', () => {
      const results = searcher.search({ query: 'reactt' }); // Typo

      // Should still find React lessons
      expect(results.some(l => l.title.includes('React'))).toBe(true);
    });
  });

  describe('edge cases', () => {
    it('should handle empty query', () => {
      const results = searcher.search({ query: '' });

      expect(results.length).toBeGreaterThan(0);
    });

    it('should handle empty tags array', () => {
      const results = searcher.search({ tags: [] });

      expect(results.length).toBeGreaterThan(0);
    });

    it('should handle lessons with array tags', () => {
      const results = searcher.search({ tags: ['javascript'] });

      expect(results.some(l => l.id === 'react-perf')).toBe(true);
    });

    it('should handle maxResults = 0 (defaults to 10)', () => {
      const results = searcher.search({ maxResults: 0 });

      // maxResults = 0 is treated as falsy, so it defaults to 10
      expect(results.length).toBeLessThanOrEqual(10);
      expect(results.length).toBeGreaterThan(0);
    });
  });
});
