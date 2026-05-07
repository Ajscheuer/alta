import * as vscode from 'vscode';
import { runCommand } from './terminal';

function getWorkspaceRoot(): vscode.Uri {
  const root = vscode.workspace.workspaceFolders?.[0]?.uri;
  if (!root) {
    throw new Error('No workspace folder is open.');
  }
  return root;
}

export async function readWorkspaceFile(relativePath: string): Promise<string> {
  const fileUri = vscode.Uri.joinPath(getWorkspaceRoot(), relativePath);
  const data = await vscode.workspace.fs.readFile(fileUri);
  return Buffer.from(data).toString('utf8');
}

export async function writeWorkspaceFile(relativePath: string, content: string): Promise<void> {
  const fileUri = vscode.Uri.joinPath(getWorkspaceRoot(), relativePath);
  const parent = vscode.Uri.joinPath(getWorkspaceRoot(), relativePath.split('/').slice(0, -1).join('/'));
  if (relativePath.includes('/')) {
    await vscode.workspace.fs.createDirectory(parent);
  }
  await vscode.workspace.fs.writeFile(fileUri, Buffer.from(content, 'utf8'));
}

export async function workspaceFileExists(relativePath: string): Promise<boolean> {
  const fileUri = vscode.Uri.joinPath(getWorkspaceRoot(), relativePath);
  try {
    await vscode.workspace.fs.stat(fileUri);
    return true;
  } catch {
    return false;
  }
}

export async function findWorkspaceFiles(globPattern: string): Promise<vscode.Uri[]> {
  return vscode.workspace.findFiles(globPattern);
}

export async function getGitDiff(): Promise<string> {
  const staged = await runCommand('git diff --staged');
  if (staged.exitCode === 0 && staged.stdout.trim().length > 0) {
    return staged.stdout;
  }

  const unstaged = await runCommand('git diff');
  if (unstaged.exitCode !== 0) {
    return `${unstaged.stdout}\n${unstaged.stderr}`.trim();
  }

  return unstaged.stdout;
}
