import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  Tool,
} from '@modelcontextprotocol/sdk/types.js';
import { IndexBuilder } from './indexer/builder.js';
import { LessonSearcher } from './indexer/searcher.js';
import { LessonIndex } from './types.js';
import { searchLessons, getLesson, listTags } from './tools/search.js';
import { suggestLessons, formatSuggestions } from './tools/suggest.js';
import { promoteLesson, PromoteOptions } from './tools/promote.js';
import { createLesson, updateLesson, CreateLessonArgs } from './tools/create.js';

export class LessonMCPServer {
  private server: Server;
  private baseDir: string;
  private indexBuilder: IndexBuilder;
  private index: LessonIndex | null = null;
  private searcher: LessonSearcher | null = null;

  constructor(baseDir: string) {
    this.baseDir = baseDir;
    this.indexBuilder = new IndexBuilder(baseDir);

    this.server = new Server(
      {
        name: 'lesson-mcp-server',
        version: '1.0.0',
      },
      {
        capabilities: {
          tools: {},
        },
      }
    );

    this.setupHandlers();
  }

  /**
   * Setup MCP request handlers
   */
  private setupHandlers(): void {
    // List available tools
    this.server.setRequestHandler(ListToolsRequestSchema, async () => {
      return {
        tools: this.getToolDefinitions(),
      };
    });

    // Handle tool calls
    this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
      const { name, arguments: args } = request.params;

      // Lazy load index on first tool call
      await this.ensureIndexLoaded();

      try {
        switch (name) {
          case 'search_lessons':
            return {
              content: [
                {
                  type: 'text',
                  text: searchLessons(args || {}, this.searcher!),
                },
              ],
            };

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
                  text: listTags(this.searcher!),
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

            // Rebuild index after promotion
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

            const createResult = await createLesson(createArgs, this.baseDir);

            // Rebuild index after creation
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

            // Rebuild index after update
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

          case 'rebuild_index':
            await this.rebuildIndex();
            return {
              content: [
                {
                  type: 'text',
                  text: `Index rebuilt successfully. ${this.index!.lessons.length} lessons indexed.`,
                },
              ],
            };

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

  /**
   * Define available tools
   */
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
              description: 'Search query (fuzzy match on title, tags, ID)',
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
        name: 'rebuild_index',
        description: 'Rebuild the lesson index after manual changes to lesson files.',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
    ];
  }

  /**
   * Ensure index is loaded (lazy loading)
   */
  private async ensureIndexLoaded(): Promise<void> {
    if (!this.index) {
      console.log('Loading lesson index...');
      this.index = await this.indexBuilder.buildIndex();
      this.searcher = new LessonSearcher(this.index);
      console.log(`Indexed ${this.index.lessons.length} lessons`);
    }
  }

  /**
   * Rebuild the index (refresh after changes)
   */
  async rebuildIndex(): Promise<void> {
    console.log('Rebuilding lesson index...');
    this.index = await this.indexBuilder.buildIndex();
    this.searcher = new LessonSearcher(this.index);
    console.log(`Index rebuilt: ${this.index.lessons.length} lessons`);
  }

  /**
   * Start the MCP server
   */
  async start(): Promise<void> {
    const transport = new StdioServerTransport();
    await this.server.connect(transport);
    console.error('Lesson MCP Server running on stdio');
  }
}
