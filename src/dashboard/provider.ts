import * as vscode from 'vscode';
import { promises as fs } from 'fs';
import { AuditLogger } from '../auditLogger';

export class AuditDashboardProvider implements vscode.WebviewViewProvider {
  private view?: vscode.WebviewView;
  private panel?: vscode.WebviewPanel;
  private readonly extensionUri: vscode.Uri;
  private readonly storageUri: vscode.Uri;
  private readonly auditLogger: AuditLogger;

  constructor(extensionUri: vscode.Uri, storageUri: vscode.Uri, auditLogger: AuditLogger) {
    this.extensionUri = extensionUri;
    this.storageUri = storageUri;
    this.auditLogger = auditLogger;
  }

  async resolveWebviewView(view: vscode.WebviewView): Promise<void> {
    this.view = view;
    view.webview.options = { enableScripts: true };
    view.webview.html = await this.loadDashboardHtml();
    this.bindWebview(view.webview);
    await this.pushAuditData(view.webview);
  }

  async openPanel(): Promise<void> {
    if (this.panel) {
      this.panel.reveal(vscode.ViewColumn.One);
      await this.pushAuditData(this.panel.webview);
      return;
    }

    this.panel = vscode.window.createWebviewPanel(
      'altaAuditDashboard',
      'Alta Audit Dashboard',
      vscode.ViewColumn.One,
      { enableScripts: true }
    );

    this.panel.webview.html = await this.loadDashboardHtml();
    this.bindWebview(this.panel.webview);
    await this.pushAuditData(this.panel.webview);

    this.panel.onDidDispose(() => {
      this.panel = undefined;
    });
  }

  watchFiles(context: vscode.ExtensionContext): void {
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

  private bindWebview(webview: vscode.Webview): void {
    webview.onDidReceiveMessage(async msg => {
      if (msg?.type === 'refresh') {
        await this.pushAuditData(webview);
      }
    });
  }

  private async pushAuditData(webview: vscode.Webview): Promise<void> {
    const data = await this.auditLogger.getFullAuditData();
    await webview.postMessage({ type: 'audit-data', data });
  }

  private async loadDashboardHtml(): Promise<string> {
    const candidates = [
      vscode.Uri.joinPath(this.extensionUri, 'src', 'dashboard', 'dashboard.html'),
      vscode.Uri.joinPath(this.extensionUri, 'out', 'dashboard', 'dashboard.html')
    ];

    for (const uri of candidates) {
      try {
        return await fs.readFile(uri.fsPath, 'utf8');
      } catch {
        continue;
      }
    }

    return '<html><body><h1>Alta dashboard HTML not found.</h1></body></html>';
  }
}

export function registerDashboardCommand(
  context: vscode.ExtensionContext,
  auditLogger: AuditLogger
): AuditDashboardProvider {
  const provider = new AuditDashboardProvider(context.extensionUri, context.globalStorageUri, auditLogger);

  context.subscriptions.push(
    vscode.commands.registerCommand('alta.openDashboard', async () => {
      await provider.openPanel();
    })
  );

  provider.watchFiles(context);
  return provider;
}
