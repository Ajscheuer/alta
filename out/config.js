"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.getStartupCache = getStartupCache;
exports.loadConfig = loadConfig;
exports.logAvailableModels = logAvailableModels;
exports.logAvailableTools = logAvailableTools;
exports.preloadRepositoryContext = preloadRepositoryContext;
exports.resolveModelByFamily = resolveModelByFamily;
const vscode = __importStar(require("vscode"));
const defaultConfig = {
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
let startupCache = {
    baseline: '',
    prompts: {},
    instructions: [],
    lessons: '',
    missingPromptFiles: [],
    availableModelFamilies: []
};
function getStartupCache() {
    return startupCache;
}
function mergeStageConfig(base, override) {
    return {
        model: override?.model ?? base.model,
        fallbackModel: override?.fallbackModel ?? base.fallbackModel,
        maxRetries: override?.maxRetries ?? base.maxRetries,
        judgeThreshold: override?.judgeThreshold ?? base.judgeThreshold,
        promptFile: override?.promptFile ?? base.promptFile,
        selfFixAttempts: override?.selfFixAttempts ?? base.selfFixAttempts
    };
}
function getWorkspaceRoot() {
    const root = vscode.workspace.workspaceFolders?.[0]?.uri;
    if (!root) {
        throw new Error('No workspace folder is open. Alta requires an open workspace.');
    }
    return root;
}
async function readIfExists(uri) {
    try {
        const bytes = await vscode.workspace.fs.readFile(uri);
        return Buffer.from(bytes).toString('utf8');
    }
    catch {
        return '';
    }
}
async function loadConfig(output) {
    const root = getWorkspaceRoot();
    const configUri = vscode.Uri.joinPath(root, '.alta', 'config.json');
    let loaded = {};
    try {
        const raw = await vscode.workspace.fs.readFile(configUri);
        loaded = JSON.parse(Buffer.from(raw).toString('utf8'));
        output.appendLine(`Loaded .alta/config.json from ${configUri.fsPath}`);
    }
    catch {
        output.appendLine('No .alta/config.json found. Using Alta defaults.');
    }
    const merged = {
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
async function logAvailableModels(output, config) {
    const models = await vscode.lm.selectChatModels({ vendor: 'copilot' });
    const families = Array.from(new Set(models.map(model => model.family))).sort();
    startupCache.availableModelFamilies = families;
    output.appendLine('Copilot model families available at startup:');
    if (families.length === 0) {
        output.appendLine('  (none discovered)');
    }
    else {
        for (const family of families) {
            output.appendLine(`  - ${family}`);
        }
    }
    const configuredFamilies = new Set();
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
function logAvailableTools(output) {
    const tools = vscode.lm.tools;
    output.appendLine(`Available LM tools (${tools.length}):`);
    if (tools.length === 0) {
        output.appendLine('  (none discovered)');
    }
    else {
        for (const tool of tools) {
            output.appendLine(`  - ${tool.name}: ${(tool.description ?? '').substring(0, 100)}`);
        }
    }
}
async function preloadRepositoryContext(config, output) {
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
        }
        else {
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
async function resolveModelByFamily(family, fallbackFamily, output) {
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
