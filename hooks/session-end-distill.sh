#!/bin/bash
# Session-end distillation hook for Claude Code
# Receives JSON on stdin with { session_id, transcript_path, cwd, reason }
# Reads the transcript, calls claude -p to distill lessons, writes markdown observations.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVER_DIR="$(dirname "$SCRIPT_DIR")"
BASE_DIR="${LESSONS_BASE_DIR:-$HOME/scale-cursor-lessons}"
OBSERVATIONS_DIR="$BASE_DIR/observations"
MONTH_DIR="$OBSERVATIONS_DIR/$(date +%Y-%m)"

# Read hook input from stdin
INPUT=$(cat)

# Extract transcript path
TRANSCRIPT_PATH=$(echo "$INPUT" | python3 -c "import sys,json; print(json.load(sys.stdin).get('transcript_path',''))" 2>/dev/null || echo "")

if [ -z "$TRANSCRIPT_PATH" ] || [ ! -f "$TRANSCRIPT_PATH" ]; then
  exit 0
fi

# Extract a summary from the transcript (last N lines of user/assistant messages)
# Keep it under ~3000 chars to stay within a reasonable prompt size
SUMMARY=$(python3 -c "
import json, sys

transcript_path = '$TRANSCRIPT_PATH'
messages = []
try:
    with open(transcript_path) as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            try:
                msg = json.loads(line)
                role = msg.get('role', '')
                if role in ('user', 'assistant'):
                    content = msg.get('content', '')
                    if isinstance(content, list):
                        content = ' '.join(c.get('text', '') for c in content if isinstance(c, dict))
                    if content:
                        messages.append(f'{role}: {content[:500]}')
            except json.JSONDecodeError:
                continue
except Exception:
    pass

# Take last 20 messages, truncate to ~3000 chars total
recent = messages[-20:]
text = '\n'.join(recent)
if len(text) > 3000:
    text = text[-3000:]
print(text)
" 2>/dev/null || echo "")

# Skip if summary is too short (trivial session)
if [ ${#SUMMARY} -lt 200 ]; then
  exit 0
fi

# Create the distillation prompt
PROMPT="You are a knowledge distiller. Given the following Claude Code session transcript excerpt, identify 0-3 durable lessons worth remembering for future sessions.

Rules:
- A lesson must be useful in a FUTURE session, not just this one
- Skip ephemeral facts (file paths read, commands run, etc.)
- Focus on: bugs fixed (root cause + solution), patterns discovered, architecture decisions, gotchas
- If the session was trivial (just reading files, simple questions), return zero lessons
- Write each lesson as narrative prose with sections: Problem, What We Learned, Context
- Write in team voice ('we discovered...', 'you will need to...')

Output ONLY valid JSON (no markdown fences) with this schema:
{
  \"lessons\": [
    {
      \"id\": \"kebab-case-id\",
      \"title\": \"Human-Readable Title\",
      \"content\": \"## Problem\n\nDescription...\n\n## What We Learned\n\nInsight...\n\n## Context\n\n- Files: ...\n- Related: ...\",
      \"tags\": { \"component\": [\"...\"], \"technology\": [\"...\"], \"type\": \"...\" },
      \"relevance\": \"high|medium|low\"
    }
  ]
}

If no lessons are worth capturing, return: {\"lessons\": []}

Session transcript:
$SUMMARY"

# Call claude in pipe mode for distillation
RESULT=$(echo "$PROMPT" | claude -p 2>/dev/null || echo '{"lessons":[]}')

# Pass to Node.js processor
mkdir -p "$MONTH_DIR"
echo "$RESULT" | node "$SERVER_DIR/build/hooks/process-distillation.js" "$BASE_DIR" "$MONTH_DIR"
