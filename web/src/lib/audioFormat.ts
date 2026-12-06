// How the audio a system delivered was encoded, in one short line. The API
// lists each lossy codec and bit rate it saw ("opus 124 kbps"); variable-rate
// codecs give a different rate for nearly every song, so rates are grouped by
// codec into a range: "MP3 320 kbps, Opus 120–133 kbps".

const CODEC: Record<string, string> = { mp3: 'MP3', aac: 'AAC', opus: 'Opus', vorbis: 'Vorbis', wma: 'WMA' };

/** Lossy encodings ("mp3 320 kbps", "opus 124 kbps", "aac") grouped per codec. */
export function lossyFormats(lossy: string[]): string[] {
	const byCodec = new Map<string, number[]>();
	for (const x of lossy) {
		const m = /^(\S+)(?:\s+(\d+)\s*kbps)?$/.exec(x.trim());
		if (!m) continue;
		const rates = byCodec.get(m[1]) ?? [];
		if (m[2]) rates.push(+m[2]);
		byCodec.set(m[1], rates);
	}
	return [...byCodec].map(([codec, rates]) => {
		const name = CODEC[codec] ?? codec;
		if (!rates.length) return name;
		const lo = Math.min(...rates);
		const hi = Math.max(...rates);
		return lo === hi ? `${name} ${lo} kbps` : `${name} ${lo}–${hi} kbps`;
	});
}

/** The whole format line: lossless share first, then the lossy codecs. */
export function formatLine(outputs: number, lossless: number, lossy: string[], some = 'Some lossless'): string {
	const head = lossless ? (lossless === outputs ? 'Lossless' : some) : '';
	return [head, ...lossyFormats(lossy)].filter(Boolean).join(', ');
}
