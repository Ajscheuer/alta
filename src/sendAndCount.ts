import * as vscode from 'vscode';

// NEVER call model.countTokens() on a LanguageModelChatMessage object directly.
// ALWAYS extract raw text first, then count on the string.

export async function countInputTokens(
  model: vscode.LanguageModelChat,
  messages: vscode.LanguageModelChatMessage[]
): Promise<number> {
  let total = 0;
  for (const msg of messages) {
    const rawText = msg.content
      .filter(part => part instanceof vscode.LanguageModelTextPart)
      .map(part => (part as vscode.LanguageModelTextPart).value)
      .join('');
    total += await model.countTokens(rawText);
  }
  return total;
}

export async function sendAndCount(
  model: vscode.LanguageModelChat,
  messages: vscode.LanguageModelChatMessage[],
  options: vscode.LanguageModelChatRequestOptions,
  stream: vscode.ChatResponseStream | null,
  token: vscode.CancellationToken
): Promise<{ inputTokens: number; outputTokens: number; responseText: string }> {
  const inputTokens = await countInputTokens(model, messages);
  const response = await model.sendRequest(messages, options, token);
  let fullOutput = '';
  for await (const chunk of response.text) {
    fullOutput += chunk;
    if (stream) {
      stream.markdown(chunk);
    }
  }
  const outputTokens = await model.countTokens(fullOutput);
  return { inputTokens, outputTokens, responseText: fullOutput };
}
