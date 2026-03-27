# Scale Lessons Library

This directory contains shared lessons learned by the Scale team using Claude Code.

## Structure

Lessons are organized by their **primary tag** (first component tag):
- `copilot/` - Lessons primarily about Copilot
- `data-quality/` - Lessons primarily about data quality
- `performance/` - Lessons primarily about performance
- `database/` - Lessons primarily about database operations
- etc.

**Note:** All lessons are searchable by ALL their tags, not just the primary one. The directory is just for organization.

## Lesson Format

```markdown
---
id: unique-lesson-id
title: Descriptive Lesson Title
repo: scaleapi
product: outlier
component: [primary-tag, secondary-tag, ...]
technology: [mongodb, react, ...]
type: [performance, debugging, ...]
created: 2026-01-20
updated: 2026-01-20
relevance: high
tokens: 850
---

## Context
When does this lesson apply?

## Problem
What issue were you solving?

## Solution
How did you solve it?

## Code Examples
[Optional - only if essential]

## Related
- Links to other lessons
```

## Adding Lessons

Lessons are created automatically by Claude Code when you solve problems. Just say:
- "Document this as a lesson"
- "Should we add this to our lessons?"

Claude Code will handle tag proposal, categorization, and file creation.

## Promoting Private Lessons

Private lessons (experiments, local configs) are stored in `lessons-private/` (gitignored).

To share them with the team:
- "Promote [lesson-name] to public"

Claude Code will review, clean, and create a PR automatically.

## Searching

Use Claude Code's MCP tools or just ask:
- "Search for lessons about MongoDB performance"
- "Do we have any lessons about pipeline debugging?"

All lessons are indexed and searchable.
