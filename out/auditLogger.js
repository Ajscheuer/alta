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
exports.AuditLogger = void 0;
const vscode = __importStar(require("vscode"));
class AuditLogger {
    storageUri;
    constructor(storageUri) {
        this.storageUri = storageUri;
    }
    async logStage(storyId, taskId, entry) {
        const safeTaskId = taskId || 'unknown-task';
        const taskDir = vscode.Uri.joinPath(this.storageUri, storyId, safeTaskId);
        await vscode.workspace.fs.createDirectory(taskDir);
        let fileName = `${entry.stage}.json`;
        if (entry.retryAttempt > 0) {
            fileName = `${entry.stage}-retry-${entry.retryAttempt}.json`;
        }
        const fileUri = vscode.Uri.joinPath(taskDir, fileName);
        await vscode.workspace.fs.writeFile(fileUri, Buffer.from(JSON.stringify(entry, null, 2), 'utf8'));
    }
    async getTaskAudit(storyId, taskId) {
        const dir = vscode.Uri.joinPath(this.storageUri, storyId, taskId);
        let entries = await this.readStageEntriesFromDir(dir);
        entries = entries.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
        return entries;
    }
    async getStoryAudit(storyId) {
        const storyDir = vscode.Uri.joinPath(this.storageUri, storyId);
        const result = {};
        let children = [];
        try {
            children = await vscode.workspace.fs.readDirectory(storyDir);
        }
        catch {
            return result;
        }
        for (const [name, type] of children) {
            if (type !== vscode.FileType.Directory) {
                continue;
            }
            result[name] = await this.getTaskAudit(storyId, name);
        }
        return result;
    }
    async getAllStories() {
        let children = [];
        try {
            children = await vscode.workspace.fs.readDirectory(this.storageUri);
        }
        catch {
            return [];
        }
        return children.filter(([, type]) => type === vscode.FileType.Directory).map(([name]) => name);
    }
    async getFullAuditData() {
        const stories = await this.getAllStories();
        const all = {};
        for (const storyId of stories) {
            all[storyId] = await this.getStoryAudit(storyId);
        }
        return all;
    }
    async readStageEntriesFromDir(taskDir) {
        let files = [];
        try {
            files = await vscode.workspace.fs.readDirectory(taskDir);
        }
        catch {
            return [];
        }
        const entries = [];
        for (const [name, type] of files) {
            if (type !== vscode.FileType.File || !name.endsWith('.json')) {
                continue;
            }
            try {
                const fileUri = vscode.Uri.joinPath(taskDir, name);
                const bytes = await vscode.workspace.fs.readFile(fileUri);
                const parsed = JSON.parse(Buffer.from(bytes).toString('utf8'));
                entries.push({ taskId: taskDir.path.split('/').pop() ?? 'unknown', stageFile: name, entry: parsed });
            }
            catch {
                continue;
            }
        }
        return entries.map(e => e.entry);
    }
}
exports.AuditLogger = AuditLogger;
