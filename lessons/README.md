# Lessons Directory

This directory contains shared, git-tracked lessons organized by primary tag/category.

## Structure

Lessons are organized in subdirectories based on their primary tag (first tag in the lesson metadata):

```
lessons/
├── tag-taxonomy.json       # Hierarchical tag definitions
├── README.md              # This file
└── [category]/            # Category folders (e.g., frontend/, backend/, etc.)
    └── lesson-name.md     # Individual lesson files
```

## Lesson Format

Each lesson is a markdown file with YAML frontmatter:

```markdown
---
id: unique-lesson-id
title: Lesson Title
tags: [primary-tag, secondary-tag, ...]
---

# Lesson Content

Your lesson content here...
```

## Adding Lessons

Use the MCP tools to create and manage lessons:
- `create_lesson` - Create a new lesson
- `manage_lesson` - Intelligently create/update/merge/split
- `promote_lesson` - Promote from private to shared

## Tag Taxonomy

Edit `tag-taxonomy.json` to define your hierarchical tag structure and relationships.
