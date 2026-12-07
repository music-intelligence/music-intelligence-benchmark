// What produced a file: mib version, repository commit and runtime. Stored in
// every generation record so a take can be traced back later.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot } from './env.ts';

let cached: Record<string, unknown> | undefined;

export async function provenance() {
	if (cached) return cached;
	const git = async (...args: string[]) => {
		try {
			const p = Bun.spawn(['git', ...args], { cwd: repoRoot(), stdout: 'pipe', stderr: 'ignore' });
			return (await new Response(p.stdout).text()).trim() || null;
		} catch {
			return null;
		}
	};
	const pkg = JSON.parse(readFileSync(join(import.meta.dir, '..', 'package.json'), 'utf8'));
	cached = {
		tool: {
			name: 'mib',
			package: pkg.name,
			commit: await git('rev-parse', 'HEAD'),
			dirty: ((await git('status', '--porcelain')) ?? '').length > 0,
			runtime: `bun ${Bun.version}`,
			platform: `${process.platform}-${process.arch}`
		}
	};
	return cached;
}

let machineCached: Record<string, unknown> | null | undefined;

/**
 * The machine a local run used, for the Inference page: on a Mac, its model, chip
 * and memory ("Mac mini M4 · 16 GB"). Runs on a rented GPU record the GPU instead
 * (their adapter asks nvidia-smi), so this is only for commands run here.
 */
export async function localMachine(): Promise<Record<string, unknown> | null> {
	if (machineCached !== undefined) return machineCached;
	machineCached = null;
	if (process.platform !== 'darwin') return machineCached;
	try {
		const p = Bun.spawn(['system_profiler', 'SPHardwareDataType', '-json'], { stdout: 'pipe', stderr: 'ignore' });
		const hw = JSON.parse(await new Response(p.stdout).text()).SPHardwareDataType?.[0] ?? {};
		const chip = String(hw.chip_type ?? '').replace(/^Apple /, '');
		const memory = String(hw.physical_memory ?? '');
		machineCached = {
			name: [[hw.machine_name, chip].filter(Boolean).join(' '), memory].filter(Boolean).join(' · '),
			model: hw.machine_model ?? null,
			chip: hw.chip_type ?? null,
			memory
		};
	} catch {
		/* no system_profiler: leave it out */
	}
	return machineCached;
}
