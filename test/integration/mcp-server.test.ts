import { describe, it, expect, beforeAll } from 'vitest';
import { LessonMCPServer } from '../../src/server.js';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Use a test fixture directory
const testBaseDir = path.join(__dirname, '..', 'fixtures');

describe('MCP Server Integration', () => {
  let server: LessonMCPServer;

  beforeAll(() => {
    // Note: This test assumes test fixtures exist
    // In a real scenario, you'd set up test fixtures first
    server = new LessonMCPServer(testBaseDir);
  });

  it('should create server instance', () => {
    expect(server).toBeDefined();
  });

  it('should have correct base directory', () => {
    expect(server['baseDir']).toBe(testBaseDir);
  });

  // Note: Full integration tests would require:
  // 1. Setting up test lesson files
  // 2. Testing tool calls through the MCP protocol
  // 3. Validating responses
  //
  // These tests are placeholders and should be expanded
  // based on your testing infrastructure

  describe('Tool Definitions', () => {
    it('should define all required tools', () => {
      const tools = server['getToolDefinitions']();
      const toolNames = tools.map(t => t.name);

      expect(toolNames).toContain('search_lessons');
      expect(toolNames).toContain('get_lesson');
      expect(toolNames).toContain('list_tags');
      expect(toolNames).toContain('suggest_lessons');
      expect(toolNames).toContain('promote_lesson');
      expect(toolNames).toContain('rebuild_index');
    });

    it('should have proper input schemas for each tool', () => {
      const tools = server['getToolDefinitions']();

      tools.forEach(tool => {
        expect(tool.inputSchema).toBeDefined();
        expect(tool.inputSchema.type).toBe('object');
        expect(tool.inputSchema.properties).toBeDefined();
      });
    });
  });
});
