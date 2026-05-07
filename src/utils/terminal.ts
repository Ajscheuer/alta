import { exec } from 'child_process';
import * as vscode from 'vscode';

export async function runCommand(command: string, cwd?: string): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  const effectiveCwd = cwd ?? workspaceRoot;

  return await new Promise(resolve => {
    exec(
      command,
      {
        cwd: effectiveCwd,
        timeout: 120_000,
        maxBuffer: 10 * 1024 * 1024
      },
      (error, stdout, stderr) => {
        if (!error) {
          resolve({ exitCode: 0, stdout: stdout ?? '', stderr: stderr ?? '' });
          return;
        }

        const code = (error as NodeJS.ErrnoException).code;
        const exitCode = typeof code === 'number' ? code : 1;

        resolve({ exitCode, stdout: stdout ?? '', stderr: stderr ?? '' });
      }
    );
  });
}
