import { z } from 'zod';

// Lesson Metadata Schema
export const LessonMetadataSchema = z.object({
  id: z.string(),
  title: z.string(),
  visibility: z.enum(['shared', 'private']),  // Track visibility
  sourcePath: z.string(),                      // Where lesson lives
  tags: z.record(z.union([z.string(), z.array(z.string())])), // Hierarchical tags
  created: z.string(),
  updated: z.string(),
  relevance: z.enum(['high', 'medium', 'low']),
  tokens: z.number(),
});

// Full Lesson Schema
export const LessonSchema = LessonMetadataSchema.extend({
  content: z.string(),
  summary: z.string().optional(),
  changelog: z.array(z.object({
    date: z.string(),
    change: z.string(),
  })).optional(),
  mergedFrom: z.array(z.string()).optional(),
  splitFrom: z.string().optional(),
});

export type LessonMetadata = z.infer<typeof LessonMetadataSchema>;
export type Lesson = z.infer<typeof LessonSchema>;

// Search Options
export interface SearchOptions {
  query?: string;
  tags?: string[];
  visibility?: 'shared' | 'private';  // Filter by visibility
  maxResults?: number;
  relevance?: 'high' | 'medium' | 'low';
}

// Lesson Index (Unified for both shared and private)
export interface LessonIndex {
  version: string;
  lastUpdated: string;
  lessons: Lesson[];  // Single array with both shared and private
  tagIndex: Record<string, string[]>; // tag -> lesson IDs
  totalTokens: number;
}

// Tag Proposal with Priority
export interface TagProposal {
  category: string;
  value: string;
  priority: number;      // 1 = primary, 2 = secondary, 3 = tertiary
  confidence: number;
  reasoning: string;
  similarExisting?: string[];
}

// Lesson Decision (for lifecycle management)
export interface LessonDecision {
  action: 'create' | 'update' | 'merge' | 'split';
  targetLessonId?: string;
  reason: string;
  confidence: 'high' | 'medium' | 'low';
}

// Overlap Analysis
export interface OverlapAnalysis {
  overlap: number; // 0-1 similarity score
  isIncremental: boolean; // Just adds detail vs new concept
  relatedCount: number;
  bestMatch: Lesson;
  mergeCandidates: string[];
  currentLessonTooBroad: boolean;
}

// Promotion Result
export interface PromotionResult {
  success: boolean;
  oldPath: string;
  newPath: string;
  action: 'moved' | 'merged';
  prUrl?: string;
  branchName?: string;
  warnings?: string[];
}

// Tag Taxonomy
export interface TagTaxonomy {
  version: string;
  hierarchy: Record<string, {
    values: string[];
    required: boolean;
    allowDynamic?: boolean;
  }>;
  relationships?: Record<string, {
    commonFlows?: string[];
    commonComponents?: string[];
  }>;
}

// Tag Analytics
export interface TagAnalytics {
  mostUsed: Array<{ tag: string; count: number; category: string }>;
  underused: string[]; // Tags with < 2 uses
  orphaned: string[]; // Tags in taxonomy but not used
  duplicates: Array<{ tags: string[]; similarity: number; reason: string }>;
}

// Lesson Version
export interface LessonVersion {
  version: number;
  content: string;
  tags: Record<string, any>;
  updatedBy: string;
  timestamp: string;
  changeType: 'update' | 'merge' | 'split';
}

// Lesson Analytics
export interface LessonAnalytics {
  lessonId: string;
  viewCount: number;
  searchAppearances: number;
  helpfulCount: number;
  lastAccessed: string;
  avgSessionsPerWeek: number;
}

// Tag Query (for structured search)
export interface TagQuery {
  repo?: string;
  product?: string | string[];
  flow?: string | string[];
  component?: string | string[];
  technology?: string | string[];
  type?: string | string[];
  matchAll?: boolean; // AND vs OR for array values
}
