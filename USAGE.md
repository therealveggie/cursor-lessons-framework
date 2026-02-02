# Lesson MCP Server - Usage Guide

## Quick Start

### 1. Prerequisites

```bash
# Install gh CLI (if not already installed)
brew install gh

# Authenticate with GitHub
gh auth login

# Set Anthropic API key
export ANTHROPIC_API_KEY=your-api-key-here
```

### 2. Installation

```bash
cd /path/to/scale-cursor-lessons
yarn install
yarn build
```

### 3. Configure Claude Code

Add to your Claude Code MCP configuration (`~/.claude/config.json`):

```json
{
  "mcpServers": {
    "lesson-server": {
      "command": "/path/to/scale-cursor-lessons/build/index.js",
      "env": {
        "ANTHROPIC_API_KEY": "your-key",
        "LESSONS_BASE_DIR": "/Users/username/.claude"
      }
    }
  }
}
```

## Using the MCP Tools

### Search for Lessons

**Tool**: `search_lessons`

**Example 1**: Search by keyword
```json
{
  "query": "task queue debugging"
}
```

**Example 2**: Filter by tags
```json
{
  "query": "performance",
  "tags": ["outlier", "optimization"],
  "visibility": "shared"
}
```

**Example 3**: Include full content
```json
{
  "query": "typescript",
  "includeContent": true,
  "maxResults": 5
}
```

### Get Specific Lesson

**Tool**: `get_lesson`

```json
{
  "lessonId": "task-queue-retry-logic"
}
```

### List All Tags

**Tool**: `list_tags`

```json
{}
```

Returns tags grouped by category (product, component, technology, etc.)

### Get AI Suggestions

**Tool**: `suggest_lessons`

**Example 1**: Debug help
```json
{
  "context": "I'm getting timeout errors when tasks are assigned in Outlier. The task queue seems to be backed up.",
  "maxSuggestions": 3
}
```

**Example 2**: Feature development
```json
{
  "context": "I need to implement a new metric for cycle completion rate in GenAI Ops Hub",
  "maxSuggestions": 5
}
```

### Promote a Lesson

**Tool**: `promote_lesson`

**Example 1**: Promote with PR (full automation)
```json
{
  "lessonId": "my-debugging-lesson",
  "reviewContent": true,
  "createPullRequest": true,
  "base": "main"
}
```

**Example 2**: Promote without content review
```json
{
  "lessonId": "my-lesson",
  "reviewContent": false,
  "createPullRequest": true,
  "skipContentReview": true
}
```

**Example 3**: Local promotion (no PR)
```json
{
  "lessonId": "my-lesson",
  "createPullRequest": false
}
```

**What happens during promotion:**
1. Finds your private lesson
2. Checks if shared lesson exists (merge vs move)
3. Reviews content (removes personal info, paths, etc.)
4. Detects category from tags
5. Creates git branch
6. Commits changes
7. Pushes to remote
8. Creates PR with formatted description
9. Returns PR URL

### Rebuild Index

**Tool**: `rebuild_index`

```json
{}
```

Use this after manually editing lesson files outside the MCP server.

## Creating Lessons

### 1. Create Private Lesson

Create a file in `.claude/lessons-private/`:

```markdown
---
id: my-new-lesson
title: Debugging Task Queue Timeouts
tags:
  product: outlier
  component: task-queue
  flow: debugging
  technology: typescript
relevance: high
summary: How to debug and fix task queue timeout issues
created: 2024-01-20T00:00:00Z
updated: 2024-01-20T00:00:00Z
---

# Problem

Task assignments were timing out intermittently...

# Solution

1. Check queue backlog...
2. Increase timeout...
3. Add retry logic...

# Key Learnings

- Always check...
- Remember to...
```

### 2. Test Locally

```bash
# Start the server
yarn start

# Search for your lesson
# Use search_lessons tool through Claude Code
```

### 3. Promote to Shared

Use the `promote_lesson` tool to move it to shared with a PR.

## Lesson Frontmatter Fields

### Required
- `id`: Unique identifier (kebab-case)
- `title`: Human-readable title
- `tags`: Hierarchical tags object
- `relevance`: high | medium | low

### Optional
- `summary`: Brief description
- `created`: ISO timestamp
- `updated`: ISO timestamp
- `changelog`: Array of changes
- `mergedFrom`: Array of lesson IDs
- `splitFrom`: Parent lesson ID

## Tag Structure

### Recommended Categories

```yaml
tags:
  product: outlier | remotasks | corp | genai-ops-hub
  component: task-queue | pipeline | auth | metrics
  flow: debugging | feature-dev | refactoring | optimization
  technology: typescript | react | mongodb | temporal
  type: bug-fix | enhancement | integration | documentation
```

### Best Practices

1. **Use existing tags**: Check `list_tags` first
2. **Be specific**: outlier-task-queue vs task-queue
3. **Multiple values**: Use arrays for multiple technologies
4. **Consistent naming**: kebab-case, lowercase

## Promotion Workflow

### Automatic PR Creation

```
1. Create private lesson in .claude/lessons-private/
2. Test locally
3. Call promote_lesson with createPullRequest: true
4. Review PR on GitHub
5. Merge when ready
```

### What Gets Cleaned

During content review, the tool removes:

- Personal references: "my machine", "I found", "I tested"
- User paths: /Users/username/...
- Credentials: API keys, tokens, passwords
- Machine-specific: localhost IPs, custom ports
- Temporary hacks: TODO, FIXME, HACK

### What Stays

- Generic paths: ~/project, ./src
- Standard ports: 3000, 8080
- Example credentials (clearly marked)
- Instructional TODOs

## Troubleshooting

### Error: ANTHROPIC_API_KEY not set

```bash
export ANTHROPIC_API_KEY=your-key-here
```

### Error: gh CLI not found

```bash
brew install gh
gh auth login
```

### Error: Lesson not found

Check the lesson ID and visibility:
```json
{
  "query": "lesson-id",
  "visibility": "private"
}
```

### Error: Git command failed

Make sure you have git configured:
```bash
git config --global user.name "Your Name"
git config --global user.email "your@email.com"
```

### Tests failing

```bash
# Rebuild
yarn clean-build

# Run tests
yarn test

# Check for missing dependencies
yarn install
```

## Advanced Usage

### Custom Base Directory

```bash
export LESSONS_BASE_DIR=/custom/path/to/lessons
yarn start
```

### Batch Promotion

To promote multiple lessons, call `promote_lesson` for each one.

### Content Review Only

```bash
# Use reviewContent: true, createPullRequest: false
# This will clean content but not create a PR
```

### Merge vs Move

The tool automatically detects:

- **Move**: No shared lesson exists → creates new shared lesson
- **Merge**: Shared lesson exists → merges improvements

## Tips

1. **Search before creating**: Use `search_lessons` to avoid duplicates
2. **Use suggestions**: `suggest_lessons` finds related lessons
3. **Tag thoroughly**: Better tags = better search results
4. **Review PRs**: Always review generated PRs before merging
5. **Keep private for drafts**: Don't promote until ready

## Support

Check logs in:
- `logs/agent-1-foundation.md`
- `logs/agent-2-lifecycle.md`
- `logs/agent-3-promotion-mcp.md`

Or contact the development team.
