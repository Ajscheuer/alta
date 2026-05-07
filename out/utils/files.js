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
exports.readWorkspaceFile = readWorkspaceFile;
exports.writeWorkspaceFile = writeWorkspaceFile;
exports.workspaceFileExists = workspaceFileExists;
exports.findWorkspaceFiles = findWorkspaceFiles;
exports.getGitDiff = getGitDiff;
const vscode = __importStar(require("vscode"));
const terminal_1 = require("./terminal");
function getWorkspaceRoot() {
    const root = vscode.workspace.workspaceFolders?.[0]?.uri;
    if (!root) {
        throw new Error('No workspace folder is open.');
    }
    return root;
}
async function readWorkspaceFile(relativePath) {
    const fileUri = vscode.Uri.joinPath(getWorkspaceRoot(), relativePath);
    const data = await vscode.workspace.fs.readFile(fileUri);
    return Buffer.from(data).toString('utf8');
}
async function writeWorkspaceFile(relativePath, content) {
    const fileUri = vscode.Uri.joinPath(getWorkspaceRoot(), relativePath);
    const parent = vscode.Uri.joinPath(getWorkspaceRoot(), relativePath.split('/').slice(0, -1).join('/'));
    if (relativePath.includes('/')) {
        await vscode.workspace.fs.createDirectory(parent);
    }
    await vscode.workspace.fs.writeFile(fileUri, Buffer.from(content, 'utf8'));
}
async function workspaceFileExists(relativePath) {
    const fileUri = vscode.Uri.joinPath(getWorkspaceRoot(), relativePath);
    try {
        await vscode.workspace.fs.stat(fileUri);
        return true;
    }
    catch {
        return false;
    }
}
async function findWorkspaceFiles(globPattern) {
    return vscode.workspace.findFiles(globPattern);
}
async function getGitDiff() {
    const staged = await (0, terminal_1.runCommand)('git diff --staged');
    if (staged.exitCode === 0 && staged.stdout.trim().length > 0) {
        return staged.stdout;
    }
    const unstaged = await (0, terminal_1.runCommand)('git diff');
    if (unstaged.exitCode !== 0) {
        return `${unstaged.stdout}\n${unstaged.stderr}`.trim();
    }
    return unstaged.stdout;
}
