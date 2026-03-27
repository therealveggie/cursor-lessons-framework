import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  Tool,
} from '@modelcontextprotocol/sdk/types.js';
import { IndexBuilder } from './indexer/builder.js';
import { LessonSearcher } from './indexer/searcher.js';
import { searchLessons, getLesson, listTags } from './tools/search.js';
import { suggestLessons, formatSuggestions } from './tools/suggest.js';
import { promoteLesson, PromoteOptions } from './tools/promote.js';
import { createLesson, updateLesson, CreateLessonArgs } from './tools/create.js';
import { closeDatabase } from './db/index.js';
import { generateIndexMd, generateObservationsIndex } from './obsidian/index-generator.js';

export class LessonMCPServer {
  private server: Server;
  private baseDir: string;
  private indexBuilder: IndexBuilder;
  private searcher: LessonSearcher | null = null;
  private indexReady: boolean = false;

  constructor(baseDir: string) {
    this.baseDir = baseDir;
    this.indexBuilder = new IndexBuilder(baseDir);

    this.server = new Server(
      {
        name: 'lesson-mcp-server',
        version: '2.0.0',
      },
      {
        capabilities: {
          tools: {},
        },
      }
    );

    this.setupHandlers();
  }

  private setupHandlers(): void {
    this.server.setRequestHandler(ListToolsRequestSchema, async () => {
      return {
        tools: this.getToolDefinitions(),
      };
    });

    this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
      const { name, arguments: args } = request.params;

      await this.ensureIndexLoaded();

      try {
        switch (name) {
          case 'search_lessons': {
            const searchArgs = args || {};
            // Use semantic search when a query is provided and embeddings exist
            let results;
            if (searchArgs.query) {
              const semanticResults = await this.searcher!.searchSemantic(searchArgs as any);
              results = semanticResults.map(r => this.searcher!['rowToLesson'](r.entry));
            } else {
              results = this.searcher!.search(searchArgs as any);
            }
            const { includeContent = false } = searchArgs as any;
            let output = `# Search Results (${results.length} found)\n\n`;
            results.forEach((lesson: any, index: number) => {
              output += `## ${index + 1}. ${lesson.title}\n\n`;
              output += `**ID:** ${lesson.id}\n`;
              output += `**Visibility:** ${lesson.visibility}\n`;
              output += `**Path:** ${lesson.sourcePath}\n`;
              output += `**Tags:** ${JSON.stringify(lesson.tags, null, 2)}\n`;
              output += `**Relevance:** ${lesson.relevance}\n`;
              output += `**Updated:** ${lesson.updated}\n`;
              if (lesson.summary) output += `**Summary:** ${lesson.summary}\n`;
              if (includeContent) output += `\n### Content\n\n${lesson.content}\n`;
              output += '\n---\n\n';
            });
            return {
              content: [{ type: 'text', text: output }],
            };
          }

          case 'get_lesson':
            if (!args || !args.lessonId) {
              throw new Error('lessonId is required');
            }
            return {
              content: [
                {
                  type: 'text',
                  text: getLesson(args.lessonId as string, this.searcher!),
                },
              ],
            };

          case 'list_tags':
            return {
              content: [
                {
                  type: 'text',
                  text: await listTags(this.searcher!, this.baseDir),
                },
              ],
            };

          case 'suggest_lessons':
            if (!args || !args.context) {
              throw new Error('context is required');
            }
            const suggestions = await suggestLessons(
              args.context as string,
              this.searcher!,
              (args.maxSuggestions as number) || 5
            );
            return {
              content: [
                {
                  type: 'text',
                  text: formatSuggestions(suggestions),
                },
              ],
            };

          case 'promote_lesson':
            if (!args || !args.lessonId) {
              throw new Error('lessonId is required');
            }

            const promoteOptions: PromoteOptions = {
              reviewContent: args.reviewContent !== false,
              createPullRequest: args.createPullRequest === true,
              base: (args.base as string) || 'main',
              skipContentReview: args.skipContentReview === true,
            };

            const result = await promoteLesson(
              args.lessonId as string,
              promoteOptions,
              this.searcher!,
              this.baseDir
            );

            await this.rebuildIndex();

            let resultText = `# Promotion Result\n\n`;
            resultText += `**Success:** ${result.success}\n`;
            resultText += `**Action:** ${result.action}\n`;
            resultText += `**Old Path:** ${result.oldPath}\n`;
            resultText += `**New Path:** ${result.newPath}\n`;

            if (result.branchName) {
              resultText += `**Branch:** ${result.branchName}\n`;
            }

            if (result.prUrl) {
              resultText += `**Pull Request:** ${result.prUrl}\n`;
            }

            if (result.warnings && result.warnings.length > 0) {
              resultText += `\n## Warnings\n\n`;
              result.warnings.forEach(warning => {
                resultText += `- ${warning}\n`;
              });
            }

            return {
              content: [
                {
                  type: 'text',
                  text: resultText,
                },
              ],
            };

          case 'create_lesson':
            if (!args || !args.id || !args.title || !args.content || !args.tags || !args.visibility) {
              throw new Error('Missing required fields: id, title, content, tags, visibility');
            }

            const createArgs: CreateLessonArgs = {
              id: args.id as string,
              title: args.title as string,
              content: args.content as string,
              tags: args.tags as Record<string, string | string[]>,
              visibility: args.visibility as 'shared' | 'private',
              relevance: args.relevance as 'high' | 'medium' | 'low' | undefined,
              category: args.category as string | undefined,
            };

            const createResult = await createLesson(createArgs, this.baseDir, this.searcher!);

            if (createResult.success) {
              await this.rebuildIndex();
            }

            return {
              content: [
                {
                  type: 'text',
                  text: createResult.message,
                },
              ],
            };

          case 'update_lesson':
            if (!args || !args.lessonId || !args.newContent || !args.updateType) {
              throw new Error('Missing required fields: lessonId, newContent, updateType');
            }

            const updateResult = await updateLesson(
              args.lessonId as string,
              args.newContent as string,
              args.updateType as 'append' | 'prepend' | 'replace',
              this.baseDir,
              this.searcher!
            );

            if (updateResult.success) {
              await this.rebuildIndex();
            }

            return {
              content: [
                {
                  type: 'text',
                  text: updateResult.message,
                },
              ],
            };

          case 'add_tags': {
            if (!args || !args.entryId || !args.tags) {
              throw new Error('Missing required fields: entryId, tags');
            }

            const entry = this.searcher!.getById(args.entryId as string);
            if (!entry) {
              throw new Error(`Entry "${args.entryId}" not found`);
            }

            // Read and update the file
            const fileContent = await import('fs/promises').then(f => f.readFile(entry.sourcePath, 'utf-8'));
            const parsed = (await import('gray-matter')).default(fileContent);

            // Merge new tags with existing
            const newTags = args.tags as Record<string, string | string[]>;
            const existingTags = parsed.data.tags || {};
            for (const [category, values] of Object.entries(newTags)) {
              const newValues = Array.isArray(values) ? values : [values];
              const existing = existingTags[category];
              if (existing) {
                const existingArr = Array.isArray(existing) ? existing : [existing];
                existingTags[category] = [...new Set([...existingArr, ...newValues])];
              } else {
                existingTags[category] = values;
              }
            }
            parsed.data.tags = existingTags;
            parsed.data.updated = new Date().toISOString();

            // Recompute obsidian_tags
            const { loadTaxonomy, computeObsidianTags } = await import('./utils/taxonomy.js');
            const taxonomy = await loadTaxonomy(this.baseDir);
            parsed.data.obsidian_tags = computeObsidianTags(existingTags, taxonomy?.valueHierarchy ?? {});

            const updated = (await import('gray-matter')).default.stringify(parsed.content, parsed.data);
            await import('fs/promises').then(f => f.writeFile(entry.sourcePath, updated, 'utf-8'));

            await this.rebuildIndex();

            return {
              content: [{
                type: 'text',
                text: `Tags updated for "${entry.title}". Added: ${JSON.stringify(newTags)}`,
              }],
            };
          }

          case 'suggest_related': {
            if (!args || !args.entryId) {
              throw new Error('entryId is required');
            }

            const related = await this.searcher!.findSimilar(args.entryId as string, (args.maxResults as number) || 5);

            if (related.length === 0) {
              return {
                content: [{ type: 'text', text: 'No related entries found.' }],
              };
            }

            let output = `# Related Entries for "${args.entryId}"\n\n`;
            for (const r of related) {
              output += `- **${r.entry.title}** (${(r.score * 100).toFixed(0)}% similar) — ID: ${r.entry.id}\n`;
            }

            return {
              content: [{ type: 'text', text: output }],
            };
          }

          case 'rebuild_index': {
            const stats = await this.rebuildIndex();
            return {
              content: [
                {
                  type: 'text',
                  text: `Index rebuilt successfully. ${stats.totalEntries} entries indexed (${stats.lessonCount} lessons, ${stats.observationCount} observations).`,
                },
              ],
            };
          }

          default:
            throw new Error(`Unknown tool: ${name}`);
        }
      } catch (error) {
        console.error(`Error handling tool call ${name}:`, error);
        return {
          content: [
            {
              type: 'text',
              text: `Error: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    });
  }

  private getToolDefinitions(): Tool[] {
    return [
      {
        name: 'search_lessons',
        description:
          'Search for lessons by query, tags, or visibility. Returns lesson metadata.',
        inputSchema: {
          type: 'object',
          properties: {
            query: {
              type: 'string',
              description: 'Search query (full-text search on title and content)',
            },
            tags: {
              type: 'array',
              items: { type: 'string' },
              description: 'Filter by tags',
            },
            visibility: {
              type: 'string',
              enum: ['shared', 'private'],
              description: 'Filter by visibility',
            },
            maxResults: {
              type: 'number',
              description: 'Maximum number of results (default: 10)',
            },
            includeContent: {
              type: 'boolean',
              description: 'Include full lesson content in results (default: false)',
            },
          },
        },
      },
      {
        name: 'get_lesson',
        description: 'Get a specific lesson by ID with full content.',
        inputSchema: {
          type: 'object',
          properties: {
            lessonId: {
              type: 'string',
              description: 'Lesson ID to retrieve',
            },
          },
          required: ['lessonId'],
        },
      },
      {
        name: 'list_tags',
        description: 'List all available tags in the lesson catalog.',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
      {
        name: 'suggest_lessons',
        description:
          'Get AI-powered lesson suggestions based on context (problem, question, or task).',
        inputSchema: {
          type: 'object',
          properties: {
            context: {
              type: 'string',
              description: 'User context, problem, or question',
            },
            maxSuggestions: {
              type: 'number',
              description: 'Maximum number of suggestions (default: 5)',
            },
          },
          required: ['context'],
        },
      },
      {
        name: 'promote_lesson',
        description:
          'Promote a private lesson to shared, with optional content review and PR creation.',
        inputSchema: {
          type: 'object',
          properties: {
            lessonId: {
              type: 'string',
              description: 'ID of the private lesson to promote',
            },
            reviewContent: {
              type: 'boolean',
              description: 'Review and clean content before promotion (default: true)',
            },
            createPullRequest: {
              type: 'boolean',
              description: 'Create a pull request for the promotion (default: false)',
            },
            base: {
              type: 'string',
              description: 'Base branch for PR (default: main)',
            },
            skipContentReview: {
              type: 'boolean',
              description: 'Skip LLM-based content review (default: false)',
            },
          },
          required: ['lessonId'],
        },
      },
      {
        name: 'create_lesson',
        description: 'Create a new lesson file. Claude Code provides analyzed content and tags with priority.',
        inputSchema: {
          type: 'object',
          properties: {
            id: {
              type: 'string',
              description: 'Unique lesson ID (kebab-case)',
            },
            title: {
              type: 'string',
              description: 'Lesson title',
            },
            content: {
              type: 'string',
              description: 'Lesson content in markdown format',
            },
            tags: {
              type: 'object',
              description: 'Hierarchical tags (repo, product, component, technology, type)',
            },
            visibility: {
              type: 'string',
              enum: ['shared', 'private'],
              description: 'Lesson visibility',
            },
            relevance: {
              type: 'string',
              enum: ['high', 'medium', 'low'],
              description: 'Lesson relevance (default: medium)',
            },
            category: {
              type: 'string',
              description: 'Directory category (auto-detected from tags if not provided)',
            },
          },
          required: ['id', 'title', 'content', 'tags', 'visibility'],
        },
      },
      {
        name: 'update_lesson',
        description: 'Update an existing lesson. Claude Code provides the new content.',
        inputSchema: {
          type: 'object',
          properties: {
            lessonId: {
              type: 'string',
              description: 'Lesson ID to update',
            },
            newContent: {
              type: 'string',
              description: 'New content to add/replace',
            },
            updateType: {
              type: 'string',
              enum: ['append', 'prepend', 'replace'],
              description: 'How to update the content',
            },
          },
          required: ['lessonId', 'newContent', 'updateType'],
        },
      },
      {
        name: 'add_tags',
        description: 'Add business context tags to an existing entry. Tags are merged with existing ones.',
        inputSchema: {
          type: 'object',
          properties: {
            entryId: {
              type: 'string',
              description: 'Entry ID to add tags to',
            },
            tags: {
              type: 'object',
              description: 'Tags to add (e.g., { "component": ["auth"], "type": "debugging" })',
            },
          },
          required: ['entryId', 'tags'],
        },
      },
      {
        name: 'suggest_related',
        description: 'Find entries related to a given entry using embedding similarity.',
        inputSchema: {
          type: 'object',
          properties: {
            entryId: {
              type: 'string',
              description: 'Entry ID to find related entries for',
            },
            maxResults: {
              type: 'number',
              description: 'Maximum number of related entries (default: 5)',
            },
          },
          required: ['entryId'],
        },
      },
      {
        name: 'rebuild_index',
        description: 'Rebuild the SQLite index from markdown files and recompute embeddings.',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
    ];
  }

  private async ensureIndexLoaded(): Promise<void> {
    if (!this.indexReady) {
      console.error('Building initial index...');
      await this.indexBuilder.buildIndex();
      this.searcher = new LessonSearcher(this.baseDir);
      this.indexReady = true;
    }
  }

  async rebuildIndex() {
    console.error('Rebuilding index...');
    const stats = await this.indexBuilder.buildIndex();
    this.searcher = new LessonSearcher(this.baseDir);

    // Regenerate Obsidian indexes
    try {
      await generateIndexMd(this.baseDir);
      await generateObservationsIndex(this.baseDir);
    } catch (error) {
      console.error('Failed to generate Obsidian indexes:', error);
    }

    return stats;
  }

  async start(): Promise<void> {
    const transport = new StdioServerTransport();
    await this.server.connect(transport);
    console.error('Lesson MCP Server v2.0 running on stdio (SQLite-backed)');
  }
}
