import { api, type System } from '#lib/api.ts';

/** One system's measured generation speed, from the records imported with its takes. */
export type SpeedRow = System & {
	where: 'hosted' | 'local' | 'remote-gpu';
	access?: string;
	gpu?: string;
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
