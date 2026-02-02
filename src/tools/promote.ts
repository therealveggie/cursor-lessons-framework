import fs from 'fs/promises';
import path from 'path';
import matter from 'gray-matter';
import { Lesson, PromotionResult } from '../types.js';
import { LessonSearcher } from '../indexer/searcher.js';
import { reviewForSharing } from './content-review.js';
import {
  getCurrentBranch,
  createBranch,
  commitChanges,
  pushBranch,
  createPR,
  rollbackOnError,
  deleteFile,
} from '../utils/git.js';

export interface PromoteOptions {
  reviewContent?: boolean;
  createPullRequest?: boolean;
  base?: string;
  skipContentReview?: boolean;
}

/**
 * Detect category from lesson tags
 */
function detectCategory(lesson: Lesson): string {
  const tags = lesson.tags;

  // Check common tag categories
  if (tags.product) {
    const product = Array.isArray(tags.product) ? tags.product[0] : tags.product;
    return product;
  }

  if (tags.component) {
    const component = Array.isArray(tags.component) ? tags.component[0] : tags.component;
    return component;
  }

  if (tags.flow) {
    const flow = Array.isArray(tags.flow) ? tags.flow[0] : tags.flow;
    return flow;
  }

  if (tags.technology) {
    const tech = Array.isArray(tags.technology) ? tags.technology[0] : tags.technology;
    return tech;
  }

  // Fallback to 'general'
  return 'general';
}

/**
 * Generate PR body with lesson details and warnings
 */
export function generatePRBody(lesson: Lesson, warnings: string[]): string {
  const category = detectCategory(lesson);

  let body = `## Promote Lesson: ${lesson.title}\n\n`;
  body += `**ID:** ${lesson.id}\n`;
  body += `**Category:** ${category}\n`;
  body += `**Tags:** ${JSON.stringify(lesson.tags, null, 2)}\n\n`;

  if (warnings.length > 0) {
    body += `### Content Review Warnings\n\n`;
    warnings.forEach(warning => {
      body += `- ${warning}\n`;
    });
    body += '\n';
  }

  body += `### Summary\n\n`;
  body += lesson.summary || 'No summary provided.\n\n';

  body += `---\n`;
  body += `Generated with [Claude Code](https://claude.com/claude-code)\n`;

  return body;
}

/**
 * Generate commit message with co-author
 */
export function generateCommitMessage(lesson: Lesson, category: string): string {
  const message = `Promote lesson: ${lesson.title}

Category: ${category}
ID: ${lesson.id}

Co-Authored-By: Claude Sonnet 4.5 (1M context) <noreply@anthropic.com>`;

  return message;
}

/**
 * Promote a private lesson to shared with optional PR creation
 */
export async function promoteLesson(
  lessonId: string,
  options: PromoteOptions,
  searcher: LessonSearcher,
  baseDir: string
): Promise<PromotionResult> {
  const {
    reviewContent = true,
    createPullRequest = false,
    base = 'main',
    skipContentReview = false,
  } = options;

  let originalBranch = '';
  let branchName = '';
  const warnings: string[] = [];

  try {
    // 1. Find private lesson
    const privateLessons = searcher.searchPrivate({ query: lessonId, maxResults: 1 });
    if (privateLessons.length === 0) {
      throw new Error(`Private lesson with ID '${lessonId}' not found`);
    }

    const privateLesson = privateLessons[0];
    console.log(`Found private lesson: ${privateLesson.title}`);

    // 2. Check if shared lesson with same ID exists
    const sharedLessons = searcher.searchShared({ query: lessonId, maxResults: 1 });
    const existingSharedLesson = sharedLessons.find(l => l.id === lessonId);

    // 3. Review content if requested
    let cleanedContent = privateLesson.content;

    if (reviewContent && !skipContentReview) {
      console.log('Reviewing content for sharing...');
      const reviewResult = reviewForSharing(privateLesson);
      warnings.push(...reviewResult.warnings);

      if (reviewResult.detectedIssues.length > 0) {
        console.log(`Detected ${reviewResult.detectedIssues.length} potential issues`);
        warnings.push(
          `Review detected ${reviewResult.detectedIssues.length} issues. Consider using Claude Code to clean the content.`
        );
      }
    }

    // 4. Detect category
    const category = detectCategory(privateLesson);
    console.log(`Detected category: ${category}`);

    // 5. Prepare shared directory path
    const sharedDir = path.join(baseDir, 'lessons', category);
    await fs.mkdir(sharedDir, { recursive: true });

    const sharedPath = path.join(sharedDir, `${lessonId}.md`);

    // 6. Determine action: merge or move
    let action: 'moved' | 'merged' = 'moved';
    let updatedLesson = { ...privateLesson };

    if (existingSharedLesson) {
      action = 'merged';
      console.log('Shared lesson exists, merging improvements...');

      // Merge: use cleaned content, preserve shared lesson's changelog
      updatedLesson = {
        ...existingSharedLesson,
        content: cleanedContent,
        updated: new Date().toISOString(),
        tags: { ...existingSharedLesson.tags, ...privateLesson.tags },
        summary: privateLesson.summary || existingSharedLesson.summary,
        changelog: [
          ...(existingSharedLesson.changelog || []),
          {
            date: new Date().toISOString(),
            change: `Merged improvements from private lesson`,
          },
        ],
        mergedFrom: [
          ...(existingSharedLesson.mergedFrom || []),
          privateLesson.id,
        ],
      };
    } else {
      console.log('No existing shared lesson, moving to shared...');

      // Move: update visibility and content
      updatedLesson = {
        ...privateLesson,
        content: cleanedContent,
        visibility: 'shared',
        sourcePath: sharedPath,
        updated: new Date().toISOString(),
      };

      // Add promotedAt to frontmatter
      updatedLesson.tags = {
        ...updatedLesson.tags,
        promotedAt: new Date().toISOString(),
      };
    }

    // 7. Write updated lesson to shared directory
    const frontmatter = {
      id: updatedLesson.id,
      title: updatedLesson.title,
      tags: updatedLesson.tags,
      created: updatedLesson.created,
      updated: updatedLesson.updated,
      relevance: updatedLesson.relevance,
      summary: updatedLesson.summary,
      changelog: updatedLesson.changelog,
      mergedFrom: updatedLesson.mergedFrom,
      splitFrom: updatedLesson.splitFrom,
    };

    const fileContent = matter.stringify(updatedLesson.content, frontmatter);
    await fs.writeFile(sharedPath, fileContent, 'utf-8');
    console.log(`Written to: ${sharedPath}`);

    // 8. Create PR if requested
    let prUrl: string | undefined;

    if (createPullRequest) {
      console.log('Creating pull request...');

      // Get current branch
      originalBranch = await getCurrentBranch(baseDir);
      console.log(`Current branch: ${originalBranch}`);

      // Create feature branch
      branchName = `promote-lesson-${lessonId}-${Date.now()}`;
      await createBranch(branchName, baseDir);

      // Stage and commit changes
      const filesToCommit = [sharedPath];

      // If merging, we're replacing the existing file
      // If moving, we need to delete the old private file
      if (action === 'moved') {
        await deleteFile(privateLesson.sourcePath, baseDir);
        filesToCommit.push(privateLesson.sourcePath);
      }

      const commitMessage = generateCommitMessage(updatedLesson, category);
      await commitChanges(commitMessage, filesToCommit, baseDir);

      // Push branch
      await pushBranch(branchName, 'origin', baseDir);

      // Create PR
      const prBody = generatePRBody(updatedLesson, warnings);
      const prTitle = `Promote lesson: ${updatedLesson.title}`;
      prUrl = await createPR(prTitle, prBody, base, baseDir);

      console.log(`Pull request created: ${prUrl}`);
    } else {
      // If not creating PR, just delete the private file
      if (action === 'moved') {
        await fs.unlink(privateLesson.sourcePath);
        console.log(`Deleted private lesson: ${privateLesson.sourcePath}`);
      }
    }

    return {
      success: true,
      oldPath: privateLesson.sourcePath,
      newPath: sharedPath,
      action,
      prUrl,
      branchName: createPullRequest ? branchName : undefined,
      warnings,
    };
  } catch (error) {
    console.error('Error promoting lesson:', error);

    // Rollback if we created a branch
    if (originalBranch && branchName) {
      try {
        await rollbackOnError(originalBranch, branchName, baseDir);
      } catch (rollbackError) {
        console.error('Rollback failed:', rollbackError);
      }
    }

    throw error;
  }
}
