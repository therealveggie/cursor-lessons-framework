#!/usr/bin/env node

import { LessonMCPServer } from './server.js';
import path from 'path';
import { fileURLToPath } from 'url';

// Get base directory from env var or use default
const baseDir = process.env.LESSONS_BASE_DIR || path.join(
  process.env.HOME || '/tmp',
  '.claude'
);

async function main() {
  try {
    console.error(`Starting Lesson MCP Server...`);
    console.error(`Base directory: ${baseDir}`);

    const server = new LessonMCPServer(baseDir);
    await server.start();

    // Handle graceful shutdown
    process.on('SIGINT', () => {
      console.error('\nShutting down gracefully...');
      process.exit(0);
    });

    process.on('SIGTERM', () => {
      console.error('\nShutting down gracefully...');
      process.exit(0);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

main();
