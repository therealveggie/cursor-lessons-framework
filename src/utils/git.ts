import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

export interface GitError extends Error {
  command: string;
  stdout: string;
  stderr: string;
  code?: number;
}

/**
 * Execute a git command and return output
 */
export async function execCommand(cmd: string, cwd?: string): Promise<string> {
  try {
    const { stdout, stderr } = await execAsync(cmd, {
      cwd: cwd || process.cwd(),
      maxBuffer: 10 * 1024 * 1024, // 10MB buffer
    });

    if (stderr && !stderr.includes('Switched to')) {
      // Some git commands write to stderr even on success
      console.warn(`Git stderr: ${stderr}`);
    }

    return stdout.trim();
  } catch (error: any) {
    const gitError = new Error(
      `Git command failed: ${cmd}\n${error.message}`
    ) as GitError;
    gitError.command = cmd;
    gitError.stdout = error.stdout || '';
    gitError.stderr = error.stderr || '';
    gitError.code = error.code;
    throw gitError;
  }
}

/**
 * Get current branch name
 */
export async function getCurrentBranch(cwd?: string): Promise<string> {
  return execCommand('git rev-parse --abbrev-ref HEAD', cwd);
}

/**
 * Check if working directory is clean
 */
export async function isWorkingDirectoryClean(cwd?: string): Promise<boolean> {
  const output = await execCommand('git status --porcelain', cwd);
  return output.length === 0;
}

/**
 * Create and checkout a new branch
 */
export async function createBranch(branchName: string, cwd?: string): Promise<void> {
  try {
    // First check if branch already exists
    try {
      await execCommand(`git rev-parse --verify ${branchName}`, cwd);
      // Branch exists, just checkout
      await execCommand(`git checkout ${branchName}`, cwd);
      console.log(`Checked out existing branch: ${branchName}`);
    } catch {
      // Branch doesn't exist, create it
      await execCommand(`git checkout -b ${branchName}`, cwd);
      console.log(`Created and checked out new branch: ${branchName}`);
    }
  } catch (error) {
    throw new Error(`Failed to create/checkout branch ${branchName}: ${error}`);
  }
}

/**
 * Stage and commit changes
 */
export async function commitChanges(
  message: string,
  files: string[],
  cwd?: string
): Promise<void> {
  try {
    // Stage files
    for (const file of files) {
      await execCommand(`git add "${file}"`, cwd);
    }

    // Check if there are changes to commit
    const status = await execCommand('git status --porcelain', cwd);
    if (!status) {
      console.log('No changes to commit');
      return;
    }

    // Commit with message
    // Escape double quotes in message
    const escapedMessage = message.replace(/"/g, '\\"');
    await execCommand(`git commit -m "${escapedMessage}"`, cwd);
    console.log(`Committed changes: ${files.length} file(s)`);
  } catch (error) {
    throw new Error(`Failed to commit changes: ${error}`);
  }
}

/**
 * Push branch to remote
 */
export async function pushBranch(
  branchName: string,
  remote: string = 'origin',
  cwd?: string
): Promise<void> {
  try {
    await execCommand(`git push -u ${remote} ${branchName}`, cwd);
    console.log(`Pushed branch ${branchName} to ${remote}`);
  } catch (error) {
    throw new Error(`Failed to push branch ${branchName}: ${error}`);
  }
}

/**
 * Create a pull request using gh CLI
 */
export async function createPR(
  title: string,
  body: string,
  base: string = 'main',
  cwd?: string
): Promise<string> {
  try {
    // Check if gh CLI is available
    try {
      await execCommand('gh --version', cwd);
    } catch {
      throw new Error('gh CLI is not installed. Please install it from https://cli.github.com/');
    }

    // Create PR using gh CLI
    // Use heredoc for body to handle multi-line content
    const bodyEscaped = body.replace(/'/g, "'\\''"); // Escape single quotes for shell
    const cmd = `gh pr create --title "${title}" --body '${bodyEscaped}' --base ${base}`;

    const output = await execCommand(cmd, cwd);

    // Extract PR URL from output
    const urlMatch = output.match(/https:\/\/github\.com\/[^\s]+/);
    if (urlMatch) {
      console.log(`Created PR: ${urlMatch[0]}`);
      return urlMatch[0];
    }

    throw new Error('Failed to extract PR URL from gh output');
  } catch (error) {
    throw new Error(`Failed to create PR: ${error}`);
  }
}

/**
 * Rollback to original branch on error
 */
export async function rollbackOnError(
  originalBranch: string,
  newBranch: string,
  cwd?: string
): Promise<void> {
  try {
    console.log(`Rolling back to branch: ${originalBranch}`);

    // Checkout original branch
    await execCommand(`git checkout ${originalBranch}`, cwd);

    // Try to delete the new branch if it exists
    try {
      await execCommand(`git branch -D ${newBranch}`, cwd);
      console.log(`Deleted branch: ${newBranch}`);
    } catch {
      // Branch might not exist, ignore
    }

    console.log('Rollback complete');
  } catch (error) {
    console.error(`Failed to rollback: ${error}`);
    throw new Error(`Rollback failed: ${error}`);
  }
}

/**
 * Get remote repository URL
 */
export async function getRemoteUrl(remote: string = 'origin', cwd?: string): Promise<string> {
  return execCommand(`git remote get-url ${remote}`, cwd);
}

/**
 * Check if file exists in git
 */
export async function fileExistsInGit(filePath: string, cwd?: string): Promise<boolean> {
  try {
    await execCommand(`git ls-files --error-unmatch "${filePath}"`, cwd);
    return true;
  } catch {
    return false;
  }
}

/**
 * Get file status in git
 */
export async function getFileStatus(filePath: string, cwd?: string): Promise<string> {
  try {
    const output = await execCommand(`git status --porcelain "${filePath}"`, cwd);
    return output.trim();
  } catch {
    return '';
  }
}

/**
 * Delete file from git
 */
export async function deleteFile(filePath: string, cwd?: string): Promise<void> {
  try {
    await execCommand(`git rm "${filePath}"`, cwd);
    console.log(`Deleted file from git: ${filePath}`);
  } catch (error) {
    throw new Error(`Failed to delete file ${filePath}: ${error}`);
  }
}
