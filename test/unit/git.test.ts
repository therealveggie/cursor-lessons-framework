import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock child_process before importing the module
vi.mock('child_process', () => ({
  exec: vi.fn(),
}));

vi.mock('util', () => ({
  promisify: vi.fn((fn) => {
    return vi.fn((cmd: string, options: any) => {
      // Return a mock promise
      if (cmd.includes('invalid') || cmd.includes('fail')) {
        return Promise.reject({
          message: 'Command failed',
          stdout: '',
          stderr: 'error',
          code: 1
        });
      }

      // Mock successful responses based on command
      if (cmd.includes('rev-parse --abbrev-ref HEAD')) {
        return Promise.resolve({ stdout: 'main\n', stderr: '' });
      }
      if (cmd.includes('status --porcelain')) {
        // Clean working directory
        return Promise.resolve({ stdout: '', stderr: '' });
      }
      if (cmd === 'git status') {
        return Promise.resolve({ stdout: 'On branch main', stderr: '' });
      }

      return Promise.resolve({ stdout: 'output', stderr: '' });
    });
  }),
}));

import {
  execCommand,
  getCurrentBranch,
  isWorkingDirectoryClean,
} from '../../src/utils/git.js';

describe('Git Utilities (Mocked)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('execCommand', () => {
    it('should execute git command and return output', async () => {
      const result = await execCommand('git status');
      expect(result).toBe('On branch main');
    });

    it('should throw error on command failure', async () => {
      await expect(execCommand('git invalid')).rejects.toThrow('Git command failed');
    });
  });

  describe('getCurrentBranch', () => {
    it('should return current branch name', async () => {
      const branch = await getCurrentBranch();
      expect(branch).toBe('main');
    });
  });

  describe('isWorkingDirectoryClean', () => {
    it('should return true when working directory is clean', async () => {
      const isClean = await isWorkingDirectoryClean();
      expect(isClean).toBe(true);
    });
  });
});
