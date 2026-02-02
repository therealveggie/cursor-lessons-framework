import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { IndexBuilder } from '../../src/indexer/builder.js';
import { createTempTestDir, cleanupTempTestDir, copyFixturesToTemp } from '../helpers/setup.js';
import fs from 'fs/promises';
import path from 'path';

describe('IndexBuilder', () => {
  let tempDir: string;
  let builder: IndexBuilder;

  beforeEach(async () => {
    tempDir = await createTempTestDir('indexer-test');
    builder = new IndexBuilder(tempDir);
  });

  afterEach(async () => {
    await cleanupTempTestDir(tempDir);
  });

  describe('buildIndex', () => {
    it('should scan both shared and private directories', async () => {
      // Create test directories
      const sharedDir = path.join(tempDir, 'lessons');
      const privateDir = path.join(tempDir, 'lessons-private');
      await fs.mkdir(sharedDir, { recursive: true });
      await fs.mkdir(privateDir, { recursive: true });

      // Create test lessons
      await fs.writeFile(
        path.join(sharedDir, 'shared-lesson.md'),
        `---
id: shared-lesson
title: Shared Lesson
tags:
  component: react
---
# Shared Lesson Content`
      );

      await fs.writeFile(
        path.join(privateDir, 'private-lesson.md'),
        `---
id: private-lesson
title: Private Lesson
tags:
  component: typescript
---
# Private Lesson Content`
      );

      const index = await builder.buildIndex();

      expect(index.lessons).toHaveLength(2);
      expect(index.lessons.find(l => l.id === 'shared-lesson')).toBeDefined();
      expect(index.lessons.find(l => l.id === 'private-lesson')).toBeDefined();
    });

    it('should parse frontmatter correctly', async () => {
      const sharedDir = path.join(tempDir, 'lessons');
      await fs.mkdir(sharedDir, { recursive: true });

      await fs.writeFile(
        path.join(sharedDir, 'test.md'),
        `---
id: test-lesson
title: Test Lesson Title
tags:
  component: react
  flow: performance-optimization
  technology: [javascript, typescript]
relevance: high
tokens: 500
---
# Test Content`
      );

      const index = await builder.buildIndex();

      const lesson = index.lessons[0];
      expect(lesson.id).toBe('test-lesson');
      expect(lesson.title).toBe('Test Lesson Title');
      expect(lesson.tags).toEqual({
        component: 'react',
        flow: 'performance-optimization',
        technology: ['javascript', 'typescript']
      });
      expect(lesson.relevance).toBe('high');
      expect(lesson.tokens).toBe(500);
    });

    it('should track visibility correctly (shared vs private)', async () => {
      const sharedDir = path.join(tempDir, 'lessons');
      const privateDir = path.join(tempDir, 'lessons-private');
      await fs.mkdir(sharedDir, { recursive: true });
      await fs.mkdir(privateDir, { recursive: true });

      await fs.writeFile(
        path.join(sharedDir, 'shared.md'),
        `---
id: shared
title: Shared
---
Content`
      );

      await fs.writeFile(
        path.join(privateDir, 'private.md'),
        `---
id: private
title: Private
---
Content`
      );

      const index = await builder.buildIndex();

      const sharedLesson = index.lessons.find(l => l.id === 'shared');
      const privateLesson = index.lessons.find(l => l.id === 'private');

      expect(sharedLesson?.visibility).toBe('shared');
      expect(privateLesson?.visibility).toBe('private');
    });

    it('should build tag index correctly', async () => {
      const sharedDir = path.join(tempDir, 'lessons');
      await fs.mkdir(sharedDir, { recursive: true });

      await fs.writeFile(
        path.join(sharedDir, 'lesson1.md'),
        `---
id: lesson1
title: Lesson 1
tags:
  component: react
  flow: optimization
---
Content`
      );

      await fs.writeFile(
        path.join(sharedDir, 'lesson2.md'),
        `---
id: lesson2
title: Lesson 2
tags:
  component: react
  technology: typescript
---
Content`
      );

      const index = await builder.buildIndex();

      expect(index.tagIndex['react']).toEqual(['lesson1', 'lesson2']);
      expect(index.tagIndex['optimization']).toEqual(['lesson1']);
      expect(index.tagIndex['typescript']).toEqual(['lesson2']);
    });

    it('should handle hierarchical tags (arrays)', async () => {
      const sharedDir = path.join(tempDir, 'lessons');
      await fs.mkdir(sharedDir, { recursive: true });

      await fs.writeFile(
        path.join(sharedDir, 'test.md'),
        `---
id: test
title: Test
tags:
  component: react
  technology: [javascript, typescript, react]
---
Content`
      );

      const index = await builder.buildIndex();

      expect(index.tagIndex['javascript']).toContain('test');
      expect(index.tagIndex['typescript']).toContain('test');
      expect(index.tagIndex['react']).toContain('test');
    });

    it('should handle missing directories gracefully', async () => {
      // Don't create any directories
      const index = await builder.buildIndex();

      expect(index.lessons).toHaveLength(0);
      expect(index.tagIndex).toEqual({});
      expect(index.totalTokens).toBe(0);
    });

    it('should exclude README.md files', async () => {
      const sharedDir = path.join(tempDir, 'lessons');
      await fs.mkdir(sharedDir, { recursive: true });

      await fs.writeFile(
        path.join(sharedDir, 'README.md'),
        `---
id: readme
title: README
---
Should be excluded`
      );

      await fs.writeFile(
        path.join(sharedDir, 'actual-lesson.md'),
        `---
id: actual
title: Actual Lesson
---
Should be included`
      );

      const index = await builder.buildIndex();

      expect(index.lessons).toHaveLength(1);
      expect(index.lessons[0].id).toBe('actual');
    });

    it('should calculate total tokens', async () => {
      const sharedDir = path.join(tempDir, 'lessons');
      await fs.mkdir(sharedDir, { recursive: true });

      await fs.writeFile(
        path.join(sharedDir, 'lesson1.md'),
        `---
id: lesson1
title: Lesson 1
tokens: 100
---
Content`
      );

      await fs.writeFile(
        path.join(sharedDir, 'lesson2.md'),
        `---
id: lesson2
title: Lesson 2
tokens: 200
---
Content`
      );

      const index = await builder.buildIndex();

      expect(index.totalTokens).toBe(300);
    });

    it('should estimate tokens if not provided in frontmatter', async () => {
      const sharedDir = path.join(tempDir, 'lessons');
      await fs.mkdir(sharedDir, { recursive: true });

      const content = 'a'.repeat(400); // 400 chars = ~100 tokens
      await fs.writeFile(
        path.join(sharedDir, 'test.md'),
        `---
id: test
title: Test
---
${content}`
      );

      const index = await builder.buildIndex();

      expect(index.lessons[0].tokens).toBeGreaterThan(0);
      expect(index.lessons[0].tokens).toBeCloseTo(100, -1); // Within 10 tokens
    });

    it('should scan nested directories', async () => {
      const sharedDir = path.join(tempDir, 'lessons');
      const categoryDir = path.join(sharedDir, 'react', 'performance');
      await fs.mkdir(categoryDir, { recursive: true });

      await fs.writeFile(
        path.join(categoryDir, 'nested-lesson.md'),
        `---
id: nested
title: Nested Lesson
---
Content`
      );

      const index = await builder.buildIndex();

      expect(index.lessons).toHaveLength(1);
      expect(index.lessons[0].id).toBe('nested');
    });

    it('should handle lessons with no tags', async () => {
      const sharedDir = path.join(tempDir, 'lessons');
      await fs.mkdir(sharedDir, { recursive: true });

      await fs.writeFile(
        path.join(sharedDir, 'no-tags.md'),
        `---
id: no-tags
title: No Tags
---
Content`
      );

      const index = await builder.buildIndex();

      expect(index.lessons).toHaveLength(1);
      expect(index.lessons[0].tags).toEqual({});
    });
  });

  describe('saveIndex', () => {
    it('should save index to JSON file', async () => {
      const sharedDir = path.join(tempDir, 'lessons');
      await fs.mkdir(sharedDir, { recursive: true });

      await fs.writeFile(
        path.join(sharedDir, 'test.md'),
        `---
id: test
title: Test
---
Content`
      );

      const index = await builder.buildIndex();
      const outputPath = path.join(tempDir, 'index.json');
      await builder.saveIndex(index, outputPath);

      const savedContent = await fs.readFile(outputPath, 'utf-8');
      const savedIndex = JSON.parse(savedContent);

      expect(savedIndex.version).toBe('1.0');
      expect(savedIndex.lessons).toHaveLength(1);
      expect(savedIndex.lessons[0].id).toBe('test');
    });
  });
});
