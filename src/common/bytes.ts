/** Hex string AA BB CC to byte array */
export function toBytes(content: string): number[] {
    const tokens = content.trim() === '' ? [] : content.trim().split(/\s+/);

    return tokens.map(hex => {
        if (!/^[0-9A-Fa-f]{2}$/.test(hex)) {
            throw new Error(`Invalid hex byte: "${hex}"`);
        }

        return parseInt(hex, 16);
    });
}