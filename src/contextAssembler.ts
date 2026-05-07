import * as vscode from 'vscode';
import { AltaConfig, TaskSummary } from './models';

function getWorkspaceRoot(): vscode.Uri {
  const root = vscode.workspace.workspaceFolders?.[0]?.uri;
  if (!root) {
    throw new Error('No workspace folder is open.');
  }
  return root;
}

function stripFrontmatter(content: string): string {
  const match = content.match(/^---\n[\s\S]*?\n---\n?/);
  if (!match) {
    return content;
  }
  return content.slice(match[0].length);
}

function extractApplyTo(content: string): string[] {
  const frontmatter = content.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!frontmatter) {
    return [];
  }

  const block = frontmatter[1];
  const applyToLine = block.match(/^applyTo:\s*(.+)$/m);
  if (!applyToLine) {
    return [];
  }

  const raw = applyToLine[1].trim();
  if (raw.startsWith('[') && raw.endsWith(']')) {
    return raw
      .slice(1, -1)
      .split(',')
      .map(s => s.trim().replace(/^['"]|['"]$/g, ''))
      .filter(Boolean);
  }

  return raw
    .split(',')
    .map(s => s.trim().replace(/^['"]|['"]$/g, ''))
    .filter(Boolean);
}

function globToRegExp(glob: string): RegExp {
  const normalized = glob.replace(/\\/g, '/');
  const escaped = normalized.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  const withGlobstars = escaped.replace(/\*\*/g, '::DOUBLESTAR::');
  const withStars = withGlobstars.replace(/\*/g, '[^/]*');
  const finalPattern = withStars.replace(/::DOUBLESTAR::/g, '.*');
  return new RegExp(`^${finalPattern}$`);
}

function matchesAnyGlob(filePath: string, globs: string[]): boolean {
  const normalized = filePath.replace(/\\/g, '/');
  return globs.some(g => globToRegExp(g).test(normalized));
}

export class ContextAssembler {
  private readonly config: AltaConfig;
  private baselineCache: string | null = null;
  private stagePromptCache = new Map<string, string>();
  private instructionCache: Array<{ content: string; applyTo: string[] }> | null = null;
  private lessonsCache: string | null = null;

  constructor(config: AltaConfig) {
    this.config = config;
  }

  async getBaselineContext(): Promise<string> {
    if (this.baselineCache !== null) {
      return this.baselineCache;
    }

    const uri = vscode.Uri.joinPath(getWorkspaceRoot(), '.github', 'copilot-instructions.md');
    try {
      const bytes = await vscode.workspace.fs.readFile(uri);
      this.baselineCache = Buffer.from(bytes).toString('utf8');
    } catch {
      this.baselineCache = '';
    }

    return this.baselineCache;
  }

  async getStagePrompt(stageName: string): Promise<string> {
    if (this.stagePromptCache.has(stageName)) {
      return this.stagePromptCache.get(stageName) ?? '';
    }

    const stage = this.config.stages[stageName];
    if (!stage) {
      return '';
    }

    const uri = vscode.Uri.joinPath(getWorkspaceRoot(), ...stage.promptFile.split('/'));
    const bytes = await vscode.workspace.fs.readFile(uri);
    const content = Buffer.from(bytes).toString('utf8');
    this.stagePromptCache.set(stageName, content);
    return content;
  }

  async getInstructionsForFiles(filePaths: string[]): Promise<string> {
    if (!this.instructionCache) {
      const instructionUris = await vscode.workspace.findFiles('.github/instructions/*.instructions.md');
      this.instructionCache = [];

      for (const uri of instructionUris) {
        const bytes = await vscode.workspace.fs.readFile(uri);
        const content = Buffer.from(bytes).toString('utf8');
        this.instructionCache.push({
          content: stripFrontmatter(content),
          applyTo: extractApplyTo(content)
        });
      }
    }

    const collected: string[] = [];
    for (const instruction of this.instructionCache) {
      if (instruction.applyTo.length === 0) {
        collected.push(instruction.content);
        continue;
      }

      if (filePaths.some(file => matchesAnyGlob(file, instruction.applyTo))) {
        collected.push(instruction.content);
      }
    }

    return collected.join('\n\n');
  }

  async getLessonsLearned(): Promise<string> {
    if (this.lessonsCache !== null) {
      return this.lessonsCache;
    }

    const lessonsUri = vscode.Uri.joinPath(getWorkspaceRoot(), '.alta', 'lessons.md');
    try {
      const bytes = await vscode.workspace.fs.readFile(lessonsUri);
      this.lessonsCache = Buffer.from(bytes).toString('utf8');
    } catch {
      this.lessonsCache = '';
    }

    return this.lessonsCache;
  }

  async getPriorTaskSummaries(storyId: string): Promise<TaskSummary[]> {
    const pattern = `.alta/context/${storyId}/task-*.json`;
    const files = await vscode.workspace.findFiles(pattern);
    const summaries: TaskSummary[] = [];

    for (const file of files) {
      try {
        const bytes = await vscode.workspace.fs.readFile(file);
        const parsed = JSON.parse(Buffer.from(bytes).toString('utf8')) as TaskSummary;
        summaries.push(parsed);
      } catch {
        continue;
      }
    }

    return summaries;
  }

  async writeTaskSummary(storyId: string, summary: TaskSummary): Promise<void> {
    const root = getWorkspaceRoot();
    const dir = vscode.Uri.joinPath(root, '.alta', 'context', storyId);
    await vscode.workspace.fs.createDirectory(dir);

    const file = vscode.Uri.joinPath(dir, `task-${summary.taskId}.json`);
    await vscode.workspace.fs.writeFile(file, Buffer.from(JSON.stringify(summary, null, 2), 'utf8'));
  }

  async buildStageContext(stageName: string, storyId: string, relevantFiles?: string[]): Promise<string> {
    const baseline = await this.getBaselineContext();
    const stagePrompt = await this.getStagePrompt(stageName);
    const instructions = await this.getInstructionsForFiles(relevantFiles ?? []);
    const lessons = await this.getLessonsLearned();
    const summaries = await this.getPriorTaskSummaries(storyId);

    const summaryText = summaries.length === 0
      ? 'No prior task summaries found.'
      : summaries.map(s => JSON.stringify(s)).join('\n');

    return [
      '# Baseline Context',
      baseline || '(none)',
      '# Stage Prompt',
      stagePrompt || '(none)',
      '# Matched Domain Instructions',
      instructions || '(none)',
      '# Lessons Learned',
      lessons || '(none)',
      '# Prior Task Summaries',
      summaryText
    ].join('\n\n');
  }
}
