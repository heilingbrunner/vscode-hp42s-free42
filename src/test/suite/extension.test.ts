import * as assert from 'assert';
import * as vscode from 'vscode';
import * as RpnProgParser from "../../encoder/RpnProgParser";
import * as RawProgParser from "../../decoder/RawProgParser";
import { IRpnResult } from '../../encoder/IRpnResult';
import { IRawResult } from '../../decoder/IRawResult';
import { Encoding } from '../../encoder/Encoding';
import { Decoding } from '../../decoder/Decoding';
import { toBytes } from '../../common/bytes';
import { RpnFormatProvider } from '../../provider/rpnformatprovider';
import RawContentProvider from '../../provider/rawcontentprovider';
import { RpnDiagnostic } from '../../diagnostic/rpndiagnostic';

interface TestCommandRule {
    name: string;
    reName: RegExp;
    isValid: (text: string) => boolean;
}

export async function runTests(): Promise<void> {
    const rpnContent = '00 { 0-Byte Prgm }\n01 LBL "A"\n02 END\n';
    const rpnResult = RpnProgParser.parse(rpnContent) as IRpnResult;
    const encoding = new Encoding(rpnResult);
    assert.strictEqual(rpnResult.progs.length, 1, 'RPN: expected one program');
    assert.strictEqual(encoding.getRaw(false), 'C0 00 F2 00 41 C0 00 0D');
    assert.strictEqual(encoding.getSize(), 5);

    const rawContent = 'C0 00 F2 00 41 61 61 59 89 FF C0 00 0D';
    const rawResult = RawProgParser.parse(rawContent) as IRawResult;
    const decoding = new Decoding(rawResult);
    assert.strictEqual(rawResult.progs.length, 1, 'RAW: expected one program');
    assert.strictEqual(decoding.getSize(), 9);
    assert.strictEqual(decoding.getRpn(), '01▸LBL "A"\n02 ABS\n03 ABS\n04 SIN\n05 PSE');

    assert.deepStrictEqual(toBytes('00 7f FF'), [0, 127, 255]);
    assert.deepStrictEqual(toBytes(''), []);
    assert.throws(() => toBytes('GG'), /Invalid hex byte/);
    assert.throws(() => toBytes('0'), /Invalid hex byte/);
    assert.throws(() => RpnProgParser.parse('not a valid program'));
    assert.strictEqual(new Encoding(undefined).hasResult, false);
    assert.strictEqual(new Decoding(undefined).hasResult, false);

    const document = await vscode.workspace.openTextDocument({
        language: 'free42',
        content: '01   LBL “A”   // label\n02   RCLx\n'
    });
    const formatter = new RpnFormatProvider();
    const edits = await formatter.provideDocumentFormattingEdits(document);
    assert.ok(edits);
    assert.strictEqual(edits.length, 2);
    assert.match(edits[0].newText, /^01▸LBL A\s+\/\/ label$/);
    assert.strictEqual(edits[1].newText, '02 RCL×');

    const diagnostic = new RpnDiagnostic();
    const diagnosticInternals = diagnostic as unknown as {
        collection: vscode.DiagnosticCollection;
        initCommandRules(): Promise<TestCommandRule[]>;
    };
    try {
        const rules = await diagnosticInternals.initCommandRules();
        const gtoRule = rules.find(rule => rule.name === 'GTO');
        assert.ok(gtoRule);
        assert.ok(gtoRule.reName.test('GTO A'));
        assert.ok(gtoRule.reName.test('01 GTO A'));
        assert.ok(gtoRule.reName.test('01▸GTO A'));
        assert.ok(gtoRule.isValid('GTO A'));
        assert.ok(!gtoRule.isValid('GTO'));
    } finally {
        diagnosticInternals.collection.dispose();
    }

    const firstProvider = new RawContentProvider();
    const secondProvider = new RawContentProvider();
    secondProvider.dispose();
    firstProvider.dispose();
    assert.strictEqual(RawContentProvider.instance, null);
}
