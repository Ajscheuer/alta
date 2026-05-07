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
exports.AuditDashboardProvider = void 0;
exports.registerDashboardCommand = registerDashboardCommand;
const vscode = __importStar(require("vscode"));
const fs_1 = require("fs");
class AuditDashboardProvider {
    view;
    panel;
    extensionUri;
    storageUri;
    auditLogger;
    constructor(extensionUri, storageUri, auditLogger) {
        this.extensionUri = extensionUri;
        this.storageUri = storageUri;
        this.auditLogger = auditLogger;
    }
    async resolveWebviewView(view) {
        this.view = view;
        view.webview.options = { enableScripts: true };
        view.webview.html = await this.loadDashboardHtml();
        this.bindWebview(view.webview);
        await this.pushAuditData(view.webview);
    }
    async openPanel() {
        if (this.panel) {
            this.panel.reveal(vscode.ViewColumn.One);
            await this.pushAuditData(this.panel.webview);
            return;
        }
        this.panel = vscode.window.createWebviewPanel('altaAuditDashboard', 'Alta Audit Dashboard', vscode.ViewColumn.One, { enableScripts: true });
        this.panel.webview.html = await this.loadDashboardHtml();
        this.bindWebview(this.panel.webview);
        await this.pushAuditData(this.panel.webview);
        this.panel.onDidDispose(() => {
            this.panel = undefined;
        });
    }
    watchFiles(context) {
        const pattern = new vscode.RelativePattern(this.storageUri, '**/*.json');
        const watcher = vscode.workspace.createFileSystemWatcher(pattern);
        const refresh = async () => {
            if (this.view) {
                await this.pushAuditData(this.view.webview);
            }
            if (this.panel) {
                await this.pushAuditData(this.panel.webview);
            }
        };
        watcher.onDidCreate(refresh);
        watcher.onDidChange(refresh);
        watcher.onDidDelete(refresh);
        context.subscriptions.push(watcher);
    }
    bindWebview(webview) {
        webview.onDidReceiveMessage(async (msg) => {
            if (msg?.type === 'refresh') {
                await this.pushAuditData(webview);
            }
        });
    }
    async pushAuditData(webview) {
        const data = await this.auditLogger.getFullAuditData();
        await webview.postMessage({ type: 'audit-data', data });
    }
    async loadDashboardHtml() {
        const candidates = [
            vscode.Uri.joinPath(this.extensionUri, 'src', 'dashboard', 'dashboard.html'),
            vscode.Uri.joinPath(this.extensionUri, 'out', 'dashboard', 'dashboard.html')
        ];
        for (const uri of candidates) {
            try {
                return await fs_1.promises.readFile(uri.fsPath, 'utf8');
            }
            catch {
                continue;
            }
        }
        return '<html><body><h1>Alta dashboard HTML not found.</h1></body></html>';
    }
}
exports.AuditDashboardProvider = AuditDashboardProvider;
function registerDashboardCommand(context, auditLogger) {
    const provider = new AuditDashboardProvider(context.extensionUri, context.globalStorageUri, auditLogger);
    context.subscriptions.push(vscode.commands.registerCommand('alta.openDashboard', async () => {
        await provider.openPanel();
    }));
    provider.watchFiles(context);
    return provider;
}
