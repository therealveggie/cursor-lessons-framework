import { describe, it, expect, vi } from 'vitest';
import { generatePRBody, generateCommitMessage } from '../../src/tools/promote.js';
import { Lesson } from '../../src/types.js';

describe('Promotion Tool', () => {
  const mockLesson: Lesson = {
    id: 'test-lesson',
    title: 'Test Lesson',
    visibility: 'private',
    sourcePath: '/path/to/lesson.md',
    tags: {
      product: 'outlier',
      component: 'task-queue',
      technology: 'typescript',
    },
    created: '2024-01-01T00:00:00Z',
    updated: '2024-01-02T00:00:00Z',
    relevance: 'high',
    tokens: 500,
    content: 'This is a test lesson content.',
    summary: 'A test lesson for unit testing',
  };

  describe('generatePRBody', () => {
    it('should generate PR body with lesson details', () => {
      const warnings = ['Warning 1', 'Warning 2'];
      const body = generatePRBody(mockLesson, warnings);

      expect(body).toContain('Test Lesson');
      expect(body).toContain('test-lesson');
      expect(body).toContain('outlier');
      expect(body).toContain('Warning 1');
      expect(body).toContain('Warning 2');
      expect(body).toContain('A test lesson for unit testing');
    });

    it('should handle lessons without warnings', () => {
      const body = generatePRBody(mockLesson, []);

      expect(body).toContain('Test Lesson');
      expect(body).not.toContain('Content Review Warnings');
    });

    it('should handle lessons without summary', () => {
      const lessonNoSummary = { ...mockLesson, summary: undefined };
      const body = generatePRBody(lessonNoSummary, []);

      expect(body).toContain('No summary provided');
    });
  });

  describe('generateCommitMessage', () => {
    it('should generate commit message with co-author', () => {
      const message = generateCommitMessage(mockLesson, 'outlier');

      expect(message).toContain('Promote lesson: Test Lesson');
      expect(message).toContain('Category: outlier');
      expect(message).toContain('ID: test-lesson');
      expect(message).toContain('Co-Authored-By: Claude Sonnet 4.5');
    });

    it('should include correct category', () => {
      const message = generateCommitMessage(mockLesson, 'task-queue');

      expect(message).toContain('Category: task-queue');
    });
  });
});
