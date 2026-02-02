import fs from 'fs/promises';
import path from 'path';
import matter from 'gray-matter';
import { LessonIndex, Lesson } from '../types.js';

export class IndexBuilder {
  private lessonDirs: Array<{
    path: string;
    visibility: 'shared' | 'private';
  }>;

  constructor(baseDir: string) {
    // Scan both shared and private directories
    this.lessonDirs = [
      { path: path.join(baseDir, 'lessons'), visibility: 'shared' },
      { path: path.join(baseDir, 'lessons-private'), visibility: 'private' }
    ];
  }

  async buildIndex(): Promise<LessonIndex> {
    const lessons: Lesson[] = [];
    const tagIndex: Record<string, string[]> = {};
    let totalTokens = 0;

    // Scan all directories (both shared and private)
    for (const dir of this.lessonDirs) {
      // Skip if directory doesn't exist
      try {
        await fs.access(dir.path);
      } catch {
        console.error(`Directory ${dir.path} doesn't exist, skipping`);
        continue;
      }

      await this.scanDirectory(
        dir.path,
        '',
        dir.visibility,  // Pass visibility to mark lessons
        lessons,
        tagIndex
      );
    }

    // Build tag index from all lessons
    lessons.forEach(lesson => {
      totalTokens += lesson.tokens;

      // Handle hierarchical tags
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
      lastUpdated: new Date().toISOString(),
      lessons,
      tagIndex,
      totalTokens,
    };
  }

  private async scanDirectory(
    dir: string,
    relativePath: string,
    visibility: 'shared' | 'private',  // Track which directory we're in
    lessons: Lesson[],
    tagIndex: Record<string, string[]>
  ): Promise<void> {
    const entries = await fs.readdir(dir, { withFileTypes: true });

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      const relPath = path.join(relativePath, entry.name);

      if (entry.isDirectory()) {
        await this.scanDirectory(fullPath, relPath, visibility, lessons, tagIndex);
      } else if (entry.name.endsWith('.md') && entry.name !== 'README.md') {
        const lesson = await this.parseLesson(fullPath, relPath, visibility);
        if (lesson) lessons.push(lesson);
      }
    }
  }

  private async parseLesson(
    filePath: string,
    relativePath: string,
    visibility: 'shared' | 'private'  // Set from directory location
  ): Promise<Lesson | null> {
    try {
      const content = await fs.readFile(filePath, 'utf-8');
      const { data, content: markdown } = matter(content);

      // Estimate token count (rough: 1 token ≈ 4 chars)
      const estimatedTokens = Math.ceil(markdown.length / 4);

      return {
        id: data.id || path.basename(filePath, '.md'),
        title: data.title || 'Untitled',
        visibility,  // Mark as shared or private based on location
        sourcePath: filePath,
        tags: data.tags || {},
        content: markdown,
        created: data.created || new Date().toISOString(),
        updated: data.updated || new Date().toISOString(),
        relevance: data.relevance || 'medium',
        tokens: data.tokens || estimatedTokens,
        summary: data.summary,
        changelog: data.changelog || [],
        mergedFrom: data.mergedFrom,
        splitFrom: data.splitFrom,
      };
    } catch (error) {
      console.error(`Error parsing lesson ${filePath}:`, error);
      return null;
    }
  }

  async saveIndex(index: LessonIndex, outputPath: string): Promise<void> {
    await fs.writeFile(outputPath, JSON.stringify(index, null, 2));
  }

  // Helper to check if directory exists
  private async exists(path: string): Promise<boolean> {
    try {
      await fs.access(path);
      return true;
    } catch {
      return false;
    }
  }
}
