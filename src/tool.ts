import * as vscode from 'vscode';

import { Configuration } from './common/configuration';
import { writeBytes, writeText, deleteFile, getPhysicalPath, existsSync } from './common/filesystem';

import { Encoder } from './encoder/encoder';
import { Decoder } from './decoder/decoder';
import { Encoding } from './encoder/Encoding';
import { Decoding } from './decoder/Decoding';

export class Tool {
    // The team players ...
    private encoder: Encoder;
    private decoder: Decoder;
    private static EXTPREFIX = 'hp42s/free42';

    constructor() {
        this.encoder = new Encoder();
        this.decoder = new Decoder();
    }

    async encode(editor: vscode.TextEditor): Promise<void> {
        if (editor) {

            const config = new Configuration(true);
            const document = editor.document;

            const useLineNumbers = config.useLineNumbers || false;
            const encoderGenerateHexFile = config.encoderGenerateHexFile || false;

            if (document) {
                const documentlanguageId = document.languageId.toLowerCase();
                const eol = document.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n';

                if (documentlanguageId.match(/(hp42s|free42)/)) {

                    // start encoding ...
                    const encoding = this.encoder.encode(documentlanguageId, editor);

                    if (encoding.hasResult) {

                        if (encoding.programs && encoding.programs.length > 0) {

                            // no encoding errors ...
                            if (!encoding.hasErrors) {

                                if (encoderGenerateHexFile) {
                                    await this.saveEncodingHex42(encoding, eol, useLineNumbers, (document.fileName + '.hex42'));
                                }

                                this.checkEncodingFileExtension(encoding, documentlanguageId);

                                await this.saveEncoding(encoding, (document.fileName + '.raw'));

                                await deleteFile(document.fileName + '.log');

                            } else {

                                this.showInformationMessage('Errors found.');

                                this.showEncodingFirstError(encoding, useLineNumbers, eol);

                                await this.writeEncodingErrorsToLog(document.fileName + '.log', encoding, eol, useLineNumbers);

                            }

                        } else {

                            this.showEncodingFirstError(encoding, useLineNumbers, eol);

                            await this.writeEncodingErrorsToLog(document.fileName + '.log', encoding, eol, useLineNumbers);

                        }

                        await this.updateEncodingHeadLines(editor, encoding, useLineNumbers);

                    } else {
                        this.showErrorMessage('Encoding failed due to unformatted program ' +
                            '(unknown characters, missing program header, single/double quotes not correct, ...). ' +
                            'Please use "Format Document" command from editor context menu.');
                    }
                }
            } else {
                this.showWarningMessage('Document is not a *.hp42s/*.free42 file type.');
            }
        }
    }

    private checkEncodingFileExtension(encoding: Encoding, documentlanguageId: string) {
        let encodinglanguageId = this.getEncodingLanguageId(encoding);

        if (documentlanguageId === "hp42s" && encodinglanguageId === "hp41c") {
            this.showInformationMessage('Document contains only hp41c code !');
        }

        if (documentlanguageId === "free42" && encodinglanguageId === "hp42s") {
            this.showInformationMessage('Document contains only hp42s code !');
        }

        if (documentlanguageId === "hp42s" && encodinglanguageId === "free42") {
            this.showWarningMessage('Document extension ".' + documentlanguageId + '" should be ".' + encodinglanguageId + '" !');
        }
    }

    private getEncodingLanguageId(encoding: Encoding) {
        return ['hp41c', 'hp42s', 'free42'][encoding.getLanguageId()] ?? 'hp42s';
    }

    private showEncodingFirstError(encoding: Encoding, useLineNumbers: boolean, eol: string) {
        const firstError = encoding.getErrors()?.at(0);
        let firstErrorText = firstError !== undefined ? firstError.toString(false) : '';

        if (!useLineNumbers) {
            firstErrorText = firstErrorText.replace(/ \[.*\]/, '');
        }

        this.showErrorMessage('Encoding failed.' + eol + firstErrorText);
    }

    private async saveEncodingHex42(encoding: Encoding, eol: string, useLineNumbers: boolean, hexFileName: string): Promise<void> {
        const hex = encoding.getHex42(eol, useLineNumbers);

        await writeText(hexFileName, hex);
    }

    private async saveEncoding(encoding: Encoding, rawFileName: string): Promise<void> {
        const raw = encoding.getRaw(false);
        const size = encoding.getSize();

        if (typeof raw !== 'string') {
            throw new Error('Encoded program has no raw content.');
        }

        await writeBytes(rawFileName, raw);

        this.showInformationMessage('{ ' + size + '-Byte Prgm }');
    }

    private async writeEncodingErrorsToLog(filename: string, result: Encoding, eol: string, useLineNumbers: boolean): Promise<void> {
        let allErrors = '';
        let allTokens = '';

        if (result.programs) {

            allErrors += result.programs
                .flatMap(prog => prog.getErrors() || [])
                .map(error => error.toString(true))
                .join(eol);

            if (!useLineNumbers) {
                allErrors = allErrors.replace(/ \[.*\]/g, '');
            }

            allTokens += result.programs.map(prog => prog.getTokens().join(eol)).join(eol);

            await writeText(filename, allErrors + '\n\n' + allTokens);
        }
    }

    private async updateEncodingHeadLines(editor: vscode.TextEditor, result: Encoding, useLineNumbers: boolean): Promise<void> {

        const success = await editor.edit(e => {
            [...result.programs].reverse().forEach(prog => {

                const headerDocLine = prog.headerDocLine;
                const size = prog.getSize();

                const firstError = prog.getErrors()?.at(0);
                let firstErrorText = firstError ? firstError.toString(false) : '';

                if (!useLineNumbers) {
                    firstErrorText = firstErrorText.replace(/ \[.*\]/, '');
                }

                const headLine = editor.document.lineAt(headerDocLine - 1); // 0-based !
                let line = '';

                if (!prog.hasErrors()) {
                    line = (useLineNumbers ? '00 ' : '') + '{ ' + size + '-Byte Prgm }';
                } else {
                    line = (useLineNumbers ? '00 ' : '') + '{ ' + firstErrorText + ' }';
                }

                if (headLine && /\{.*\}/.test(headLine.text)) {
                    e.replace(new vscode.Range(headLine.range.start, headLine.range.end), line);
                }
            });
        });

        if (!success) {
            this.showWarningMessage('Could not update program header lines.');
        }
    }

    async decode(editor: vscode.TextEditor): Promise<void> {
        if (editor) {

            const config = new Configuration(true);
            const document = editor.document;

            if (document) {

                const eol = ['', '\n', '\r\n'][document.eol];

                const languageId = document.languageId.toLowerCase();
                const scheme = document.uri.scheme.toLowerCase();

                const useLineNumbers = config.useLineNumbers || false;
                const decoderGenerateHexFile = config.decoderGenerateHexFile || false;

                if (languageId.match(/raw42/) && scheme.match(/raw42/)) {

                    const decoding = this.decoder.decode(editor);

                    if (decoding.hasResult) {

                        if (!decoding.hasErrors) {

                            if (decoderGenerateHexFile) {
                                await this.saveDecodingHex42(decoding, useLineNumbers, eol, document.fileName.replace('raw42', 'hex42'));
                            }

                            const fileExtension = this.getDecodingLanguageId(decoding);

                            await this.saveDecoding(decoding, useLineNumbers, eol, document.fileName.replace('raw42', fileExtension));

                            await deleteFile(document.fileName.replace('raw42', 'log'));

                        } else {

                            this.showDecodingFirstError(decoding, eol);

                            await this.writeDecodingErrorsToLog(document.fileName.replace('raw42', 'log'), decoding, eol, config.useLineNumbers);

                        }
                    } else {
                        this.showErrorMessage('Decoding failed: no program data was found.');
                    }
                } else {
                    this.showErrorMessage('Decoding failed.' + eol + 'Wrong file type.');
                }
            }
        }
    }

    private getDecodingLanguageId(decoding: Decoding) {
        // get file extension from languageId
        // 0 = hp42s, 1 = free42
        let languageId = decoding.getLanguageId();
        let languageIdAsString = 'hp42s';

        switch (languageId) {
            case 0:
                languageIdAsString = 'hp41c';
                break;
            case 1:
                languageIdAsString = 'hp42s';
                break;
            case 2:
                languageIdAsString = 'free42';
                break;
        }

        // check if only hp41c code is present, but languageId is hp42s or free42
        if (languageIdAsString === 'hp41c') {
            this.showInformationMessage('Document contains only hp41c code !');
            languageIdAsString = 'hp42s';
        }

        return languageIdAsString;
    }

    private showDecodingFirstError(decoding: Decoding, eol: string) {
        const firstError = decoding.getErrors()?.at(0);
        const firstErrorText = firstError !== undefined ? firstError.toString(false) : '';

        this.showErrorMessage('Decoding failed.' + eol + firstErrorText);
    }

    private async saveDecodingHex42(decoding: Decoding, useLineNumbers: boolean, eol: string, hexFileName: string): Promise<void> {

        const hex = decoding.getHex42(eol, useLineNumbers);

        await writeText(hexFileName, hex);
    }

    private async saveDecoding(decoding: Decoding, useLineNumbers: boolean, eol: string, rpnFileName: string): Promise<void> {
        let headLine = '';
        
        if (!decoding.hasErrors) {

            const size = decoding.getSize();

            headLine = (useLineNumbers ? '00 ' : '') + '{ ' + size + '-Byte Prgm }';

            this.showInformationMessage('{ ' + size + '-Byte Prgm }');

        } else {

            const firstError = decoding.getErrors()?.at(0);
            let firstErrorText = firstError ? firstError.toString(true) : '';

            if (!useLineNumbers) {
                firstErrorText = firstErrorText.replace(/ \[.*\]/, '');
            }

            headLine = (useLineNumbers ? '00 ' : '') + '{ ' + firstErrorText + ' }';

            this.showErrorMessage('{ ' + firstErrorText + ' }');
        }

        let rpn = headLine + eol;
        const decodedRpn = decoding.getRpn();
        if (decodedRpn === undefined) {
            throw new Error('Decoded program has no RPN content.');
        }
        rpn += decodedRpn;

        await writeText(rpnFileName, rpn);
    }

    private async writeDecodingErrorsToLog(filename: string, result: Decoding, eol: string, useLineNumbers?: boolean): Promise<void> {
        let allErrors = '';
        let allTokens = '';

        if (result.programs) {

            allErrors += result.programs
                .flatMap(prog => prog.getErrors() || [])
                .map(error => error.toString(false))
                .join(eol);

            if (!useLineNumbers) {
                allErrors = allErrors.replace(/ \[.*\]/g, '');
            }

            //             POS  ADDRESS      HEX                                                                   RPN
            //            [000, 000000000-0] CA 00 F5 00 42 41 53 45                                            -> 01 LBL "BASE"
            allTokens += ' POS  ADDRESS      HEX                                                                   RPN\n';
            allTokens += '-------------------------------------------------------------------------------------------------------------------\n';

            allTokens += result.programs.map(prog => prog.getTokens().join(eol)).join(eol);

            await writeText(filename, allErrors + '\n\n' + allTokens);
        }
    }

    async showRaw(fileUri: vscode.Uri | undefined) {

        if (typeof fileUri === 'undefined' || !(fileUri instanceof vscode.Uri)) {
            if (vscode.window.activeTextEditor === undefined) {
                await vscode.commands.executeCommand('hexdump.hexdumpPath');
                return;
            }
            fileUri = vscode.window.activeTextEditor.document.uri;
        }

        if (fileUri.scheme === 'hexdump') {

            //toggle with actual file
            const filePath = getPhysicalPath(fileUri);
            for (const editor of vscode.window.visibleTextEditors) {
                if (editor.document.uri.fsPath === filePath) {
                    await vscode.window.showTextDocument(editor.document, editor.viewColumn);
                    return;
                }
            }

            await vscode.commands.executeCommand('vscode.open', vscode.Uri.file(filePath));

        } else {
            await this.vscodeOpenRaw42(fileUri.fsPath);
        }
    }

    private showInformationMessage(message: string) {
        vscode.window.showInformationMessage(Tool.EXTPREFIX + ': ' + message);
    }

    private showWarningMessage(message: string) {
        vscode.window.showWarningMessage(Tool.EXTPREFIX + ': ' + message);
    }

    private showErrorMessage(message: string) {
        vscode.window.showErrorMessage(Tool.EXTPREFIX + ': ' + message);
    }

    private async vscodeOpenRaw42(filePath: string) {

        if (typeof filePath === 'undefined') {
            return;
        }

        if (!await existsSync(filePath)) {
            this.showWarningMessage('File does not exist.');
            return;
        }

        const fileUri = vscode.Uri.file(filePath.concat('.raw42'));

        // add 'raw42' extension to assign an editorLangId
        const hexUri = fileUri.with({ scheme: 'raw42' });

        await vscode.commands.executeCommand('vscode.open', hexUri);
    }

    dispose() {
        this.encoder.dispose();
        this.decoder.dispose();
    }
}
