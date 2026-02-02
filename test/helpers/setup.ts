import { beforeEach, afterEach } from 'vitest';
import fs from 'fs/promises';
import path from 'path';

// Global test setup
beforeEach(async () => {
  // Reset any state before each test
});

afterEach(async () => {
  // Cleanup after each test
});

// Helper to create temporary test directory
export async function createTempTestDir(name: string): Promise<string> {
  const tmpDir = path.join(process.cwd(), 'test', 'tmp', name, Date.now().toString());
  await fs.mkdir(tmpDir, { recursive: true });
  return tmpDir;
}

// Helper to cleanup temporary test directory
export async function cleanupTempTestDir(dir: string): Promise<void> {
  try {
    await fs.rm(dir, { recursive: true, force: true });
  } catch (error) {
    console.error(`Error cleaning up ${dir}:`, error);
  }
}

// Helper to copy fixtures to temp directory
export async function copyFixturesToTemp(fixtureDir: string, tempDir: string): Promise<void> {
  const fixturesPath = path.join(process.cwd(), 'test', 'fixtures', fixtureDir);
  await copyDirectory(fixturesPath, tempDir);
}

async function copyDirectory(src: string, dest: string): Promise<void> {
  await fs.mkdir(dest, { recursive: true });
  const entries = await fs.readdir(src, { withFileTypes: true });

  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);

    if (entry.isDirectory()) {
      await copyDirectory(srcPath, destPath);
    } else {
      await fs.copyFile(srcPath, destPath);
    }
  }
}

// Helper to read fixture file
export async function readFixture(relativePath: string): Promise<string> {
  const fixturePath = path.join(process.cwd(), 'test', 'fixtures', relativePath);
  return await fs.readFile(fixturePath, 'utf-8');
}

// Helper to create test lesson file
export async function createTestLesson(
  dir: string,
  filename: string,
  content: string
): Promise<string> {
  const filePath = path.join(dir, filename);
  await fs.writeFile(filePath, content);
  return filePath;
}
