import { Lesson } from '../types.js';

export interface ReviewResult {
  warnings: string[];
  detectedIssues: DetectedIssue[];
}

export interface DetectedIssue {
  type: 'personal-reference' | 'hardcoded-path' | 'credential' | 'machine-specific' | 'temporary-hack';
  severity: 'high' | 'medium' | 'low';
  match: string;
  line?: number;
  suggestion?: string;
}

/**
 * Pattern-based content detection for lessons before sharing.
 * Claude Code performs the actual content review and cleaning.
 */

/**
 * Detects personal references in content.
 *
 * @param content - Lesson content to check
 * @returns Array of detected issues
 */
export function detectPersonalReferences(content: string): DetectedIssue[] {
  const patterns = [
    { pattern: /\b(my|I|I'm|I've|I'd|I'll)\s+(machine|computer|laptop|setup|environment|local|dev|test|experiment)/gi, severity: 'high' as const, suggestion: 'Use generic terms like "the machine" or "your setup"' },
    { pattern: /\bI (found|discovered|noticed|tested|tried|think|believe|assume)/gi, severity: 'medium' as const, suggestion: 'Use passive voice or "you can" instead' },
    { pattern: /\b(my|personal)\s+(project|repo|code|script|tool)/gi, severity: 'medium' as const, suggestion: 'Remove personal qualifiers' },
    { pattern: /\bjust for me\b/gi, severity: 'high' as const, suggestion: 'Reconsider if this should be shared' },
  ];

  return detectPatterns(content, patterns, 'personal-reference');
}

/**
 * Detects hardcoded paths in content.
 *
 * @param content - Lesson content to check
 * @returns Array of detected issues
 */
export function detectHardcodedPaths(content: string): DetectedIssue[] {
  const patterns = [
    { pattern: /\/Users\/[^\/\s]+/g, severity: 'high' as const, suggestion: 'Replace with ~/username or generic path' },
    { pattern: /C:\\Users\\[^\\]+/g, severity: 'high' as const, suggestion: 'Replace with C:\\Users\\username or generic path' },
    { pattern: /\/home\/[^\/\s]+/g, severity: 'high' as const, suggestion: 'Replace with /home/username or generic path' },
    { pattern: /\/mnt\/[^\/\s]+/g, severity: 'medium' as const, suggestion: 'Use relative paths if possible' },
  ];

  return detectPatterns(content, patterns, 'hardcoded-path');
}

/**
 * Detects potential credentials and secrets in content.
 *
 * @param content - Lesson content to check
 * @returns Array of detected issues
 */
export function detectCredentials(content: string): DetectedIssue[] {
  const patterns = [
    { pattern: /api[_-]?key\s*[:=]\s*['"][^'"]+['"]/gi, severity: 'high' as const, suggestion: 'Replace with placeholder like "YOUR_API_KEY"' },
    { pattern: /token\s*[:=]\s*['"][^'"]+['"]/gi, severity: 'high' as const, suggestion: 'Replace with placeholder like "YOUR_TOKEN"' },
    { pattern: /password\s*[:=]\s*['"][^'"]+['"]/gi, severity: 'high' as const, suggestion: 'Replace with placeholder like "YOUR_PASSWORD"' },
    { pattern: /secret\s*[:=]\s*['"][^'"]+['"]/gi, severity: 'high' as const, suggestion: 'Replace with placeholder like "YOUR_SECRET"' },
    { pattern: /sk-[a-zA-Z0-9]{32,}/g, severity: 'high' as const, suggestion: 'Remove OpenAI-style API key' },
    { pattern: /gho_[a-zA-Z0-9]{36}/g, severity: 'high' as const, suggestion: 'Remove GitHub token' },
    { pattern: /ghp_[a-zA-Z0-9]{36}/g, severity: 'high' as const, suggestion: 'Remove GitHub personal access token' },
    { pattern: /AKIA[0-9A-Z]{16}/g, severity: 'high' as const, suggestion: 'Remove AWS access key' },
  ];

  return detectPatterns(content, patterns, 'credential');
}

/**
 * Detects machine-specific configurations.
 *
 * @param content - Lesson content to check
 * @returns Array of detected issues
 */
export function detectMachineSpecificConfig(content: string): DetectedIssue[] {
  const patterns = [
    // Specific local IPs (but not common ones like localhost, 127.0.0.1)
    { pattern: /\b192\.168\.\d{1,3}\.\d{1,3}\b/g, severity: 'medium' as const, suggestion: 'Replace with generic IP or localhost' },
    { pattern: /\b10\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/g, severity: 'medium' as const, suggestion: 'Replace with generic IP or localhost' },
    { pattern: /\b172\.(1[6-9]|2[0-9]|3[0-1])\.\d{1,3}\.\d{1,3}\b/g, severity: 'medium' as const, suggestion: 'Replace with generic IP or localhost' },

    // Non-standard ports (excluding common ones)
    { pattern: /:\d{4,5}(?!\d)(?<!:3000|:8080|:5432|:27017|:6379|:9000|:4200)/g, severity: 'low' as const, suggestion: 'Consider if this port is specific to your setup' },

    // Hostnames that look like personal machines
    { pattern: /\b[a-z]+-macbook\b/gi, severity: 'medium' as const, suggestion: 'Replace with generic hostname' },
    { pattern: /\b[a-z]+-laptop\b/gi, severity: 'medium' as const, suggestion: 'Replace with generic hostname' },
  ];

  return detectPatterns(content, patterns, 'machine-specific');
}

/**
 * Detects temporary hacks or TODOs that shouldn't be shared.
 *
 * @param content - Lesson content to check
 * @returns Array of detected issues
 */
export function detectTemporaryHacks(content: string): DetectedIssue[] {
  const patterns = [
    { pattern: /\b(HACK|FIXME|XXX)\b(?!\s*:?\s*\w+\s+(should|can|could|must))/g, severity: 'medium' as const, suggestion: 'Remove or convert to instructional note' },
    { pattern: /\bquick\s+(fix|hack|workaround)\b/gi, severity: 'medium' as const, suggestion: 'Consider if this is ready to share' },
    { pattern: /\btemporary\s+(fix|solution|workaround)\b/gi, severity: 'medium' as const, suggestion: 'Update to permanent solution or mark clearly' },
    { pattern: /\bdon'?t\s+use\s+in\s+production\b/gi, severity: 'high' as const, suggestion: 'Reconsider if this should be shared' },
  ];

  return detectPatterns(content, patterns, 'temporary-hack');
}

/**
 * Performs comprehensive content review using all detection methods.
 * Returns warnings and detected issues for Claude Code to review.
 *
 * @param lesson - Lesson to review
 * @returns Review result with warnings and detected issues
 */
export function reviewForSharing(lesson: Lesson): ReviewResult {
  const allIssues: DetectedIssue[] = [];

  // Run all detection methods
  allIssues.push(...detectPersonalReferences(lesson.content));
  allIssues.push(...detectHardcodedPaths(lesson.content));
  allIssues.push(...detectCredentials(lesson.content));
  allIssues.push(...detectMachineSpecificConfig(lesson.content));
  allIssues.push(...detectTemporaryHacks(lesson.content));

  // Also check title and tags for issues
  const titleIssues = detectPatterns(
    lesson.title,
    [{ pattern: /\b(my|I|personal)\b/gi, severity: 'medium' as const, suggestion: 'Remove from title' }],
    'personal-reference'
  );
  allIssues.push(...titleIssues);

  // Generate warnings summary
  const warnings: string[] = [];

  const highSeverityCount = allIssues.filter(i => i.severity === 'high').length;
  const mediumSeverityCount = allIssues.filter(i => i.severity === 'medium').length;
  const lowSeverityCount = allIssues.filter(i => i.severity === 'low').length;

  if (highSeverityCount > 0) {
    warnings.push(`Found ${highSeverityCount} high-severity issue(s) that must be addressed before sharing`);
  }
  if (mediumSeverityCount > 0) {
    warnings.push(`Found ${mediumSeverityCount} medium-severity issue(s) that should be reviewed`);
  }
  if (lowSeverityCount > 0) {
    warnings.push(`Found ${lowSeverityCount} low-severity issue(s) for consideration`);
  }

  if (allIssues.length === 0) {
    warnings.push('No obvious issues detected. Content appears ready for sharing.');
  }

  // Group issues by type for summary
  const issuesByType = allIssues.reduce((acc, issue) => {
    if (!acc[issue.type]) acc[issue.type] = 0;
    acc[issue.type]++;
    return acc;
  }, {} as Record<string, number>);

  if (Object.keys(issuesByType).length > 0) {
    const typeSummary = Object.entries(issuesByType)
      .map(([type, count]) => `${count} ${type.replace(/-/g, ' ')}`)
      .join(', ');
    warnings.push(`Issue breakdown: ${typeSummary}`);
  }

  return {
    warnings,
    detectedIssues: allIssues,
  };
}

/**
 * Formats review result as human-readable markdown.
 *
 * @param result - Review result
 * @returns Formatted markdown string
 */
export function formatReviewResult(result: ReviewResult): string {
  const lines: string[] = [];

  lines.push('# Content Review Results\n');

  // Warnings section
  if (result.warnings.length > 0) {
    lines.push('## Summary\n');
    result.warnings.forEach(warning => {
      lines.push(`- ${warning}`);
    });
    lines.push('');
  }

  // Detected issues section
  if (result.detectedIssues.length > 0) {
    lines.push('## Detected Issues\n');

    // Group by severity
    const bySeverity = {
      high: result.detectedIssues.filter(i => i.severity === 'high'),
      medium: result.detectedIssues.filter(i => i.severity === 'medium'),
      low: result.detectedIssues.filter(i => i.severity === 'low'),
    };

    for (const [severity, issues] of Object.entries(bySeverity)) {
      if (issues.length === 0) continue;

      lines.push(`### ${severity.toUpperCase()} Severity (${issues.length})\n`);

      issues.forEach((issue, idx) => {
        lines.push(`${idx + 1}. **${issue.type.replace(/-/g, ' ')}**`);
        lines.push(`   - Match: \`${issue.match}\``);
        if (issue.line) {
          lines.push(`   - Line: ${issue.line}`);
        }
        if (issue.suggestion) {
          lines.push(`   - Suggestion: ${issue.suggestion}`);
        }
        lines.push('');
      });
    }
  }

  return lines.join('\n');
}

// Helper function to detect patterns and create issues
function detectPatterns(
  content: string,
  patterns: Array<{ pattern: RegExp; severity: 'high' | 'medium' | 'low'; suggestion?: string }>,
  type: DetectedIssue['type']
): DetectedIssue[] {
  const issues: DetectedIssue[] = [];
  const lines = content.split('\n');

  patterns.forEach(({ pattern, severity, suggestion }) => {
    // Reset regex state
    pattern.lastIndex = 0;

    // Check each line
    lines.forEach((line, lineNumber) => {
      let match;
      const linePattern = new RegExp(pattern.source, pattern.flags);

      while ((match = linePattern.exec(line)) !== null) {
        issues.push({
          type,
          severity,
          match: match[0],
          line: lineNumber + 1,
          suggestion,
        });
      }
    });
  });

  return issues;
}
