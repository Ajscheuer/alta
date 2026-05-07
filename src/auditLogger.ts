import * as vscode from 'vscode';
import { StageAuditEntry } from './models';

interface StageEntryWithMeta {
  taskId: string;
  stageFile: string;
  entry: StageAuditEntry;
}

export class AuditLogger {
  private readonly storageUri: vscode.Uri;

  constructor(storageUri: vscode.Uri) {
    this.storageUri = storageUri;
  }

  async logStage(storyId: string, taskId: string, entry: StageAuditEntry): Promise<void> {
    const safeTaskId = taskId || 'unknown-task';
    const taskDir = vscode.Uri.joinPath(this.storageUri, storyId, safeTaskId);
    await vscode.workspace.fs.createDirectory(taskDir);

    let fileName = `${entry.stage}.json`;
    if (entry.retryAttempt > 0) {
      fileName = `${entry.stage}-retry-${entry.retryAttempt}.json`;
    }

    const fileUri = vscode.Uri.joinPath(taskDir, fileName);
    await vscode.workspace.fs.writeFile(fileUri, Buffer.from(JSON.stringify(entry, null, 2), 'utf8'));
  }

  async getTaskAudit(storyId: string, taskId: string): Promise<StageAuditEntry[]> {
    const dir = vscode.Uri.joinPath(this.storageUri, storyId, taskId);
    let entries = await this.readStageEntriesFromDir(dir);
    entries = entries.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
    return entries;
  }

  async getStoryAudit(storyId: string): Promise<Record<string, StageAuditEntry[]>> {
    const storyDir = vscode.Uri.joinPath(this.storageUri, storyId);
    const result: Record<string, StageAuditEntry[]> = {};

    let children: [string, vscode.FileType][] = [];
    try {
      children = await vscode.workspace.fs.readDirectory(storyDir);
    } catch {
      return result;
    }

    for (const [name, type] of children) {
      if (type !== vscode.FileType.Directory) {
        continue;
      }
      result[name] = await this.getTaskAudit(storyId, name);
    }

    return result;
  }

  async getAllStories(): Promise<string[]> {
    let children: [string, vscode.FileType][] = [];
    try {
      children = await vscode.workspace.fs.readDirectory(this.storageUri);
    } catch {
      return [];
    }

    return children.filter(([, type]) => type === vscode.FileType.Directory).map(([name]) => name);
  }

  async getFullAuditData(): Promise<Record<string, Record<string, StageAuditEntry[]>>> {
    const stories = await this.getAllStories();
    const all: Record<string, Record<string, StageAuditEntry[]>> = {};

    for (const storyId of stories) {
      all[storyId] = await this.getStoryAudit(storyId);
    }

    return all;
  }

  private async readStageEntriesFromDir(taskDir: vscode.Uri): Promise<StageAuditEntry[]> {
    let files: [string, vscode.FileType][] = [];
    try {
      files = await vscode.workspace.fs.readDirectory(taskDir);
    } catch {
      return [];
    }

    const entries: StageEntryWithMeta[] = [];
    for (const [name, type] of files) {
      if (type !== vscode.FileType.File || !name.endsWith('.json')) {
        continue;
      }

      try {
        const fileUri = vscode.Uri.joinPath(taskDir, name);
        const bytes = await vscode.workspace.fs.readFile(fileUri);
        const parsed = JSON.parse(Buffer.from(bytes).toString('utf8')) as StageAuditEntry;
        entries.push({ taskId: taskDir.path.split('/').pop() ?? 'unknown', stageFile: name, entry: parsed });
      } catch {
        continue;
      }
    }

    return entries.map(e => e.entry);
  }
}
