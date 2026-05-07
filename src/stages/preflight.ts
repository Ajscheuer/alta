import * as vscode from 'vscode';
import { AltaConfig, PipelineState, StageResult } from '../models';
import { ContextAssembler } from '../contextAssembler';
import { runCommand } from '../utils/terminal';

function toolExistsByServer(tools: unknown[], serverFragment: string): boolean {
  return tools.some(tool => {
    const asAny = tool as { name?: string; id?: string };
    const name = asAny.name ?? asAny.id ?? '';
    return String(name).toLowerCase().includes(serverFragment.toLowerCase());
  });
}

export async function run(
  _state: PipelineState,
  _stream: vscode.ChatResponseStream,
  _token: vscode.CancellationToken,
  _context: vscode.ExtensionContext,
  config: AltaConfig,
  _assembler: ContextAssembler
): Promise<StageResult> {
  const checks: Array<{ name: string; passed: boolean; detail: string }> = [];
  const tools = (((vscode.lm as unknown) as { tools?: unknown[] }).tools ?? []);

  const adoOk = toolExistsByServer(tools, 'ado-remote-mcp');
  checks.push({
    name: 'ADO MCP availability',
    passed: adoOk,
    detail: adoOk ? 'ado-remote-mcp tools found' : 'ado-remote-mcp tools missing'
  });

  const dataProductOk = toolExistsByServer(tools, 'allata-dataproduct-mcp');
  checks.push({
    name: 'Data product MCP availability',
    passed: dataProductOk,
    detail: dataProductOk ? 'allata-dataproduct-mcp tools found' : 'allata-dataproduct-mcp tools missing'
  });

  for (const stage of Object.values(config.stages)) {
    const uri = vscode.Uri.joinPath(vscode.workspace.workspaceFolders?.[0]?.uri ?? vscode.Uri.file('/'), ...stage.promptFile.split('/'));
    try {
      await vscode.workspace.fs.stat(uri);
      checks.push({ name: `Prompt file ${stage.promptFile}`, passed: true, detail: 'exists' });
    } catch {
      checks.push({ name: `Prompt file ${stage.promptFile}`, passed: false, detail: 'missing' });
    }
  }

  const baselineUri = vscode.Uri.joinPath(vscode.workspace.workspaceFolders?.[0]?.uri ?? vscode.Uri.file('/'), '.github', 'copilot-instructions.md');
  try {
    await vscode.workspace.fs.stat(baselineUri);
    checks.push({ name: 'Baseline instructions file', passed: true, detail: '.github/copilot-instructions.md exists' });
  } catch {
    checks.push({ name: 'Baseline instructions file', passed: false, detail: '.github/copilot-instructions.md missing' });
  }

  const gitStatus = await runCommand('git status --porcelain');
  const cleanWorkspace = gitStatus.exitCode === 0 && gitStatus.stdout.trim().length === 0;
  checks.push({
    name: 'Workspace clean',
    passed: cleanWorkspace,
    detail: cleanWorkspace ? 'No uncommitted changes' : 'Uncommitted changes detected'
  });

  const success = checks.every(c => c.passed);
  const output = checks
    .map(c => `- [${c.passed ? 'x' : ' '}] ${c.name}: ${c.detail}`)
    .join('\n');

  return {
    success,
    output,
    tokenUsage: { input: 0, output: 0 },
    mcpCalls: []
  };
}
