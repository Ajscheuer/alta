import * as vscode from 'vscode';
import { McpCallLog } from '../models';

function splitToolName(toolName: string): { server: string; tool: string } {
  const parts = toolName.split('.');
  if (parts.length >= 2) {
    return { server: parts[0], tool: parts.slice(1).join('.') };
  }
  return { server: 'unknown', tool: toolName };
}

export async function invokeMcpTool(
  toolName: string,
  input: Record<string, unknown>,
  token: vscode.CancellationToken,
  toolInvocationToken?: vscode.ChatParticipantToolToken
): Promise<{ result: unknown; mcpLog: McpCallLog }> {
  const call = async () => {
    const started = Date.now();
    const result = await (vscode.lm as unknown as {
      invokeTool: (
        name: string,
        options: { input: Record<string, unknown>; toolInvocationToken?: vscode.ChatParticipantToolToken },
        cancellationToken: vscode.CancellationToken
      ) => Promise<unknown>;
    }).invokeTool(toolName, { input, toolInvocationToken }, token);
    const durationMs = Date.now() - started;
    const parsed = splitToolName(toolName);

    const mcpLog: McpCallLog = {
      server: parsed.server,
      tool: parsed.tool,
      args: input,
      durationMs
    };

    return { result, mcpLog };
  };

  try {
    return await call();
  } catch (firstError) {
    try {
      return await call();
    } catch (secondError) {
      const firstMessage = firstError instanceof Error ? firstError.message : String(firstError);
      const secondMessage = secondError instanceof Error ? secondError.message : String(secondError);
      throw new Error(`MCP tool invocation failed for ${toolName} after retry. First error: ${firstMessage}. Second error: ${secondMessage}`);
    }
  }
}
