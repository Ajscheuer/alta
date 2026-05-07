import * as vscode from 'vscode';
import { AltaConfig, StageConfig } from './models';

export interface StartupContextCache {
  baseline: string;
  prompts: Record<string, string>;
  instructions: Array<{ path: string; content: string }>;
  lessons: string;
  missingPromptFiles: string[];
  availableModelFamilies: string[];
}

const defaultConfig: AltaConfig = {
  projectName: 'unnamed-project',
  stages: {
    planningGate: {
      model: 'claude-3.5-sonnet',
      fallbackModel: 'gpt-4o',
      maxRetries: 5,
      judgeThreshold: 90,
      promptFile: '.github/prompts/planning-gate.prompt.md'
    },
    implementation: {
      model: 'claude-3.5-sonnet',
      fallbackModel: 'gpt-4o',
      maxRetries: 5,
      judgeThreshold: 0,
      selfFixAttempts: 3,
      promptFile: '.github/prompts/implementation.prompt.md'
    },
    judgeReview: {
      model: 'gpt-4o',
      maxRetries: 0,
      judgeThreshold: 90,
      promptFile: '.github/prompts/judge.prompt.md'
    },
    intake: {
      model: 'gpt-4o-mini',
      fallbackModel: 'gpt-4o',
      maxRetries: 0,
      judgeThreshold: 0,
      promptFile: '.github/prompts/intake.prompt.md'
    },
    taskSelection: {
      model: 'gpt-4o-mini',
      fallbackModel: 'gpt-4o',
      maxRetries: 0,
      judgeThreshold: 0,
      promptFile: '.github/prompts/task-selection.prompt.md'
    },
    branchSetup: {
      model: 'gpt-4o-mini',
      fallbackModel: 'gpt-4o',
      maxRetries: 0,
      judgeThreshold: 0,
      promptFile: '.github/prompts/branch-setup.prompt.md'
    },
    prPrep: {
      model: 'gpt-4o-mini',
      fallbackModel: 'gpt-4o',
      maxRetries: 0,
      judgeThreshold: 0,
      promptFile: '.github/prompts/pr-prep.prompt.md'
    }
  },
  agents: [],
  branchPattern: 'task/{workItemId}-{slug}',
  verification: {
    commands: ['dotnet build', 'dotnet test', 'dotnet format --verify-no-changes'],
    mustPassBeforeJudge: true
  }
};

let startupCache: StartupContextCache = {
  baseline: '',
  prompts: {},
  instructions: [],
  lessons: '',
  missingPromptFiles: [],
  availableModelFamilies: []
};

export function getStartupCache(): StartupContextCache {
  return startupCache;
}

function mergeStageConfig(base: StageConfig, override?: Partial<StageConfig>): StageConfig {
  return {
    model: override?.model ?? base.model,
    fallbackModel: override?.fallbackModel ?? base.fallbackModel,
    maxRetries: override?.maxRetries ?? base.maxRetries,
    judgeThreshold: override?.judgeThreshold ?? base.judgeThreshold,
    promptFile: override?.promptFile ?? base.promptFile,
    selfFixAttempts: override?.selfFixAttempts ?? base.selfFixAttempts
  };
}

function getWorkspaceRoot(): vscode.Uri {
  const root = vscode.workspace.workspaceFolders?.[0]?.uri;
  if (!root) {
    throw new Error('No workspace folder is open. Alta requires an open workspace.');
  }
  return root;
}

async function readIfExists(uri: vscode.Uri): Promise<string> {
  try {
    const bytes = await vscode.workspace.fs.readFile(uri);
    return Buffer.from(bytes).toString('utf8');
  } catch {
    return '';
  }
}

export async function loadConfig(output: vscode.OutputChannel): Promise<AltaConfig> {
  const root = getWorkspaceRoot();
  const configUri = vscode.Uri.joinPath(root, '.alta', 'config.json');

  let loaded: Partial<AltaConfig> = {};
  try {
    const raw = await vscode.workspace.fs.readFile(configUri);
    loaded = JSON.parse(Buffer.from(raw).toString('utf8')) as Partial<AltaConfig>;
    output.appendLine(`Loaded .alta/config.json from ${configUri.fsPath}`);
  } catch {
    output.appendLine('No .alta/config.json found. Using Alta defaults.');
  }

  const merged: AltaConfig = {
    projectName: loaded.projectName ?? defaultConfig.projectName,
    stages: {
      planningGate: mergeStageConfig(defaultConfig.stages.planningGate, loaded.stages?.planningGate),
      implementation: mergeStageConfig(defaultConfig.stages.implementation, loaded.stages?.implementation),
      judgeReview: mergeStageConfig(defaultConfig.stages.judgeReview, loaded.stages?.judgeReview),
      intake: mergeStageConfig(defaultConfig.stages.intake, loaded.stages?.intake),
      taskSelection: mergeStageConfig(defaultConfig.stages.taskSelection, loaded.stages?.taskSelection),
      branchSetup: mergeStageConfig(defaultConfig.stages.branchSetup, loaded.stages?.branchSetup),
      prPrep: mergeStageConfig(defaultConfig.stages.prPrep, loaded.stages?.prPrep)
    },
    agents: loaded.agents ?? defaultConfig.agents,
    branchPattern: loaded.branchPattern ?? defaultConfig.branchPattern,
    verification: {
      commands: loaded.verification?.commands ?? defaultConfig.verification.commands,
      mustPassBeforeJudge: loaded.verification?.mustPassBeforeJudge ?? defaultConfig.verification.mustPassBeforeJudge
    }
  };

  return merged;
}

export async function logAvailableModels(output: vscode.OutputChannel, config: AltaConfig): Promise<void> {
  const models = await vscode.lm.selectChatModels({ vendor: 'copilot' });
  const families = Array.from(new Set(models.map(model => model.family))).sort();
  startupCache.availableModelFamilies = families;

  output.appendLine('Copilot model families available at startup:');
  if (families.length === 0) {
    output.appendLine('  (none discovered)');
  } else {
    for (const family of families) {
      output.appendLine(`  - ${family}`);
    }
  }

  const configuredFamilies = new Set<string>();
  for (const stage of Object.values(config.stages)) {
    configuredFamilies.add(stage.model);
    if (stage.fallbackModel) {
      configuredFamilies.add(stage.fallbackModel);
    }
  }

  for (const family of configuredFamilies) {
    if (!families.includes(family)) {
      output.appendLine(`WARNING: Configured model family '${family}' is unavailable. Check the model picker.`);
    }
  }
}

export function logAvailableTools(output: vscode.OutputChannel): void {
  const tools = vscode.lm.tools;
  output.appendLine(`Available LM tools (${tools.length}):`);
  if (tools.length === 0) {
    output.appendLine('  (none discovered)');
  } else {
    for (const tool of tools) {
      output.appendLine(`  - ${tool.name}: ${(tool.description ?? '').substring(0, 100)}`);
    }
  }
}

export async function preloadRepositoryContext(config: AltaConfig, output: vscode.OutputChannel): Promise<void> {
  const root = getWorkspaceRoot();
  const baselineUri = vscode.Uri.joinPath(root, '.github', 'copilot-instructions.md');
  startupCache.baseline = await readIfExists(baselineUri);

  startupCache.prompts = {};
  startupCache.missingPromptFiles = [];

  for (const [stageName, stage] of Object.entries(config.stages)) {
    const promptUri = vscode.Uri.joinPath(root, ...stage.promptFile.split('/'));
    const promptContent = await readIfExists(promptUri);
    if (!promptContent) {
      startupCache.missingPromptFiles.push(stage.promptFile);
    } else {
      startupCache.prompts[stageName] = promptContent;
    }
  }

  const instructionUris = await vscode.workspace.findFiles('.github/instructions/*.instructions.md');
  startupCache.instructions = [];
  for (const uri of instructionUris) {
    const content = await readIfExists(uri);
    if (content) {
      const rootPath = root.fsPath.endsWith('/') ? root.fsPath : `${root.fsPath}/`;
      const normalized = uri.fsPath.replace(rootPath, '').replace(/\\/g, '/');
      startupCache.instructions.push({ path: normalized, content });
    }
  }

  const lessonsUri = vscode.Uri.joinPath(root, '.alta', 'lessons.md');
  startupCache.lessons = await readIfExists(lessonsUri);

  if (startupCache.missingPromptFiles.length > 0) {
    output.appendLine('WARNING: Missing prompt files referenced by config:');
    for (const missing of startupCache.missingPromptFiles) {
      output.appendLine(`  - ${missing}`);
    }
  }

  if (!startupCache.baseline) {
    output.appendLine('WARNING: .github/copilot-instructions.md not found. Baseline context is empty.');
  }
}

export async function resolveModelByFamily(
  family: string,
  fallbackFamily: string | undefined,
  output: vscode.OutputChannel
): Promise<vscode.LanguageModelChat> {
  const exact = await vscode.lm.selectChatModels({ vendor: 'copilot', family });
  if (exact.length > 0) {
    return exact[0];
  }

  if (fallbackFamily) {
    const fallback = await vscode.lm.selectChatModels({ vendor: 'copilot', family: fallbackFamily });
    if (fallback.length > 0) {
      output.appendLine(`Model family '${family}' unavailable. Using fallback '${fallbackFamily}'.`);
      return fallback[0];
    }
  }

  const any = await vscode.lm.selectChatModels({ vendor: 'copilot' });
  if (any.length === 0) {
    throw new Error('No Copilot chat models are available in this environment.');
  }

  output.appendLine(`Model family '${family}' unavailable with no fallback match. Using '${any[0].family}'.`);
  return any[0];
}
