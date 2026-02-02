import { describe, it, expect } from 'vitest';
import {
  detectCategory,
  sanitizeDirectoryName,
  getAllPossibleCategories,
  isValidDirectoryName,
} from '../../src/utils/category.js';
import { Lesson } from '../../src/types.js';

describe('Category Detection', () => {
  describe('detectCategory', () => {
    it('should prioritize component over flow', () => {
      const lesson: Partial<Lesson> = {
        tags: {
          component: 'pipelinev3',
          flow: 'task-completion',
        },
      };

      const category = detectCategory(lesson as Lesson);
      expect(category).toBe('pipelinev3');
    });

    it('should prioritize flow over technology', () => {
      const lesson: Partial<Lesson> = {
        tags: {
          flow: 'task-completion',
          technology: 'typescript',
        },
      };

      const category = detectCategory(lesson as Lesson);
      expect(category).toBe('task-completion');
    });

    it('should prioritize technology over type', () => {
      const lesson: Partial<Lesson> = {
        tags: {
          technology: 'typescript',
          type: 'bug-fix',
        },
      };

      const category = detectCategory(lesson as Lesson);
      expect(category).toBe('typescript');
    });

    it('should use type if no higher priority tags', () => {
      const lesson: Partial<Lesson> = {
        tags: {
          type: 'performance',
          repo: 'scaleapi',
        },
      };

      const category = detectCategory(lesson as Lesson);
      expect(category).toBe('performance');
    });

    it('should handle array tags and use first element', () => {
      const lesson: Partial<Lesson> = {
        tags: {
          component: ['pipelinev3', 'temporal-workflows'],
        },
      };

      const category = detectCategory(lesson as Lesson);
      expect(category).toBe('pipelinev3');
    });

    it('should return "general" if no suitable tags', () => {
      const lesson: Partial<Lesson> = {
        tags: {
          repo: 'scaleapi',
        },
      };

      const category = detectCategory(lesson as Lesson);
      expect(category).toBe('general');
    });
  });

  describe('sanitizeDirectoryName', () => {
    it('should convert to lowercase', () => {
      const result = sanitizeDirectoryName('PipelineV3');
      expect(result).toBe('pipelinev3');
    });

    it('should replace spaces with hyphens', () => {
      const result = sanitizeDirectoryName('Task Queue System');
      expect(result).toBe('task-queue-system');
    });

    it('should remove special characters', () => {
      const result = sanitizeDirectoryName('api@endpoint!');
      expect(result).toBe('apiendpoint');
    });

    it('should collapse multiple hyphens', () => {
      const result = sanitizeDirectoryName('task---queue');
      expect(result).toBe('task-queue');
    });

    it('should remove leading and trailing hyphens', () => {
      const result = sanitizeDirectoryName('-pipeline-');
      expect(result).toBe('pipeline');
    });

    it('should handle empty strings', () => {
      const result = sanitizeDirectoryName('');
      expect(result).toBe('');
    });

    it('should handle complex cases', () => {
      const result = sanitizeDirectoryName('  Task: Queue (V3)  ');
      expect(result).toBe('task-queue-v3');
    });
  });

  describe('getAllPossibleCategories', () => {
    it('should return all possible categories from tags', () => {
      const lesson: Partial<Lesson> = {
        tags: {
          component: 'pipelinev3',
          flow: 'task-completion',
          technology: ['typescript', 'node'],
        },
      };

      const categories = getAllPossibleCategories(lesson as Lesson);

      expect(categories).toContain('pipelinev3');
      expect(categories).toContain('task-completion');
      expect(categories).toContain('typescript');
      expect(categories).toContain('node');
      expect(categories.length).toBe(4);
    });

    it('should handle array tags', () => {
      const lesson: Partial<Lesson> = {
        tags: {
          component: ['pipelinev3', 'temporal-workflows'],
        },
      };

      const categories = getAllPossibleCategories(lesson as Lesson);

      expect(categories).toContain('pipelinev3');
      expect(categories).toContain('temporal-workflows');
      expect(categories.length).toBe(2);
    });

    it('should return empty array if no suitable tags', () => {
      const lesson: Partial<Lesson> = {
        tags: {
          repo: 'scaleapi',
        },
      };

      const categories = getAllPossibleCategories(lesson as Lesson);

      expect(categories.length).toBe(0);
    });
  });

  describe('isValidDirectoryName', () => {
    it('should accept valid directory names', () => {
      expect(isValidDirectoryName('pipelinev3')).toBe(true);
      expect(isValidDirectoryName('task-queue')).toBe(true);
      expect(isValidDirectoryName('api-endpoint')).toBe(true);
      expect(isValidDirectoryName('test123')).toBe(true);
    });

    it('should reject invalid directory names', () => {
      expect(isValidDirectoryName('PipelineV3')).toBe(false); // uppercase
      expect(isValidDirectoryName('task_queue')).toBe(false); // underscore
      expect(isValidDirectoryName('api/endpoint')).toBe(false); // slash
      expect(isValidDirectoryName('task queue')).toBe(false); // space
      expect(isValidDirectoryName('')).toBe(false); // empty
    });
  });
});
