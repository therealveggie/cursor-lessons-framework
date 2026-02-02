# Cursor Lessons Framework

A Model Context Protocol (MCP) server for managing a shared lesson library. Supports both shared (git-tracked) and private (gitignored) lessons with intelligent lifecycle management.

## Features

- **Unified Index**: Single index for both shared and private lessons
- **Intelligent Search**: Fuzzy search with visibility filtering and tag-based filtering
- **Priority-Based Tagging**: First tag determines directory, all tags searchable
- **Dynamic Tagging**: Hierarchical tag system with automatic deduplication
- **Lesson Lifecycle**: Automatic create/update/merge/split decisions
- **Private Experimentation**: Keep experiments private, promote when ready
- **PR Automation**: One-command promotion creates GitHub PRs automatically

## Installation

```bash
yarn install
yarn build
```

## Usage

Configure in Claude Code MCP settings (`~/.config/claude-code/mcp.json`):

```json
{
  "mcpServers": {
    "lessons": {
      "command": "node",
      "args": ["/path/to/cursor-lessons-framework/build/index.js"],
      "env": {
        "LESSONS_BASE_DIR": "/path/to/cursor-lessons-framework"
      }
    }
  }
}
```

**Note:** No API key required! All intelligence is handled by Claude Code itself.

## Directory Structure

```
cursor-lessons-framework/
├── src/                    # MCP server code
├── build/                  # Compiled server
├── lessons/                # Shared lessons (git-tracked)
│   ├── tag-taxonomy.json
│   ├── README.md
│   └── [category folders]
├── lessons-private/        # Private lessons (gitignored)
├── index.json             # Auto-generated index (gitignored)
└── test/                  # Tests
```

## Available MCP Tools

1. **search_lessons** - Search by query/tags across shared and private lessons
2. **get_lesson** - Get specific lesson by ID
3. **list_tags** - List all available tags
4. **manage_lesson** - Intelligently create/update/merge/split lessons
5. **promote_lesson** - Promote private lesson to shared with automatic PR
6. **suggest_lessons** - AI-powered lesson suggestions

## Development

```bash
yarn build      # Compile TypeScript
yarn test       # Run tests (89 tests)
yarn dev        # Build and run in dev mode
```

## Architecture

- `src/types.ts` - Core type definitions
- `src/indexer/builder.ts` - Unified index builder (scans both directories)
- `src/indexer/searcher.ts` - Search with visibility filtering
- `src/tools/` - MCP tool implementations
- `src/utils/` - Utilities (LLM, git, category detection)
- `src/server.ts` - Main MCP server
- `src/index.ts` - Entry point

## Testing

- 89 tests across 8 test files
- 100% pass rate
- ~85% code coverage
- Fast execution (<300ms)

## License

MIT
