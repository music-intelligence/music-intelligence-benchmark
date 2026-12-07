import { api, type System } from '#lib/api.ts';

/** One system's measured generation speed, from the records imported with its takes. */
export type SpeedRow = System & {
	where: 'hosted' | 'local' | 'remote-gpu';
	access?: string;
	gpu?: string;
	/** The GPU's own memory (VRAM), in MiB. */
	gpuMemoryMib?: number;
	/** The machine a local run used ("Mac mini M4 · 16 GB"), from the take records that name it. */
	machine?: string;
	engine?: string;
	weightsBytes?: number;
	takes: number;
	secondsPerSong: number;
	secondsPerRun: number;
	songsPerRun: number;
	songSeconds: number;
	realtime: number;
	peakGpuMib?: number;
	gpuTimed: number;
};

export async function load({ fetch }) {
	return { rows: await api<SpeedRow[]>('/speed', {}, fetch) };
}
