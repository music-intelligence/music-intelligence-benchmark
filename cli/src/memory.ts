// Peak memory of a take run on this Mac.
//
// Apple silicon has one pool of memory for CPU and GPU. MLX and Metal keep their tensors in
// GPU buffers that a process's resident size (RSS) leaves out, so RSS can show 0.9 GB for a
// model holding 3 GB. macOS's `footprint` counts them (its phys_footprint, the figure
// Activity Monitor shows as Memory). Every couple of seconds this adds up the footprint of
// the process tree doing the work and keeps the highest total: a local service and every
// worker it starts, or a command and its children. A staged service loads its models in
// turn, so the peak is the highest sum at one moment, never the sum of each process's peak.

const INTERVAL_MS = 2000;

export interface MemoryReport {
	peak_mib: number;
	method: 'phys_footprint';
	unified: true; // shared CPU/GPU memory, not a graphics card's own
	interval_s: number;
	samples: number;
	processes: string[]; // the processes seen, by name, for the record
}

async function text(cmd: string[]): Promise<string> {
	try {
		const p = Bun.spawn(cmd, { stdout: 'pipe', stderr: 'ignore', stdin: 'ignore' });
		const [out] = await Promise.all([new Response(p.stdout).text(), p.exited]);
		return out;
	} catch {
		return '';
	}
}

/** The given processes and all their descendants. */
async function tree(roots: number[]): Promise<Map<number, string>> {
	const rows = (await text(['ps', '-axo', 'pid=,ppid=,comm='])).split('\n');
	const kids = new Map<number, number[]>();
	const names = new Map<number, string>();
	for (const r of rows) {
		const m = r.trim().match(/^(\d+)\s+(\d+)\s+(.*)$/);
		if (!m) continue;
		const [pid, ppid] = [+m[1], +m[2]];
		names.set(pid, m[3].split('/').pop() ?? m[3]);
		kids.set(ppid, [...(kids.get(ppid) ?? []), pid]);
	}
	const out = new Map<number, string>();
	const todo = roots.filter((p) => names.has(p));
	while (todo.length) {
		const p = todo.pop()!;
		if (out.has(p)) continue;
		out.set(p, names.get(p)!);
		todo.push(...(kids.get(p) ?? []));
	}
	return out;
}

const UNIT: Record<string, number> = { B: 1 / 1048576, KB: 1 / 1024, MB: 1, GB: 1024 };

/** Total footprint of these processes, in MiB. */
async function footprint(pids: number[]): Promise<number | undefined> {
	if (!pids.length) return undefined;
	const out = await text(['footprint', ...pids.flatMap((p) => ['-p', String(p)])]);
	const mib = (s: string) => {
		const m = s.match(/([\d.]+)\s*(B|KB|MB|GB)/);
		return m ? +m[1] * UNIT[m[2]] : undefined;
	};
	// Several processes: one summary that counts shared pages once.
	const summary = out.match(/Summary Footprint:\s*([\d.]+\s*(?:B|KB|MB|GB))/);
	if (summary) return mib(summary[1]);
	const one = out.match(/phys_footprint:\s*([\d.]+\s*(?:B|KB|MB|GB))/);
	return one ? mib(one[1]) : undefined;
}

/** Processes listening on a local TCP port (a local service). */
export async function listeners(port: number): Promise<number[]> {
	return (await text(['lsof', '-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'])).split('\n').map(Number).filter((n) => n > 0);
}

/**
 * Start sampling. `roots` gives the processes to follow (asked again each time, as a
 * service may start workers). Off this Mac, or without `footprint`, stop() returns undefined.
 */
export function watchMemory(roots: () => Promise<number[]> | number[]): () => Promise<MemoryReport | undefined> {
	if (process.platform !== 'darwin') return async () => undefined;
	let peak = 0;
	let samples = 0;
	let running = true;
	const seen = new Set<string>();
	const sample = async () => {
		const procs = await tree(await roots());
		const mib = await footprint([...procs.keys()]);
		if (mib === undefined) return;
		samples++;
		peak = Math.max(peak, mib);
		for (const n of procs.values()) seen.add(n);
	};
	const loop = (async () => {
		while (running) {
			const t = Date.now();
			await sample();
			await Bun.sleep(Math.max(0, INTERVAL_MS - (Date.now() - t)));
		}
	})();
	return async () => {
		running = false;
		await loop;
		if (!samples) return undefined;
		return { peak_mib: Math.round(peak), method: 'phys_footprint', unified: true, interval_s: INTERVAL_MS / 1000, samples, processes: [...seen].sort() };
	};
}
