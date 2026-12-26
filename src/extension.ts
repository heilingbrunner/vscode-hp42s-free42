import * as vscode from 'vscode';
import { Tool } from './tool';
import RawContentProvider from './provider/rawcontentprovider';
import { RpnFormatProvider } from './provider/rpnformatprovider';
import { RpnCompletionItemProvider } from './provider/rpncompletionitemprovider';
import { RpnDiagnostic } from './diagnostic/rpndiagnostic';

export function activate(context: vscode.ExtensionContext) {
    const tool = new Tool();

    // 👍 formatter implemented using API
    // see https://code.visualstudio.com/blogs/2016/11/15/formatters-best-practices

    const formatProvider = new RpnFormatProvider(); // implements provideDocumentFormattingEdits() method
    const disposableFormatProvider = vscode.languages.registerDocumentFormattingEditProvider(
        [{ scheme: 'file', language: 'hp42s' }, { scheme: 'file', language: 'free42' }],
        formatProvider
    );

    const contentProvider = new RawContentProvider(); // implements provideTextDocumentContent() method
    const disposableContentProvider = vscode.workspace.registerTextDocumentContentProvider('raw42', contentProvider);

    const disposableCommandEncode = vscode.commands.registerCommand('extension.Encode', async () => {
        const editor = vscode.window.activeTextEditor;
        if (editor) {
            await runCommand('encoding', () => tool.encode(editor));
        }
    });

    const disposableCommandDecode = vscode.commands.registerCommand('extension.Decode', async () => {
        const editor = vscode.window.activeTextEditor;
        if (editor) {
            await runCommand('decoding', () => tool.decode(editor));
        } else {
            vscode.window.showWarningMessage('No active editor.');
        }
    });

    const disposableCommandShow = vscode.commands.registerCommand(
        'extension.ShowRaw',
        async (fileUri: vscode.Uri | undefined) => {
            await runCommand('opening raw content', () => tool.showRaw(fileUri));
        }
    );

    const selector = [
        { language: 'hp42s', scheme: 'file', pattern: '**/*.hp42s' },
        { language: 'free42', scheme: 'file', pattern: '**/*.free42' }
    ];

    const disposableCompletionItemProvider = vscode.languages.registerCompletionItemProvider(selector, new RpnCompletionItemProvider(),'"',' ');

    const diagnostics = new RpnDiagnostic();
    diagnostics.activate(context);

    //Disposables
    context.subscriptions.push(tool);
    context.subscriptions.push(disposableCommandEncode);
    context.subscriptions.push(disposableCommandDecode);
    context.subscriptions.push(disposableCommandShow);
    context.subscriptions.push(disposableFormatProvider);
    context.subscriptions.push(disposableContentProvider);
    context.subscriptions.push(disposableCompletionItemProvider);
}

async function runCommand(action: string, command: () => Promise<void>): Promise<void> {
    try {
        await command();
    } catch (error) {
        console.error(`hp42s/free42: ${action} failed`, error);
        vscode.window.showErrorMessage(`hp42s/free42: ${action} failed. See the extension host log for details.`);
    }
}

// this method is called when your extension is deactivated
export function deactivate() { }
