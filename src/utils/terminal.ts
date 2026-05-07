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

        // For process exit errors, the exit code is on error.code as a number.
        // For Node-level errors (ENOENT, timeout, etc.), error.code is a string.
        // Fall back to error.status (used by some Node versions) or default to 1.
        let exitCode = 1;
        if (typeof (error as any).code === 'number') {
          exitCode = (error as any).code;
        } else if (typeof (error as any).status === 'number') {
          exitCode = (error as any).status;
        }

        resolve({ exitCode, stdout: stdout ?? '', stderr: stderr ?? '' });
      }
    );
  });
}
