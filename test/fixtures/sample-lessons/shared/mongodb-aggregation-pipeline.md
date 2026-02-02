---
id: mongodb-aggregation-pipeline
title: MongoDB Aggregation Pipeline Patterns
visibility: shared
tags:
  component: database
  flow: data-processing
  technology: mongodb
  type: pattern
created: 2026-01-10T10:00:00Z
updated: 2026-01-12T15:00:00Z
relevance: medium
tokens: 350
changelog:
  - date: 2026-01-12T15:00:00Z
    change: Added $lookup example
---

# MongoDB Aggregation Pipeline Patterns

## Overview
Common patterns for building efficient MongoDB aggregation pipelines.

## Basic Pipeline Structure
```javascript
db.collection.aggregate([
  { $match: { status: 'active' } },
  { $group: { _id: '$category', count: { $sum: 1 } } },
  { $sort: { count: -1 } }
]);
```

## Performance Tips
1. Use $match early to filter documents
2. Use indexes for $match and $sort stages
3. Limit result sets with $limit
4. Use $project to reduce document size
