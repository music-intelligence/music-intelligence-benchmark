// Typed access to the Go API (/api/*). Types mirror api/internal/server.

export type Area = 'create' | 'manipulate' | 'understand' | 'interact';
export type Weights = 'open' | 'closed' | 'announced' | 'pending';

export interface Family {
	code: string;
	slug: string;
	title: string;
	area: Area;
	status: 'active' | 'preparation' | 'retired';
	phase: string;
	summary: string;
	spec: string;
	tracks: string[];
}

export interface Experiment {
	id: string;
	taskId: string;
	task: string;
	status: 'draft' | 'active' | 'closed';
	systems: string[];
	outputs: number;
	votes: number;
	question: string;
	family: string;
	familySlug: string;
	/** pairwise: rated from votes; reference: answers scored against an answer key (F8). */
	kind: 'pairwise' | 'reference';
}

export interface System {
	id: string;
	name: string;
	provider: string;
	weights: Weights;
	meta: Record<string, unknown>;
	/** The model this system is a variant of, and the label that tells the variant apart. */
	model: string | null;
	modelName: string | null;
	variant: string | null;
	/** The model's release date (YYYY-MM-DD), when known. */
	released?: string | null;
	/** Its logo file in /logos: its own, else its model's, else its vendor's. */
	logo?: string | null;
	/** Its brand colour (#rrggbb), its model's or else its vendor's: the colour of its bars in charts. */
	color?: string | null;
	/** Its model's family ("Suno v6"), when it has one. */
	series?: string | null;
	/** The weights of every model in its family, each once. */
	seriesWeights?: Weights[];
}

export interface Vendor {
	id: string;
	name: string;
	meta: Record<string, any>;
	models: number;
}

export interface Model {
	id: string;
	vendor: string;
	name: string;
	weights: Weights;
	meta: Record<string, any>;
	variants: System[];
}

/** Where a system stands on an experiment's latest leaderboard. */
export interface Placement {
	system: string;
	experiment: string;
	task: string;
	familySlug: string;
	row: LeaderboardRow;
}

/** Where a system stands on a family's latest leaderboard. */
export interface FamilyPlacement {
	system: string;
	code: string;
	slug: string;
	title: string;
	row: LeaderboardRow;
}

/** "YuE2-3B": the model's name alone, for places that show the variant as a tag beside it (WeightsBadge). */
export function systemName(s: System | undefined, fallback = ''): string {
	return s ? (s.modelName ?? s.name) : fallback;
}

/** "YuE2-3B (Q8_0)": a name with its variant label in brackets, for plain text (titles, tooltips, share text). */
export const withVariant = (name: string, variant?: string | null) => (variant ? `${name} (${variant})` : name);

/** "YuE2-3B (Q8_0)": the model's name with the variant label in brackets, for plain text. */
export function systemLabel(s: System | undefined, fallback = ''): string {
	if (!s) return fallback;
	if (!s.modelName) return s.name;
	return s.variant ? `${s.modelName} (${s.variant})` : s.modelName;
}

/** Anchor of a variant on its model page. */
export const variantAnchor = (systemId: string) => 'v-' + systemId.replace(/[^a-z0-9]+/gi, '-');

/** A system's model page. */
export function systemHref(s: System | undefined, systemId: string): string {
	// The page opens at its top: the variant is named on the page, no need to jump to it.
	return s?.model ? `/models/${s.model}` : `/systems/${systemId}`;
}

/** Shown wherever a system is marked `duration: requested`. */
export const FIXED_LENGTH =
	'Cannot choose its own length or ending: it is told the task’s requested length and trimmed to it. The other systems decide when their songs end.';

export interface LeaderboardRow {
	system: string;
	rank: number | null;
	rating: number | null;
	ci_low?: number;
	ci_high?: number;
	rank_low?: number;
	rank_high?: number;
	battles: number;
	wins: number;
	losses: number;
	ties: number;
	both_bad: number;
	win_rate?: number;
}

export interface Leaderboard {
	experiment: Experiment;
	computedAt: string | null;
	method: string;
	votesRated: number;
	rows: LeaderboardRow[];
	systems: Record<string, System>;
}

/** Latest family board: one ranking pooled over all experiments of a benchmark. */
export interface FamilyBoard {
	computedAt: string;
	method: string;
	votesRated: number;
	experiments: string[];
	rows: LeaderboardRow[];
	systems: Record<string, System>;
}

export interface FamilyLeaderboard {
	family: Family;
	board: FamilyBoard | null;
	experiments: { experiment: Experiment; rows: LeaderboardRow[] }[];
	/** The same ranking from AI judges' votes only; never pooled with people's. */
	aiBoard: FamilyBoard | null;
	judges: { username: string; note: string; votes: number }[];
	/** Reference-scored experiments (F8): accuracy against an answer key, not ratings. */
	reference: ReferenceBoard[];
}

/** One condition of a reference-scored experiment for one system (written by `mib score`). */
export interface ReferenceCondition {
	supported: boolean;
	/** Items answered; 0 or missing: not run yet. */
	n?: number;
	estimate?: number;
	lo?: number;
	hi?: number;
	correct?: number;
	of?: number;
	abstained?: number;
	invalid?: number;
	by_type?: Record<string, { n: number; correct: number }>;
	by_split?: Record<string, { n: number; correct: number }>;
	controls?: { n: number; abstained: number };
}

export interface Interval {
	estimate: number;
	lo: number;
	hi: number;
	n: number;
}

export interface ReferenceBoard {
	experiment: string;
	computedAt: string | null;
	rows: {
		system: string;
		results: {
			conditions: Record<string, ReferenceCondition>;
			gap: Interval | null;
			uplift: Interval | null;
			model: string | null;
			model_versions: string[];
			reasoning: string | null;
			chance: number;
			items: { main: number; controls: number; public: number; hidden: number };
		};
	}[];
	systems: Record<string, System>;
}

export interface Me {
	username: string;
	bio: string;
	avatarUrl: string | null;
	createdAt: string;
	votes: number;
	/** Seconds spent listening in the battles they voted on, both songs together. */
	listenedS: number;
	/** person, service (an AI judge that votes through an agent with an API key), or guest
	 * (trying battles without an account: votes kept in this browser, never rated). */
	kind: 'person' | 'service' | 'guest';
	/** What a service account stands for ("GPT-6.2 sol in Codex CLI"). */
	note?: string;
	/** Present and true only for editors allowed to open /admin. */
	admin?: boolean;
	/** Experience from judging; never changes a vote's weight. */
	xp: XpInfo;
	/** Web and social links shown on the profile. */
	links: string[];
	/** Favourite models on the public profile: every system, only totals by kind of weights, or nothing. */
	tasteVisibility: TasteVisibility;
	achievements: EarnedAchievement[];
	/** The judge-profile answers in words, only when the judge chose to show them. */
	about?: { question: string; answers: string[] }[];
	/** Only on /me: a registered judge who hasn't answered or dismissed the judge questionnaire yet. */
	onboarding?: boolean;
	/** Only on /me: agreed to the current community rules (needed before the first battle). */
	rulesAccepted?: boolean;
	/** The newest rules version agreed to (0 for none). */
	rulesAgreed?: number;
}

/** The community rules (GET /rules). */
export interface Rules {
	version: number;
	rules: { title: string; text: string }[];
	note: string;
	/** What of a judge's votes is published, agreed together with the rules. */
	data: { title: string; text: string };
	/** What changed since the previous version. */
	changes: string;
}

export type TasteVisibility = 'full' | 'aggregate' | 'hidden';

export interface Achievement {
	code: string;
	title: string;
	description: string;
	xp: number;
	group: 'profile' | 'battles';
}

export interface EarnedAchievement extends Achievement {
	earnedAt: string;
}

export type CatalogKind = 'model' | 'app' | 'plugin' | 'library';
export type CatalogStatus = 'available' | 'preview' | 'announced' | 'research' | 'discontinued';

/** How a licence answers one use: allowed, with conditions, ask the maker, not allowed, or unclear. */
export type TermAnswer = 'yes' | 'conditions' | 'ask' | 'no' | 'unclear';
/** A model's licence terms, resolved at sync from benchmark/licences.yaml and its own exceptions. */
export interface ModelTerms {
	licence: { id: string; name: string; kind: 'permissive' | 'non-commercial' | 'custom'; url: string; summary: string; conditions: string[] };
	uses: { id: string; group: 'outputs' | 'model'; label: string; definition: string; answer: TermAnswer; note?: string; ref?: string; source?: string; exception?: boolean }[];
	note?: string;
	source?: string;
	as_of?: string | null;
}

/** A set of open weights people can download (a model's downloads): one repository or folder, with its precisions. */
export interface ModelDownload {
	id: string;
	format: 'safetensors' | 'gguf' | 'mlx' | 'checkpoint' | 'onnx' | 'other';
	by: 'maker' | 'community';
	publisher?: string;
	url: string;
	runs_with?: string[];
	precisions: { id: string; size_gb?: number; on_load?: boolean; for?: string; note?: string }[];
	memory?: string;
	licence?: string;
	gated?: boolean;
	note?: string;
	source?: string;
	as_of?: string;
}

/** One entry of the catalog (GET /catalog): a model, app, plugin or library. */
export interface CatalogEntry {
	id: string;
	name: string;
	vendor: string;
	vendorName: string;
	weights: Weights;
	kind: CatalogKind;
	status: CatalogStatus;
	/** What it does: benchmark family codes (F1, F5…). */
	capabilities: string[];
	meta: {
		description?: string;
		url?: string;
		released?: string;
		expected?: string;
		series?: string;
		licence?: string;
		features?: Record<string, FeatureClaim>;
		specs?: Record<string, SpecClaim>;
		access?: Access[];
		rights?: Rights;
		pricing?: Pricing;
		/** Open weights to download: maker's sets, the ones MIB runs, and the most used community conversions. */
		downloads?: ModelDownload[];
		/** What its weights' licence allows, use by use. */
		terms?: ModelTerms;
		more_downloads?: { label: string; url: string }[];
		/** When its declaration was first and last committed (ISO 8601), set by mib sync from git. */
		added?: string;
		updated?: string;
	};
	/** Families where MIB has benchmarked one of its variants. */
	benchmarked: string[];
	/** By family code: its best-rated variant on that family's latest leaderboard. */
	ratings: Record<string, { rating: number; rank: number | null; system: string }>;
	/** Its logo file in /logos: the model's own, else its vendor's. */
	logo?: string | null;
}

/** The judge questionnaire (GET/PUT /me/profile): stable ids, answers private to the judge. */
export interface JudgeQuestion {
	id: string;
	title: string;
	multi: boolean;
	options: { id: string; label: string; native?: string }[];
	achievement: string;
	/** Too many options for chips (languages): picked by searching. */
	search?: boolean;
}

export type JudgeAnswers = Record<string, string | string[]>;

export interface JudgeProfile {
	questionnaire: string;
	questions: JudgeQuestion[];
	answers: JudgeAnswers;
	onboarded: boolean;
	/** Whether the answers show on the judge's public profile. */
	public: boolean;
	/** After a save: achievements it earned. */
	earned?: Achievement[];
}

/** XP total and level; `from` is where the level starts, `next` where the next begins (null at the top). */
export interface XpInfo {
	total: number;
	level: number;
	title: string;
	from: number;
	next: number | null;
}

/** One row of the Judges board: XP and battles in the period, level from all-time XP. */
export interface JudgeRow {
	rank: number;
	username: string;
	avatarUrl: string | null;
	note?: string;
	xp: number;
	battles: number;
	level: XpInfo;
}

export interface JudgesBoard {
	period: 'week' | 'month' | 'all';
	people: JudgeRow[];
	ai: JudgeRow[];
	levels: { level: number; title: string; xp: number }[];
}

/** What a service reports it actually used for one take (it may rewrite the request). */
export interface Used {
	title: string | null;
	style: string | null;
	lyrics: string | null;
	style_changed: boolean | null;
	/** true/false when lyrics were supplied; 'written' when the service wrote its own. */
	lyrics_changed: boolean | 'written' | null;
}

export interface AdminSide {
	output: string;
	system: string;
	name: string;
	take: number;
	durationS: number;
	audioUrl: string;
	model: string;
	used: Used | null;
}

export interface AdminBattle {
	id: string;
	experiment: string;
	brief: string;
	briefTitle: string;
	prompt: string;
	lyrics: string | null;
	user: string;
	userKind: 'person' | 'service' | 'guest';
	createdAt: string;
	votedAt: string | null;
	unlistenable: 'a' | 'b' | 'both' | null;
	/** Why the judge chose as they did, in their own words. */
	comment: string | null;
	/** open: dealt and still returned to its judge; skipped: Skip pressed, that pair never comes back; put_back: New battle or changed preferences, the pair may come back; abandoned: unanswered for over an hour, may come back. */
	status: 'voted' | 'skipped' | 'put_back' | 'open' | 'abandoned';
	choice: 'a' | 'b' | 'tie' | 'both_bad' | null;
	adherence: 'a' | 'b' | 'tie' | null;
	reasons: string[];
	listenA: number | null;
	listenB: number | null;
	/** What the web player played of each track, from the vote; null for older votes and AI judges. */
	listening: Listening | null;
	a: AdminSide;
	b: AdminSide;
}

/** A stretch of a track, in seconds. */
export type Span = [from: number, to: number];
/** A stretch as it was played: from, to (seconds) and when it started (Unix ms). */
export type PlayedSpan = [from: number, to: number, at: number];
/** What a person played of each track in a battle: the merged stretches heard, and every stretch in play order. */
export type Listening = Partial<Record<'a' | 'b' | 'mix', { heard?: Span[]; trail?: PlayedSpan[] }>>;

export interface AdminBattleLog {
	counts: { experiment: string; total: number; voted: number; open: number; skipped: number; putBack: number; abandoned: number; voters: number }[];
	battles: AdminBattle[];
	next: string | null;
}

/** A provider people can sign in with (only those the server has keys for). */
export interface SocialProvider {
	id: 'github' | 'google' | 'spotify';
	name: string;
}

/** A GitHub, Google or Spotify account linked to the signed-in judge. */
export interface Identity {
	provider: SocialProvider['id'];
	name: string;
	account: string;
	createdAt: string;
	lastUsedAt: string | null;
}

/** A new judge back from a provider, choosing a username. */
export interface PendingSignup {
	provider: SocialProvider['id'];
	providerName: string;
	account: string;
	suggested: string;
	next: string;
}

export interface Passkey {
	id: string;
	name: string;
	createdAt: string;
	lastUsedAt: string | null;
}

export interface Battle {
	id: string;
	experiment: string;
	/** Task title (e.g. Lyrics-to-song) and its benchmark's slug, for the leaderboard link. */
	task: string;
	familySlug: string;
	brief: {
		title?: string;
		prompt?: string;
		lyrics?: string;
		language?: string;
		vocals?: string;
		genres?: string[];
		/** Tasks on finished audio (separation): the song both sides were made from, to play beside them. */
		mix?: { url: string; durationS: number; peaks?: number[] };
		/** Score-to-music: the score both sides render, as ABC, and MIB's plain rendering of it (the experiment's reference). */
		score?: { abc: string; reference?: { url: string; durationS: number; peaks?: number[] } };
	};
	a: { url: string; durationS: number; peaks?: number[] };
	b: { url: string; durationS: number; peaks?: number[] };
	protocol: {
		question: string;
		choices: string[];
		reasons: string[];
		/** How to judge, in plain words: shown above the battle. */
		guide?: JudgeGuide;
		/** Second required question, rated on its own (adherence to the request). */
		secondary?: { id: string; question: string; choices: string[] };
		rules: { require_listen_seconds: number; unlistenable_listen_seconds?: number };
	};
}

/** A protocol's "How to judge": what the sides are, what good sounds like, each reason in a sentence. */
export interface JudgeGuide {
	summary: string;
	good?: string[];
	reasons?: Record<string, string>;
	tip?: string;
}

export interface Reveal {
	/** name is the model's; variant the label that tells this system apart ("Q8_0"). */
	a: { id: string; name: string; weights: Weights; logo?: string | null; variant?: string | null };
	b: { id: string; name: string; weights: Weights; logo?: string | null; variant?: string | null };
	/** Achievements the vote earned (only in the vote's response). */
	achievements?: Achievement[];
}

export class ApiError extends Error {
	constructor(
		public status: number,
		public code: string,
		message: string
	) {
		super(message);
	}
}

type Fetch = typeof fetch;

/** Call the API. Pass SvelteKit's `fetch` inside load functions. */
export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}, f: Fetch = fetch): Promise<T> {
	const { json, ...rest } = init;
	const headers = new Headers(rest.headers);
	if (json !== undefined) headers.set('Content-Type', 'application/json');
	const res = await f(`/api${path}`, { ...rest, headers, body: json !== undefined ? JSON.stringify(json) : rest.body });
	if (!res.ok) {
		let code = 'error';
		let message = `Request failed (${res.status})`;
		try {
			const body = await res.json();
			code = body.code ?? code;
			message = body.error ?? message;
		} catch {
			/* not JSON */
		}
		throw new ApiError(res.status, code, message);
	}
	if (res.status === 204 || res.headers.get('content-length') === '0') return undefined as T;
	const text = await res.text();
	return (text ? JSON.parse(text) : undefined) as T;
}

export const AREA_LABEL: Record<Area, string> = {
	create: 'Create',
	manipulate: 'Manipulate',
	understand: 'Understand',
	interact: 'Interact'
};

export const WEIGHTS_LABEL: Record<Weights, string> = {
	open: 'Open weights',
	closed: 'Closed',
	announced: 'Announced',
	pending: 'Pending'
};

/** A family's weights as one badge: the shared kind, or "mixed" when its models differ. */
export type FamilyWeights = Weights | 'mixed';
export function familyWeights(ws: Weights[]): FamilyWeights {
	const kinds = [...new Set(ws.filter((w) => w !== 'pending'))];
	return kinds.length === 1 ? kinds[0] : kinds.length ? 'mixed' : 'pending';
}
/** What a mixed family contains, in words, for the badge's tooltip. */
export function mixedText(ws: Weights[]): string {
	const words: Partial<Record<Weights, string>> = { open: 'some have open weights', closed: 'some are closed', announced: 'some are announced but not out yet' };
	const parts = (['open', 'closed', 'announced'] as Weights[]).filter((w) => ws.includes(w)).map((w) => words[w]!);
	const last = parts.pop();
	return `In this family, ${parts.length ? `${parts.join(', ')} and ${last}` : last}.`;
}

// ── Brief explorer ──────────────────────────────────────────────────────────

export interface BriefRelease {
	version: string;
	frozen: string | null;
	count: number;
}

export interface BriefPool {
	id: string;
	title: string;
	description: string;
	source: { url?: string; data?: string; license?: string };
	count: number;
	releases: BriefRelease[];
}

/** An experiment with the brief set it generates for. */
export interface BriefTask {
	id: string;
	title: string;
	family: string;
	familyName: string;
	familySlug: string;
	pool: string;
	release: string;
	/** Brief fields the systems receive (task.inputs.supplied). */
	supplied: string[];
}

export interface BriefExperiment {
	id: string;
	task: string;
	taskId: string;
	status: Experiment['status'];
	systems: string[];
	outputsPerBrief: number;
	pool: string;
	release: string;
	/** false: the release does not exist yet, so every brief in the pool is planned. */
	released: boolean;
	expected: number;
	takesBySystem: Record<string, number>;
}

export interface Coverage {
	expected: number;
	imported: number;
	failed: number;
	/** Systems with at least one imported take, and systems the experiment plans. */
	systems: number;
	planned: number;
}

export interface BriefSummary {
	id: string;
	pool: string;
	title: string;
	prompt: string;
	language: string;
	genres: string[];
	vocals: string;
	lyrics: boolean;
	releases: string[];
	coverage: Record<string, Coverage>;
}

export interface BriefTake {
	system: string;
	take: number;
	/** generated: made on this machine (mib's manifest), not imported yet. */
	status: 'imported' | 'generated' | 'failed';
	duration?: number;
	note?: string;
	audioUrl?: string;
	modelVersion?: string;
	/** Votes on this take, and how many marked it unlistenable. */
	votes?: number;
	unlistenable?: number;
}

/** One take in full, for editors (GET /admin/take). */
export interface AdminTake {
	experiment: { id: string; task: string; status: string };
	brief: { id: string; title: string; prompt: string; meta: Record<string, any> };
	system?: System;
	systemId: string;
	take: number;
	status: 'imported' | 'generated' | 'failed' | 'missing';
	failure?: string;
	output?: {
		audioUrl: string;
		durationS: number;
		lufs: number | null;
		sourceSha256: string;
		audioKey: string;
		importedAt: string;
		meta: Record<string, any>;
		votes: number;
		unlistenable: number;
	};
	/** mib's generation record from disk, for a take not imported yet. */
	record?: Record<string, any>;
	/** Votes on this take that came with a comment, newest first. */
	comments?: TakeComment[];
}

export interface TakeComment {
	user: string;
	userKind: 'person' | 'service' | 'guest';
	/** What the vote meant for this take. */
	outcome: 'won' | 'lost' | 'tie' | 'both_bad' | 'unlistenable';
	comment: string;
	votedAt: string;
}

export interface AdminKey {
	id: string;
	/** The key's first characters, to tell keys apart; the key itself is shown once. */
	prefix: string;
	createdAt: string;
	lastUsedAt: string | null;
	revokedAt: string | null;
}

export interface AdminUser {
	id: string;
	username: string;
	kind: 'person' | 'service' | 'guest';
	note: string;
	admin: boolean;
	createdAt: string;
	votes: number;
	lastVoteAt: string | null;
	passkeys: number;
	keys: AdminKey[];
}

export const CHOICE_LABEL: Record<string, string> = { a: 'A is better', b: 'B is better', tie: 'About the same', both_bad: 'Both are bad' };

/** A battle's public page: its id as 32 hex digits. */
export const battleHref = (id: string) => `/battle/${id.replaceAll('-', '')}`;
/** A battle's editor page. */
export const adminBattleHref = (id: string) => `/admin/battles/${id.replaceAll('-', '')}`;

/** One battle as anyone may see it (GET /battles/{id}). Once voted on, the
 * systems that made the songs are named (reveal) for everyone. */
export interface PublicBattle {
	id: string;
	experiment: string;
	experimentStatus: string;
	task: string;
	familySlug: string;
	user: string;
	userKind: 'person' | 'service' | 'guest';
	mine: boolean;
	status: 'voted' | 'open' | 'skipped' | 'put_back' | 'abandoned';
	createdAt: string;
	votedAt: string | null;
	choice: 'a' | 'b' | 'tie' | 'both_bad' | null;
	adherence: 'a' | 'b' | 'tie' | null;
	reasons: string[];
	unlistenable: 'a' | 'b' | 'both' | null;
	/** An AI judge's written reasoning, once it voted. People's comments are for editors only. */
	comment?: string;
	/** The request and both songs; present for voted battles, and for the judge's own. */
	battle: Battle | null;
	reveal: Reveal | null;
}

/** Open data (/data): aggregates of counted votes, people's and AI judges' apart, never guests'. CC BY 4.0. */
export interface DataOutcomes {
	votes: number;
	won?: number;
	lost?: number;
	/** Slices: votes where one song was chosen. */
	decisive?: number;
	ties: number;
	bothBad: number;
	/** Systems: its song marked unlistenable; slices: votes with any song marked. */
	unlistenable: number;
	followsWon: number;
	followsOf: number;
	/** Mean seconds listened to one song. */
	listenS: number;
}
export interface DataReport {
	updated: string;
	licence: string;
	sliceMin: number;
	sliceJudges: number;
	totals: { votes: number; aiVotes: number; judges: number; aiJudges: number; takes: number; briefs: number; systems: number; experiments: number };
	weeks: { week: string; votes: number; aiVotes: number }[];
	experiments: {
		id: string;
		task: string;
		family: string;
		status: string;
		briefs: string;
		planned: number;
		takes: number;
		votes: number;
		aiVotes: number;
		systems: { id: string; name: string; takes: number; people: DataOutcomes; ai: DataOutcomes }[];
		slices: { kind: 'language' | 'prompt_style'; value: string; shown: boolean; data?: DataOutcomes }[];
	}[];
}

/** Admin → Planner: one experiment's brief × system × take grid and what is left to generate. */
export type PlanStatus = 'imported' | 'generated' | 'failed' | 'todo';
export interface PlanTake {
	take: number;
	status: PlanStatus;
	note?: string;
}
export interface PlanSystem {
	id: string;
	name: string;
	/** Takes per brief. */
	takes: number;
	verified: boolean;
	imported: number;
	generated: number;
	failed: number;
	todo: number;
}
export interface PlanExperiment {
	id: string;
	task: string;
	taskId: string;
	status: string;
	pool: string;
	release: string;
	released: boolean;
	outputsPerBrief: number;
	systems: PlanSystem[];
	briefs: { id: string; title: string }[];
	/** brief → system → takes */
	grid: Record<string, Record<string, PlanTake[]>>;
	/** Systems outside the experiment; route: 'task' (generator set up for this task), 'default' (a generator, not for this task) or 'none'. */
	candidates: { id: string; name: string; route: 'task' | 'default' | 'none'; verified: boolean }[];
}

/** A row of Admin → Takes: one imported take and how it fared in voted battles (guests' votes included). */
export interface AdminTakeRow {
	experiment: string;
	task: string;
	brief: string;
	briefTitle: string;
	system: string;
	systemName: string;
	take: number;
	durationS: number;
	importedAt: string;
	votes: number;
	guestVotes: number;
	wins: number;
	losses: number;
	ties: number;
	bothBad: number;
	unlistenable: number;
	adherenceWins: number;
	adherenceVotes: number;
	/** Seconds judges spent listening to it, over its voted battles. */
	listenedS: number;
	/** Voted battles that recorded a listening time, for the average. */
	listens: number;
	/** Technical check flags; null when the take was not checked. */
	flags: string[] | null;
}

/** Path of a take's editor page; the system id's slash becomes "__". */
export const takeHref = (brief: string, experiment: string, system: string, take: number) =>
	`/admin/briefs/${brief}/${experiment}/${system.replace('/', '__')}/${take}`;

export interface BriefDetail {
	brief: { id: string; pool: string; title: string; prompt: string; sha256: string; meta: Record<string, any> };
	pool: BriefPool | null;
	releases: string[];
	experiments: (BriefExperiment & { takes: BriefTake[]; listenable: boolean })[];
	systems: Record<string, System>;
}

export type CoverageState = 'complete' | 'partial' | 'failed' | 'none';

/** complete: every take imported or recorded as failed; failed: complete, with failures. */
export function coverageState(c: Coverage): CoverageState {
	if (c.imported + c.failed >= c.expected) return c.failed ? 'failed' : 'complete';
	return c.imported + c.failed > 0 ? 'partial' : 'none';
}

export const COVERAGE_LABEL: Record<CoverageState, string> = {
	complete: 'Generated',
	failed: 'Done, with failures',
	partial: 'Partly generated',
	none: 'Not generated'
};

export const LANGUAGE_LABEL: Record<string, string> = {
	en: 'English', fr: 'French', es: 'Spanish', de: 'German', cs: 'Czech', ja: 'Japanese',
	zh: 'Mandarin', pt: 'Portuguese', ru: 'Russian', ko: 'Korean', it: 'Italian', la: 'Latin'
};

export const genreLabel = (id: string) => (id.charAt(0).toUpperCase() + id.slice(1)).replaceAll('-', ' ');

/** How one system fared in one judge's own votes. */
export interface Preference {
	system: string;
	name: string;
	weights: Weights;
	logo?: string | null;
	variant?: string | null;
	battles: number;
	wins: number;
	ties: number;
	losses: number;
	bothBad: number;
	/** (wins + ties/2) / battles: the share of its battles it won. */
	score: number;
}

/** One judge's own ranking in one benchmark: their taste, not a rating. */
export interface TasteBoard {
	family: string;
	slug: string;
	title: string;
	votes: number;
	systems: Preference[];
}

/** One of your votes (GET /me/battles), with both systems named. */
export interface HistoryItem {
	id: string;
	votedAt: string;
	experiment: string;
	task: string;
	brief: string;
	briefTitle: string;
	choice: 'a' | 'b' | 'tie' | 'both_bad';
	adherence: string | null;
	unlistenable: string | null;
	/** What made the difference: the vote's reason tags. */
	reasons: string[];
	/** An AI judge's written reasoning, in its public list only. */
	comment?: string;
	a: Reveal['a'];
	b: Reveal['b'];
}

/** An app (ChatGPT, …) connected through OAuth to vote via MCP, as me or as an AI judge I connected. */
export interface Connection {
	id: string;
	app: string;
	account: string;
	kind: 'person' | 'service';
	createdAt: string;
	lastUsedAt: string | null;
}

/** An account the consent page offers: yourself, or (for editors) an AI judge. */
export interface OAuthAccount {
	id: string;
	username: string;
	kind: 'person' | 'service';
	note?: string;
}

// ── Capabilities and model profiles ───────────────────────────

export type Support = 'yes' | 'partial' | 'no' | 'planned';
export type Evidence = 'maker' | 'mib' | 'community';
export type Access = 'web' | 'desktop' | 'mobile' | 'plugin' | 'api' | 'mcp' | 'weights' | 'source';

/** A declared feature: a bare status, or one with its note, source and evidence. */
export type FeatureClaim = Support | { status: Support; note?: string; source?: string; evidence?: Evidence; via?: string[] };
export type SpecValue = string | number | string[];
export type SpecClaim = SpecValue | { value: SpecValue; note?: string; source?: string; evidence?: Evidence };

export interface Rights {
	commercial?: 'yes' | 'paid-plans' | 'no' | 'unknown';
	ownership?: string;
	note?: string;
	source?: string;
	as_of?: string;
}
export interface Pricing {
	free?: boolean;
	summary?: string;
	source?: string;
	as_of: string;
}

export interface CapabilityGroup {
	id: string;
	label: string;
}
export interface Capability {
	id: string;
	kind: 'feature' | 'spec';
	group: string;
	label: string;
	definition: string;
	families: string[];
	type?: 'duration' | 'text' | 'number' | 'list';
	unit?: string;
}
export interface CapabilityRegistry {
	groups: CapabilityGroup[];
	features: Capability[];
	specs: Capability[];
}

export interface Verification {
	feature: string;
	system: string;
	experiment: string;
	task: string;
	familySlug: string;
	outputs: number;
}
export interface Observation {
	system: string;
	outputs: number;
	minS: number;
	medianS: number;
	maxS: number;
	lossless: number;
	lossy: string[];
	sampleRates: number[];
	channels: number[];
	lufs: number | null;
	requested: boolean;
	/** Technical checks: takes checked, the thresholds' version, and how many takes each check flagged. */
	checked: number;
	checksVersion?: number;
	flags: Record<string, number>;
}
export interface Opponent {
	id: string;
	name: string;
	model: boolean;
	logo: string | null;
	wins: number;
	losses: number;
	ties: number;
}
export interface Relation {
	type: 'succeeds' | 'succeeded-by' | 'based-on' | 'basis-for' | 'uses' | 'used-by' | 'alternative-to';
	id: string;
	name: string;
	vendorName: string;
	logo: string | null;
	note: string | null;
}
export type InterestStatus = 'using' | 'tried' | 'want';
export interface Community {
	using: number;
	tried: number;
	want: number;
	requests: number;
	mine: { status: InterestStatus | null; request: boolean } | null;
}
export interface ModelProfile {
	verified: Verification[];
	observed: Observation[];
	headToHead: Opponent[];
	relations: Relation[];
	community: Community;
}

/** A feature claim as { status, … }. */
export function featureClaim(c: FeatureClaim | undefined): { status: Support; note?: string; source?: string; evidence?: Evidence } | null {
	if (c == null) return null;
	return typeof c === 'string' ? { status: c } : c;
}
export function specClaim(c: SpecClaim | undefined): { value: SpecValue; note?: string; source?: string; evidence?: Evidence } | null {
	if (c == null) return null;
	return typeof c === 'object' && !Array.isArray(c) ? c : { value: c };
}
/** A spec value in words: 600 s as "10 min", 48000 Hz as "48 kHz". */
export function specText(cap: Capability | undefined, v: SpecValue): string {
	if (Array.isArray(v)) return v.join(', ');
	if (typeof v === 'number' && cap?.type === 'duration') return durationText(v);
	if (typeof v === 'number' && cap?.unit === 'Hz') return v >= 1000 ? `${+(v / 1000).toFixed(1)} kHz` : `${v} Hz`;
	return String(v) + (cap?.unit && typeof v === 'number' ? ` ${cap.unit}` : '');
}
export function durationText(s: number): string {
	s = Math.round(s);
	if (s < 60) return `${s} s`;
	const m = Math.floor(s / 60);
	const r = s % 60;
	return r ? `${m}:${String(r).padStart(2, '0')}` : `${m} min`;
}

export const SUPPORT_LABEL: Record<Support, string> = { yes: 'Yes', partial: 'Partly', no: 'No', planned: 'Planned' };
export const ACCESS_LABEL: Record<Access, string> = {
	web: 'Web app',
	desktop: 'Desktop app',
	mobile: 'Mobile app',
	plugin: 'Plugin',
	api: 'API',
	mcp: 'MCP server',
	weights: 'Open weights',
	source: 'Source code'
};
/** Plain words for a licence answer, with a mark so the answer never rests on colour alone. */
export const TERM_LABEL: Record<TermAnswer, { mark: string; text: string }> = {
	yes: { mark: '✓', text: 'Allowed' },
	conditions: { mark: '✓', text: 'With conditions' },
	ask: { mark: '!', text: 'Needs a separate licence' },
	no: { mark: '✕', text: 'Not allowed' },
	unclear: { mark: '?', text: 'Unclear' }
};
export const LICENCE_KIND: Record<ModelTerms['licence']['kind'], string> = {
	permissive: 'Permissive',
	'non-commercial': 'Non-commercial',
	custom: 'Maker’s own licence'
};

export const STATUS_LABEL: Record<CatalogStatus, string> = {
	available: 'Available',
	preview: 'Preview',
	announced: 'Announced',
	research: 'Research only',
	discontinued: 'Discontinued'
};

/** MIB's own evidence by feature: the tasks whose outputs used it, plus what the received audio showed. */
export function mibEvidence(p: ModelProfile): Map<string, string[]> {
	const out = new Map<string, string[]>();
	const add = (f: string, why: string) => out.set(f, [...new Set([...(out.get(f) ?? []), why])]);
	for (const v of p.verified) add(v.feature, v.task);
	if (p.observed.some((o) => o.channels.includes(2))) add('stereo', 'the audio MIB received');
	if (p.observed.some((o) => o.lossless > 0)) add('lossless', 'the audio MIB received');
	return out;
}

/** A feature as a profile shows it: the declared status (or yes, when MIB saw it used) and where that comes from; null when unknown. */
export function featureState(
	features: Record<string, FeatureClaim> | undefined,
	mib: Map<string, string[]>,
	id: string
): { status: Support; evidence: Evidence; note?: string; source?: string; mib?: string[] } | null {
	const claim = featureClaim(features?.[id]);
	const ver = mib.get(id);
	if (!claim && !ver) return null;
	const status = claim?.status ?? 'yes';
	return { status, evidence: ver && status !== 'no' ? 'mib' : (claim?.evidence ?? 'maker'), note: claim?.note, source: claim?.source, mib: ver };
}

/** A model family's address part: "Suno v6" → "suno-v6". */
export const seriesSlug = (name: string) =>
	name
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '');
/** A model family's page. */
export const seriesHref = (name: string) => `/model-families/${seriesSlug(name)}`;
