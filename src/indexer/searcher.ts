import Fuse from 'fuse.js';
import { LessonIndex, Lesson, SearchOptions } from '../types.js';

export class LessonSearcher {
  private index: LessonIndex;
  private fuse: Fuse<Lesson>;

  constructor(index: LessonIndex) {
    this.index = index;

    // Configure fuzzy search
    this.fuse = new Fuse(index.lessons, {
      keys: ['title', 'tags', 'id'],
      threshold: 0.4,
      includeScore: true,
    });
  }

  search(options: SearchOptions): Lesson[] {
    let results = this.index.lessons;

    // Filter by visibility if specified
    if (options.visibility) {
      results = results.filter(l => l.visibility === options.visibility);
    }

    // Filter by tags (handle hierarchical structure)
    if (options.tags && options.tags.length > 0) {
      results = results.filter(lesson => {
        const lessonTags = Object.values(lesson.tags).flat();
        return options.tags!.some(tag => lessonTags.includes(tag));
      });
    }

    // Filter by relevance
    if (options.relevance) {
      results = results.filter(lesson => lesson.relevance === options.relevance);
    }

    // Fuzzy search by query
    if (options.query) {
      const searchResults = this.fuse.search(options.query);
      const matchedIds = new Set(searchResults.map(r => r.item.id));
      results = results.filter(lesson => matchedIds.has(lesson.id));
    }

    // Sort: Private lessons first (higher priority)
    results.sort((a, b) => {
      if (a.visibility === 'private' && b.visibility !== 'private') return -1;
      if (a.visibility !== 'private' && b.visibility === 'private') return 1;
      return 0;
    });

    // Limit results
    return results.slice(0, options.maxResults || 10);
  }

  // Helper: Search both, prioritize private
  searchAll(options: Omit<SearchOptions, 'visibility'>): Lesson[] {
    return this.search({ ...options, visibility: undefined });
  }

  // Helper: Search only shared
  searchShared(options: Omit<SearchOptions, 'visibility'>): Lesson[] {
    return this.search({ ...options, visibility: 'shared' });
  }

  // Helper: Search only private
  searchPrivate(options: Omit<SearchOptions, 'visibility'>): Lesson[] {
    return this.search({ ...options, visibility: 'private' });
  }

  getByTag(tag: string): Lesson[] {
    const lessonIds = this.index.tagIndex[tag] || [];
    return this.index.lessons.filter(lesson => lessonIds.includes(lesson.id));
  }

  getAllTags(): string[] {
    return Object.keys(this.index.tagIndex).sort();
  }

  getById(id: string): Lesson | undefined {
    return this.index.lessons.find(lesson => lesson.id === id);
  }
}
