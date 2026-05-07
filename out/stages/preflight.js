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
exports.run = run;
const vscode = __importStar(require("vscode"));
const terminal_1 = require("../utils/terminal");
function toolExistsByServer(tools, serverFragment) {
    return tools.some(tool => {
        const asAny = tool;
        const name = asAny.name ?? asAny.id ?? '';
        return String(name).toLowerCase().includes(serverFragment.toLowerCase());
    });
}
async function run(_state, _stream, _token, _context, config, _assembler) {
    const checks = [];
    const tools = (vscode.lm.tools ?? []);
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
        }
        catch {
            checks.push({ name: `Prompt file ${stage.promptFile}`, passed: false, detail: 'missing' });
        }
    }
    const baselineUri = vscode.Uri.joinPath(vscode.workspace.workspaceFolders?.[0]?.uri ?? vscode.Uri.file('/'), '.github', 'copilot-instructions.md');
    try {
        await vscode.workspace.fs.stat(baselineUri);
        checks.push({ name: 'Baseline instructions file', passed: true, detail: '.github/copilot-instructions.md exists' });
    }
    catch {
        checks.push({ name: 'Baseline instructions file', passed: false, detail: '.github/copilot-instructions.md missing' });
    }
    const gitStatus = await (0, terminal_1.runCommand)('git status --porcelain');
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
