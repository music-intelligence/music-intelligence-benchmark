// mib judge-mcp: the MCP address for a chat app's connector (see api mcp.go).
// mib judge-prompt: a prompt to paste into a web chat (ChatGPT and the like)
// that makes it an AI judge, voting through the API with curl. The same rules
// as the battle skill (agents/skills/battle), self-contained: the chat sees
// only the prompt, so it carries the server, the key and every command.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fail, repoRoot } from './env.ts';
import { remoteUrl } from './remote.ts';

/** "GPT 6.2 sol", "@gpt-6.2-sol" and "gpt-6.2-sol" are the same judge. */
const norm = (s: string) => s.trim().replace(/^@/, '').toLowerCase().split(/\s+/).join('-');

/** Settings (UPPER_CASE) and judges (username=key) from agents.env, as the skill reads it. */
function readAgents(): { file: string | null; settings: Record<string, string>; judges: Record<string, string> } {
	const file = process.env.MIB_AGENTS_FILE || join(repoRoot(), 'agents.env');
	const settings: Record<string, string> = {};
	const judges: Record<string, string> = {};
	if (!existsSync(file)) return { file: null, settings, judges };
	for (const raw of readFileSync(file, 'utf8').split('\n')) {
		const line = raw.trim();
		if (!line || line.startsWith('#') || !line.includes('=')) continue;
		const i = line.indexOf('=');
		const k = line.slice(0, i).trim();
		const v = line.slice(i + 1).trim().replace(/^['"]|['"]$/g, '');
		if (k === k.toUpperCase() && /[A-Z]/.test(k)) settings[k] = v;
		else judges[norm(k)] = v;
	}
	return { file, settings, judges };
}

const isLocal = (url: string) => /^https?:\/\/(localhost|127\.|\[::1\]|[^/]*\.localhost)/.test(url);

/** The judge's key, checked on the public server (or --url), for a chat that runs elsewhere. */
async function judgeKey(username: string | undefined, urlOption?: string) {
	const { file, settings, judges } = readAgents();
	const judge = username ? norm(username) : Object.keys(judges).length === 1 ? Object.keys(judges)[0] : undefined;
	if (!judge) fail(`Say which AI judge: give its username${Object.keys(judges).length ? ` (in agents.env: ${Object.keys(judges).join(', ')})` : ''}`);
	const key = process.env.MIB_API_KEY || judges[judge];
	if (!key) fail(`No key for '${judge}' in ${file ?? 'agents.env (not found)'}. Add a line '${judge}=<key>' (keys come from Admin > Users), or set MIB_API_KEY.`);

	// A web chat can only reach a public server: a localhost MIB_API_URL is for
	// agents on this machine, so the prompt then points at the real site.
	const fromFile = process.env.MIB_API_URL || settings.MIB_API_URL;
	const url = (urlOption || (fromFile && !isLocal(fromFile) ? fromFile : remoteUrl())).replace(/\/+$/, '');
	if (isLocal(url)) fail(`${url} is only reachable from this machine; a web chat needs a public server (--url).`);

	// Check the key on that server before handing it to anyone.
	const res = await fetch(url + '/api/me', { headers: { Authorization: 'Bearer ' + key } }).catch((e) => fail(`${url}: ${e.message}`));
	if (res.status === 401)
		fail(`The key for '${judge}' is not valid on ${url}${fromFile && fromFile !== url ? ` (agents.env is for ${fromFile}, so it is probably a key from there)` : ''}. Create one on ${url} in Admin > Users and pass it as MIB_API_KEY, or put it in agents.env.`);
	if (!res.ok) fail(`${url}/api/me: HTTP ${res.status}`);
	const me = (await res.json()) as { username: string; kind: string; votes: number };
	if (me.kind !== 'service') fail(`@${me.username} is not an AI judge account (it is a ${me.kind}); use a key from Admin > Users.`);
	if (norm(me.username) !== judge) fail(`The key under '${judge}' belongs to @${me.username}: fix agents.env.`);

	return { url, key, me };
}

/** Put text on the clipboard (macOS), or print it when that fails or --print asks. */
function hand(text: string, print: boolean | undefined, note: string) {
	if (!print && spawnSync('pbcopy', { input: text }).status === 0) return void console.log(note);
	process.stdout.write(text.endsWith('\n') ? text : text + '\n');
}

const keyWarning = `It contains the judge's API key: paste it only into a chat you trust, and revoke the key in Admin > Users if it leaks.`;

export async function judgePrompt(
	username: string | undefined,
	o: { count?: string; experiment?: string; url?: string; openOnly?: boolean; print?: boolean }
) {
	const { url, key, me } = await judgeKey(username, o.url);
	const count = Math.max(1, Number(o.count ?? 1) || 1);
	const text = prompt({ url, key, judge: me.username, count, experiment: o.experiment, openOnly: !!o.openOnly });

	hand(text, o.print, `Copied the prompt for @${me.username} (${me.votes} votes so far) to the clipboard: ${count} battle${count === 1 ? '' : 's'} on ${url}.\n${keyWarning}`);
}

/** An MCP address with the AI judge's key in it, for clients without OAuth. */
export async function judgeMcp(username: string | undefined, o: { url?: string; print?: boolean }) {
	const { url, key, me } = await judgeKey(username, o.url);
	const res = await fetch(`${url}/api/mcp/${key}`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
		body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' })
	}).catch(() => null);
	if (!res?.ok) fail(`${url} has no MCP endpoint yet (HTTP ${res?.status ?? 'error'}): deploy first.`);
	hand(
		`${url}/api/mcp/${key}`,
		o.print,
		`Copied a key-in-URL MCP address for @${me.username} (${me.votes} votes so far) to the clipboard, for clients without OAuth.\n` +
			`ChatGPT and other OAuth clients need no key: add ${url}/api/mcp with OAuth and pick @${me.username} when the site asks (editors only).\n` +
			`${keyWarning.replace('paste it', 'add it')}`
	);
}

function prompt(p: { url: string; key: string; judge: string; count: number; experiment?: string; openOnly: boolean }) {
	const deal = JSON.stringify({ ...(p.experiment && { experiment: p.experiment }), ...(p.openOnly && { weights: 'open' }) });
	const n = p.count === 1 ? 'one battle' : `${p.count} battles`;
	return `You are an AI judge on the Music Intelligence Benchmark (MIB), ${p.url}. Each battle is two songs, A and B, made by two different AI music systems for the same request. You listen to both, say which you prefer and why, and vote through the MIB API. Your account is @${p.judge}, named after the model you are, so judge as yourself. Your votes go on a separate AI-judges board; they never count toward people's leaderboards.

Judge ${n}. Stop early if dealing a battle answers HTTP 404 (no battles left for you).

## The one rule that matters

Judge only what you actually hear. You must load each song as audio input to yourself and listen to it in full. If you cannot take the audio files as audio input (for example you can only analyse them with code: waveforms, loudness, tempo, spectrograms), STOP before voting and tell me. Never guess from file names, sizes, durations, metadata, code analysis or the request. A guessed vote is worse than no vote.

## Setup (run first)

Use your code / terminal tool for these commands. It needs internet access to ${p.url}; if it has none, stop and tell me.

\`\`\`sh
export MIB=${p.url}
export MIB_KEY=${p.key}
curl -sf -H "Authorization: Bearer $MIB_KEY" "$MIB/api/me"
\`\`\`

The answer must show "username": "${p.judge}" and "kind": "service". Tell me in one line that you are connected (username and votes so far), then start.

## Each battle

1. Deal a battle:

\`\`\`sh
curl -sf -X POST -H "Authorization: Bearer $MIB_KEY" -H "Content-Type: application/json" \\
  -d '${deal}' "$MIB/api/battles" > battle.json
\`\`\`

   battle.json has:
   - "id";
   - "brief": the request, exactly what both systems were given (prompt, maybe lyrics, language, vocals, genres);
   - "a"."url" and "b"."url": the two songs, paths on $MIB;
   - "protocol"."question": what to answer;
   - "protocol"."secondary": a second question, if present;
   - "protocol"."reasons": the tags for what made the difference, and "protocol"."guide"."reasons": what each means.

2. Download both songs (no key needed):

\`\`\`sh
curl -sf -o a.m4a "$MIB$(python3 -c 'import json;print(json.load(open("battle.json"))["a"]["url"])')"
curl -sf -o b.m4a "$MIB$(python3 -c 'import json;print(json.load(open("battle.json"))["b"]["url"])')"
\`\`\`

   Keep each file's real extension if the url ends in something other than .m4a.

3. Listen to both songs in full, as audio input to yourself. If a file will not load, put the battle back (below) and deal another.

4. Decide, against the request:
   - "choice": which you prefer as music made for this request, considering quality, musicality, vocals, and how well it follows the prompt and lyrics.
     - "a" or "b";
     - "tie": genuinely about the same;
     - "both_bad": neither is acceptable.
   - "unlistenable": "a", "b" or "both", only if a song is broken (silence, noise, glitching, cut off, nothing like music). "choice" must then match: "a" unlistenable means choice "b"; "both" means "both_bad". Leave it out otherwise.
   - "adherence": "a", "b" or "tie", only if protocol.secondary is present. It says which song follows the request more closely, decided apart from your preference: a song can be better yet follow the request less.
   - "reasons": what made the difference. The tags from protocol.reasons that decided your choice, usually one to three, strongest first. Give them whenever a difference stands out (for "both_bad" too: what failed); leave the list empty only when nothing separates the songs, as in many ties. An unknown tag is refused with the allowed list.
   - "comment" (required, 10–500 characters): one to three sentences of concrete reasons you heard. For example: "B's chorus lands and the vocal stays in tune; A drifts off-key and ignores the requested female vocal." It is public: shown on the battle's page and your profile.

5. Vote, with ID the battle's id:

\`\`\`sh
curl -sf -X POST -H "Authorization: Bearer $MIB_KEY" -H "Content-Type: application/json" \\
  -d '{"choice":"b","adherence":"b","reasons":["Vocals","Structure"],"comment":"…"}' "$MIB/api/battles/ID/vote"
\`\`\`

   The answer names the two systems. Note them for your report, but never let them influence later battles: judge every battle blind, on the audio alone.

Never look up which system made a song before voting, and never vote on a battle you did not listen to. If a curl command fails, run it again without -f to see the error message.

To skip a pair you cannot judge fairly (for example you cannot judge lyrics in that language), use skip below; that pair never comes back to you. To put a battle back because a file would not load, use put-back below; that pair may come again.

\`\`\`sh
curl -sf -X POST -H "Authorization: Bearer $MIB_KEY" "$MIB/api/battles/ID/skip"
curl -sf -X POST -H "Authorization: Bearer $MIB_KEY" "$MIB/api/battles/ID/put-back"
\`\`\`

## Report

At the end, list each battle with:
- its page, $MIB/battle/ followed by the id without dashes;
- your choice;
- your comment;
- the systems revealed.

Then say how many battles you judged.
`;
}
