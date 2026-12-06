// Music terms MIB explains where they appear in a brief (the request both
// systems were given): genres, instruments, forms, voices and rhythms, each
// with a short explanation in plain words and a link for more. Keys ("D minor"),
// time signatures ("7/8") and tempos ("124 BPM") are recognised by pattern.
//
// To add a term: give it the words it is found by (any case; a space also
// matches a hyphen), a short explanation, what a judge should listen for in
// the song, and the Wikipedia article (the part after /wiki/). Where it helps,
// add a picture and a short sound from Wikimedia Commons, with the credit its
// licence asks for; for audio also its folder (the first one and two hex
// characters of the MD5 of the file name, spaces as underscores), so the MP3
// copy Commons makes can be used. Only files whose licence allows reuse.

import type { Demo } from '#lib/demoSound.ts';

export interface MusicTerm {
	/** Shown as the card's heading. */
	title: string;
	/** What it is, in one to three plain sentences. */
	text: string;
	/** What a judge should hear in a song that gets it right. */
	listen?: string;
	/** Wikipedia article title, as in its address (Pedal_steel_guitar). */
	wiki: string;
	/** A picture from Wikimedia Commons, where one helps. */
	image?: CommonsFile;
	/** A short sound example from Wikimedia Commons. */
	audio?: CommonsFile;
	/** Or one made in the browser (tempos, time signatures, keys), with its button label. */
	demo?: Demo & { label: string };
}

/** A file on Wikimedia Commons, with the credit its licence asks for. */
export interface CommonsFile {
	/** File name as on Commons, without "File:" (Accordion_sample.ogg). */
	file: string;
	/** Its folder under upload.wikimedia.org (a/ab), for the MP3 copy Commons makes of audio. */
	path?: string;
	/** Author and licence, as shown under the card. */
	credit: string;
}

const commons = (file: string) => encodeURIComponent(file.replace(/ /g, '_'));
/** A picture scaled by Commons to the given width. */
export const imageUrl = (f: CommonsFile, width = 240) => `https://commons.wikimedia.org/wiki/Special:FilePath/${commons(f.file)}?width=${width}`;
/** Sources for a sound: Commons' MP3 copy first (Safari cannot play every Ogg), then the original. */
export const audioUrls = (f: CommonsFile) => [
	...(f.path && !/\.mp3$/i.test(f.file) ? [`https://upload.wikimedia.org/wikipedia/commons/transcoded/${f.path}/${commons(f.file)}/${commons(f.file)}.mp3`] : []),
	`https://commons.wikimedia.org/wiki/Special:FilePath/${commons(f.file)}`
];
export const filePage = (f: CommonsFile) => `https://commons.wikimedia.org/wiki/File:${commons(f.file)}`;

type Entry = MusicTerm & { words: string[] };

const TERMS: Entry[] = [
	// ── Classical forms, voices and expression ──
	{ words: ['string quartet'], title: 'String quartet', wiki: 'String_quartet', text: 'Four musicians playing string instruments with bows: two violins, a slightly bigger viola and a cello, which rests on the floor between the player’s knees. Music written for them is also called a string quartet.', listen: 'Only four instruments, all played with a bow: no piano, drums or electronic sounds. Try to pick out a high voice (violin), a middle one (viola) and a deep one (cello), each with its own tune.', image: { file: 'Fitzwilliam_Quartet.jpg', credit: 'Surreybirder, CC BY 3.0' }, audio: { file: 'Haydn_StringQuartetInDMajorOp.64_JosephHaydn-StringQuartetInDOp.645H363Lark-04-FinaleVivace.ogg', path: '4/4d', credit: 'Musopen String Quartet, public domain' } },
	{ words: ['movement'], title: 'Movement', wiki: 'Movement_(music)', text: 'Long classical pieces are split into parts called movements, like chapters in a book. Each has its own speed and mood, and the players usually pause between them.', listen: 'One piece that takes its time, with a tune near the start that comes back later in a changed form. It should not sound like a pop song with verses and a repeating chorus.' },
	{ words: ['romantic era'], title: 'Romantic era', wiki: 'Romantic_music', text: 'Classical music written roughly between 1820 and 1900, by composers like Chopin, Brahms and Tchaikovsky. It is known for big feelings, long sweeping tunes and sudden changes between very quiet and very loud.', listen: 'Long, sweeping tunes, a rich and sometimes tense sound, and big swings from soft to loud. It should sound like a 19th-century concert, not a film soundtrack or the strings on a pop song.' },
	{ words: ['dynamics'], title: 'Dynamics', wiki: 'Dynamics_(music)', text: 'How loud or quiet the music is, and how that changes: from a whisper to full force, sometimes growing slowly, sometimes switching suddenly.', listen: 'Real changes in volume: quiet moments that pull you in, slow swells and loud high points. If everything stays at one level the whole time, it is missing.', audio: { file: 'Smetana_Bartered_Bride_overture,_bars_30-36.wav', path: '1/19', credit: 'Smetana, The Bartered Bride, public domain' } },
	{ words: ['art song'], title: 'Art song', wiki: 'Art_song', text: 'A poem turned into a song for one classically trained singer and a piano. The music follows the meaning of each line closely, so the piano is a partner rather than just a backing. Schubert wrote hundreds of them.', listen: 'One trained singer and a piano working as equals. The piano should react to what the words say, and every word should be sung clearly and carefully.', audio: { file: 'PDP-CH_-_Helge_Rosvaenge,_Tenor_-_Gerald_Moore,_Pianoforte_-_Der_Feuerreiter_-_Hugo_Wolf_Society_-_Hmv-db3321-2ra2193.flac', path: 'a/ae', credit: 'Helge Rosvaenge and Gerald Moore (1937), public domain' } },
	{ words: ['contemporary classical'], title: 'Contemporary classical', wiki: 'Contemporary_classical_music', text: 'Music for concert halls written today or in recent decades. It can be gentle and tuneful or strange and experimental, and it rarely has the verse-and-chorus shape of pop songs.', listen: 'Orchestra instruments or trained voices, sounding modern and sometimes unusual, with a free shape. No drum kit and no pop chorus.' },
	{ words: ['mezzo-soprano'], title: 'Mezzo-soprano', wiki: 'Mezzo-soprano', text: 'A classically trained female voice in the middle range: lower and often warmer than the highest female voice (soprano), higher than the lowest (contralto).', listen: 'A trained, opera-style female voice that sounds rich and warm in the middle, not a pop singer and not a very high, bright soprano.' },
	{ words: ['stanza', 'stanzas'], title: 'Stanza', wiki: 'Stanza', text: 'A group of lines in a poem or song lyric, set apart like a paragraph. In a song, one verse is usually one stanza.', listen: 'Does the music follow the lyric’s blocks of lines, with a fresh start or a short pause where each one begins?' },
	{ words: ['satb'], title: 'SATB', wiki: 'SATB', text: 'Short for soprano, alto, tenor and bass: the four usual groups in a choir, from the highest voices (usually women) to the lowest (usually men).', listen: 'Four groups of voices singing different notes at the same time, from high to low, each clearly audible.' },
	{ words: ['chamber choir'], title: 'Chamber choir', wiki: 'Chamber_choir', text: 'A small choir, usually between ten and forty singers. Because it is small, you can hear each group of voices clearly.', listen: 'A small, clear group of singers where you can still tell the high and low voices apart. Not a huge wash of voices, and not a single singer.' },
	{ words: ['unaccompanied', 'a cappella'], title: 'A cappella', wiki: 'A_cappella', text: 'Singing with no instruments at all. Any beat or backing has to come from the voices themselves.', listen: 'Nothing but human voices. Any instrument, drum or electronic sound, however quiet, breaks the request.' },
	{ words: ['unison'], title: 'Unison', wiki: 'Unison', text: 'Everyone sings or plays the same tune on the same notes at the same time, so it sounds like one big voice.', listen: 'Everyone on exactly the same tune together, sounding like one strong line rather than several different notes at once.' },
	{ words: ['octaves'], title: 'Octave', wiki: 'Octave', text: 'The same note, higher or lower. When a man and a woman sing “the same” tune together, they are usually an octave apart. The two notes blend so well they sound almost like one.', listen: 'The same tune sung high and low at once: fuller, but still one tune, with no voice going its own way.' },
	{ words: ['four-part harmony'], title: 'Four-part harmony', wiki: 'Four-part_harmony', text: 'Four voices each sing their own line at the same time, on different notes that blend into one full sound, the way a church hymn is sung.', listen: 'A rich, hymn-like sound from four voices moving together, each on a different note.' },
	{ words: ['legato'], title: 'Legato', wiki: 'Legato', text: 'Italian for “tied together”: notes sung or played smoothly, flowing into each other with no gaps. The opposite is staccato, short separated notes.', listen: 'Smooth, flowing lines where each note glides into the next, with no choppy gaps.', audio: { file: 'Bassoon-technical-articulations.ogg', path: 'f/f4', credit: 'Wikimedia Commons, GFDL 1.2' } },
	{ words: ['waltz'], title: 'Waltz', wiki: 'Waltz', text: 'A dance with beats in groups of three, the first one the strongest: ONE-two-three, ONE-two-three.', listen: 'A clear ONE-two-three that you could sway or dance to. If you find yourself counting to four, it is not a waltz.' },
	{ words: ['prepared piano'], title: 'Prepared piano', wiki: 'Prepared_piano', text: 'An ordinary piano with things like screws, rubber or paper pushed between its strings, so it sounds like drums, bells or something unknown. The composer John Cage made it famous.', listen: 'A piano that sounds odd on purpose: thuds, buzzes, metallic pings and muffled notes, more like drums or bells than a normal piano.', image: { file: 'Prepared_piano_board_Neumann.jpg', credit: 'Susanna Bolle / Non-Event, CC BY-SA 2.0' } },
	{ words: ['musical-theatre', 'musical theatre', 'musical theater'], title: 'Musical theatre', wiki: 'Musical_theatre', text: 'Stage shows, like those on Broadway or in London’s West End, that tell a story through songs, speech and dance. Singers sing in character, and each song moves the story forward.', listen: 'Clear, theatrical singing that acts out the words and tells a story, with a live, stage-show band behind it rather than a pop studio sound.' },
	{ words: ['pit orchestra'], title: 'Pit orchestra', wiki: 'Orchestra_pit', text: 'The band that plays for a stage show, usually from a sunken area in front of the stage (the pit). For musicals it is often small: piano, a few violins and cellos, flutes or clarinets, and drums.', listen: 'A small live band of real instruments behind the singers, as in a theatre, not electronic sounds or a programmed beat.', image: { file: 'New_York_State_Theater_by_David_Shankbone.jpg', credit: 'David Shankbone, CC BY 2.5' } },
	{ words: ['duet'], title: 'Duet', wiki: 'Duet', text: 'A piece for two performers. In a sung duet the two singers take turns and also sing together, often on different notes that sound good together.', listen: 'Two clearly different singers who take turns and then sing together.' },

	// ── Song form ──
	{ words: ['pre-chorus'], title: 'Pre-chorus', wiki: 'Song_structure', text: 'A short part between the verse and the chorus that builds up excitement, so the chorus feels like a release when it arrives.', listen: 'A short stretch after the verse where the energy climbs, so the chorus lands like a release.' },
	{ words: ['bridge'], title: 'Bridge', wiki: 'Bridge_(music)', text: 'A different-sounding part of a song, usually after the second chorus, with a new tune. It gives the ear something fresh before the last chorus.', listen: 'Something new near the end, a part unlike the verses and choruses, that refreshes the song before the final chorus.' },
	{ words: ['hook'], title: 'Hook', wiki: 'Hook_(music)', text: 'The short, catchy bit that gets stuck in your head, often the line of the chorus that gives the song its title.', listen: 'A short, memorable phrase that comes back and is easy to hum after one listen.' },
	{ words: ['call and response'], title: 'Call and response', wiki: 'Call_and_response_(music)', text: 'One singer or instrument plays a phrase and another answers it, like a conversation. It comes from African musical traditions and is central to gospel, blues and salsa.', listen: 'A lead singer or instrument answered by a different voice or group, back and forth.', audio: { file: 'Gabrieli_Canzon_Septimi_Toni_02.wav', path: '1/1a', credit: 'Gabrieli, Canzon septimi toni, public domain' } },
	{ words: ['breakdown'], title: 'Breakdown', wiki: 'Breakdown_(music)', text: 'A part where most instruments drop out or the beat is stripped back, before the music builds up again. In metal it means a slow, very heavy part with pounding guitars.', listen: 'A moment where the music thins out or, in metal, slows down into a heavy, pounding stretch, and then builds again.' },
	{ words: ['dubstep-style drop', 'big drop', 'heavier drop'], title: 'Drop', wiki: 'Drop_(music)', text: 'In electronic dance music, the moment after a build-up when the full beat and the deep bass crash back in: the part the crowd waits for. In dubstep the drop has a heavy, wobbling bass.', listen: 'Tension that builds and builds, then bursts into the full beat and a huge bass.' },
	{ words: ['twelve-bar blues', '12-bar blues'], title: 'Twelve-bar blues', wiki: 'Twelve-bar_blues', text: 'The classic shape of a blues verse: twelve short stretches of four beats each, following the same familiar pattern every time, then starting again for the next verse.', listen: 'Each verse takes the same familiar route and then starts over, like going round a circle.', audio: { file: 'Twelve_bar_boogie-woogie_blues_in_C.mid', path: 'd/da', credit: 'Hyacinth, public domain' } },
	{ words: ['aab lyric pattern', 'aab'], title: 'AAB pattern', wiki: 'Twelve-bar_blues', text: 'How a blues verse is built: a line is sung (A), sung again (A), then answered by a third line that rhymes with it (B).', listen: 'Each verse sings its first line twice, then answers it with a rhyming third line.' },
	{ words: ['motif'], title: 'Motif', wiki: 'Motif_(music)', text: 'A short musical idea, just a few notes, that keeps coming back and can be changed or grown into something bigger. The four opening notes of Beethoven’s Fifth Symphony are a famous one.', listen: 'A short, recognisable little tune near the start that keeps returning, bigger or changed each time.' },
	{ words: ['riff', 'riffs'], title: 'Riff', wiki: 'Riff', text: 'A short pattern of notes, usually on guitar, that repeats and that a song is built on. Think of the opening of “Smoke on the Water”.', listen: 'A short, catchy pattern that keeps repeating and drives the music forward.' },
	{ words: ['16-bar', '8-bar', 'eight-bar'], title: 'Bar', wiki: 'Bar_(music)', text: 'Music is counted in bars: small groups of beats, usually four. “16 bars” means sixteen of those groups, about half a minute in dance music.', listen: 'Count along in fours: one-two-three-four is one bar. Each part should change after the number of bars asked for.' },
	{ words: ['snare roll'], title: 'Snare roll', wiki: 'Drum_roll', text: 'Very fast hits on the snare (the sharp, cracking drum in a drum kit) that blur into a rattle. In dance music a roll that gets faster and faster builds tension before the drop.', listen: 'A drum rattle that speeds up and climbs, making you wait for the drop.' },
	{ words: ['filtered'], title: 'Filter', wiki: 'Audio_filter', text: 'A sound effect that cuts away part of a sound, often the bright top, so it sounds muffled, as if heard through a wall. Opening the filter slowly brings the brightness back, a common way to build energy.', listen: 'Music that sounds muffled at first and grows brighter and clearer.' },
	{ words: ['interlude'], title: 'Interlude', wiki: 'Interlude', text: 'A short in-between part that gives a break from the main parts, often quieter or simpler.', listen: 'A clear change of mood for a while, before the main parts return.' },
	{ words: ['outro'], title: 'Outro', wiki: 'Conclusion_(music)', text: 'The closing part of a song, after the last chorus, that winds it down.', listen: 'A real ending that finishes the piece on purpose, rather than a fade-out or a sudden stop.' },
	{ words: ['loopable', 'looping', 'loop'], title: 'Loop', wiki: 'Loop_(music)', text: 'A short piece of music that repeats over and over. In games and beats it is made so that the end leads straight back into the start without a bump.', listen: 'When the end runs into the start, there should be no jump, gap or change of speed.' },
	{ words: ['jingle'], title: 'Jingle', wiki: 'Jingle', text: 'A short, catchy tune made for an advert, often only 15 to 60 seconds long, so it has to be memorable fast.', listen: 'Catchy and complete in very little time, with a clear ending, not a longer song cut off.' },
	{ words: ['aabb'], title: 'AABB form', wiki: 'Binary_form', text: 'A tune in two parts, A and B, where each part is played twice: A, A, B, B. Then the whole thing often starts again.', listen: 'A first tune played twice, then a different second tune played twice.' },

	// ── Rhythm and feel ──
	{ words: ['syncopated', 'syncopation'], title: 'Syncopation', wiki: 'Syncopation', text: 'Putting the strong hits between the beats you would tap your foot to, instead of on them. It makes a rhythm feel bouncy, surprising or funky.', listen: 'Hits that land just before or between your foot taps, so the rhythm feels springy and makes you want to move.', audio: { file: 'Handel_Hornpipe_from_Water_Music.wav', path: '9/9a', credit: 'Handel, Water Music, public domain' } },
	{ words: ['shuffle'], title: 'Shuffle', wiki: 'Shuffle_note', text: 'A rolling, bouncing rhythm where each beat is split into a long part and a short part (da-ba, da-ba), a bit like a horse trotting. Common in blues and country.', listen: 'A rolling da-ba, da-ba bounce, not an even, marching rhythm.', audio: { file: 'Compound_quadruple_drum_pattern.mid', path: '0/03', credit: 'Hyacinth, public domain' } },
	{ words: ['medium swing', 'swing'], title: 'Swing', wiki: 'Swing_(jazz_performance_style)', text: 'The bouncy feel of jazz: notes that could be played evenly are played long-short instead, which gives the music a relaxed, forward-leaning push.', listen: 'A relaxed, bouncing long-short rhythm that makes you want to tap your foot. Stiff, even notes miss it.' },
	{ words: ['half time', 'half-time'], title: 'Half time', wiki: 'Half-time_(music)', text: 'The drums play as if the song were half as fast, while everything else keeps its speed. It makes the music feel heavier and more spacious.', listen: 'A beat that feels half as fast as the song really is: the loudest drum hit comes less often, and everything feels heavy and wide.', audio: { file: 'Half_time_rock_pattern.mid', path: '1/18', credit: 'Hyacinth, public domain' } },
	{ words: ['four-on-the-floor'], title: 'Four on the floor', wiki: 'Four_on_the_floor_(music)', text: 'A bass drum hit on every single beat: boom, boom, boom, boom. The steady pulse of disco and house.', listen: 'A steady thump on every beat: boom, boom, boom, boom.', audio: { file: '909_house_pattern.ogg', path: '4/4f', credit: 'Christian Carville, CC BY-SA 4.0' } },
	{ words: ['behind the beat'], title: 'Behind the beat', wiki: 'Groove_(music)', text: 'Playing or singing a tiny bit late, on purpose. It gives a lazy, relaxed feel, typical of neo-soul.', listen: 'Drums and voice sitting a touch late and easy-going, never rushing and never stiff like a machine.' },
	{ words: ['aksak'], title: 'Aksak', wiki: 'Aksak', text: 'Turkish for “limping”: rhythms built from uneven groups of beats, such as 2+2+2+3 (nine beats). The pulse feels a little lopsided, but you can still dance to it.', listen: 'A slightly limping pulse, with one longer step in each cycle, that still feels steady and danceable.' },
	{ words: ['son clave', 'clave'], title: 'Son clave', wiki: 'Clave_(rhythm)', text: 'A pattern of five claps spread over eight beats that is the backbone of Cuban music and salsa: the whole band plays around it. In “2-3 clave” the half with two claps comes first.', listen: 'Everything fits one repeating five-clap pattern. The piano and drums should lock around it, not fight it.', image: { file: 'Playingclaves.jpg', credit: 'Freddythehat, public domain' }, audio: { file: 'Son_clave.ogg', path: '8/8d', credit: 'Cjb, public domain' } },
	{ words: ['dembow'], title: 'Dembow', wiki: 'Dembow', text: 'The drum pattern under almost every reggaeton song: boom-ch-boom-chick, over and over. It came from Jamaican dancehall by way of Panama and Puerto Rico.', listen: 'The boom-ch-boom-chick reggaeton drum pattern running all the way through.', audio: { file: 'Dembow_Perreo,_Classic_Dembow,_and_Rich_Dembow_Beats.ogg', path: '2/25', credit: 'DivaKnockouts, CC BY-SA 3.0' } },
	{ words: ['breakbeats', 'breakbeat'], title: 'Breakbeat', wiki: 'Breakbeat', text: 'Drum patterns made by cutting up and looping short drum solos from old funk and soul records, like the famous “Amen break”. The base of drum and bass and jungle.', listen: 'Fast, chopped-up drums that sound played by a person, not a plain thump on every beat.', audio: { file: 'Amidst_the_Raindrops_clip.ogg', path: '6/64', credit: 'Wickethewok, CC BY-SA 2.5' } },
	{ words: ['walking upright bass', 'walking bass'], title: 'Walking bass', wiki: 'Walking_bass', text: 'A jazz bass part that plays one note on every beat, stepping up and down like someone walking at an even pace.', listen: 'A deep bass playing one note on every beat, moving step by step.', audio: { file: 'Jazz_walking_bass_on_double_bass.oga', path: '7/73', credit: 'Serolillo, CC BY 2.5' } },
	{ words: ['unmetered'], title: 'Unmetered', wiki: 'Taqsim', text: 'Music with no steady beat: the player stretches and shapes time freely, a bit like speaking. In Arabic music a solo opening like this is called a taqsim.', listen: 'A free passage with no beat you could tap along to, where the player shapes the timing.' },
	{ words: ['staccato'], title: 'Staccato', wiki: 'Staccato', text: 'Notes played short and separated, with a little silence after each: the opposite of smooth legato.', listen: 'Short, clipped, separated notes.' },
	{ words: ['accelerating'], title: 'Accelerando', wiki: 'Tempo', text: 'Getting faster and faster. Musicians call it accelerando.', listen: 'The music clearly speeding up toward the end.' },
	{ words: ['compás', 'compas'], title: 'Compás', wiki: 'Flamenco', text: 'The rhythm cycle of a flamenco style: how many beats it has and which ones are stressed. Guitarists, clappers and dancers all follow it.', listen: 'Strong hits falling in the same places in every cycle, so the rhythm feels like it goes round and round.' },

	// ── Keys and scales outside the Western system ──
	{ words: ['maqam'], title: 'Maqam', wiki: 'Arabic_maqam', text: 'The system of scales (sets of notes) used in Arabic music. Each maqam has its own set, including notes that fall between the keys of a piano, plus typical phrases and a mood of its own.', listen: 'Melodies that use in-between notes you could not play on a piano, with decorated, curling phrases. A plain Western-sounding tune misses it.', audio: { file: 'Arabic-scale_rast.ogg', path: '8/88', credit: 'Wikimedia Commons, CC BY-SA 3.0' } },
	{ words: ['bayati'], title: 'Bayati', wiki: 'Bayati_(maqam)', text: 'One of the most common Arabic maqams. Its second note sits between two piano keys (a “quarter tone”), a sound most Western music never uses.', listen: 'A slightly bent, in-between note near the start of the scale that gives Bayati its colour. If it sounds like ordinary Western music, it is missing.', audio: { file: 'Arabic-scale_bayati.ogg', path: '2/2b', credit: 'Wikimedia Commons, CC BY-SA 3.0' } },
	{ words: ['dadra taal', 'dadra'], title: 'Dadra', wiki: 'Dadra', text: 'A light rhythm cycle of six beats (3+3) in North Indian music, and the name of a gentle song style sung to it.', listen: 'A light, swaying cycle of six beats (one-two-three, four-five-six) on the tabla drums.' },
	{ words: ['taal', 'tala'], title: 'Taal', wiki: 'Tala_(music)', text: 'A rhythm cycle in Indian classical music: a fixed number of beats with set strong points, repeated again and again. The first beat of the cycle (sam) is the strongest.', listen: 'A rhythm on the tabla drums that keeps coming back round to a strong first beat.' },
	{ words: ['hindustani light-classical', 'hindustani'], title: 'Hindustani music', wiki: 'Hindustani_classical_music', text: 'The classical music of North India. Melodies follow a raga (a set of notes with its own mood) and rhythms follow a taal (a repeating cycle of beats). Light-classical songs are shorter and more romantic.', listen: 'Decorated, gliding singing over a constant hum, with tabla hand drums and a small keyboard called a harmonium, in the North Indian style.', audio: { file: 'Ustad_Abdul_Karim_Khan-_Jamuna_Ke_Teer_-_Thumri_in_Raag_Bhairvi.wav', path: '1/15', credit: 'Ustad Abdul Karim Khan, public domain' } },
	{ words: ['drone'], title: 'Drone', wiki: 'Drone_(music)', text: 'One note held without stopping under the music, like the hum of bagpipes.', listen: 'One steady hum sounding under everything, all the way through.', audio: { file: 'Skye_Boat_Song.ogg', path: '3/3c', credit: 'Clan Stewart Pipe Band, CC BY-SA 2.0' } },
	{ words: ['raga'], title: 'Raga', wiki: 'Raga', text: 'The framework for melodies in Indian classical music: a set of notes with rules for how to move between them, and a mood and time of day of its own. Musicians improvise within it.', listen: 'A tune that keeps to the same set of notes and returns to the same phrases, explored slowly.' },
	{ words: ['yaman'], title: 'Yaman', wiki: 'Yaman_(raga)', text: 'An evening raga, one of the first that students learn. One of its notes is slightly raised compared to an ordinary major scale, which gives it a bright, longing, slightly floating sound.', listen: 'A calm, glowing evening mood, never dark or gloomy.' },
	{ words: ['alap'], title: 'Alap', wiki: 'Alap', text: 'The slow opening of a raga performance, with no beat and no drums, where the musician introduces the raga’s notes one by one.', listen: 'A slow, free start with no beat and no drums, revealing the notes gradually.' },
	{ words: ['gat'], title: 'Gat', wiki: 'Bandish', text: 'A composed tune for an instrument like the sitar, set to a rhythm cycle. When the gat begins, the tabla drums join in.', listen: 'A clear tune with a steady beat, with the tabla drums now playing along.' },
	{ words: ['teentaal', 'teental'], title: 'Teentaal', wiki: 'Teental', text: 'The most common rhythm cycle in North Indian music: sixteen beats in four groups of four.', listen: 'A steady cycle of sixteen beats on the tabla drums, always coming back to a strong first beat.' },
	{ words: ['jhala'], title: 'Jhala', wiki: 'Alap', text: 'The fast, exciting last part of a sitar performance: the player mixes tune notes with rapid strokes on the humming strings, building to a climax.', listen: 'Very fast, rhythmic strumming that builds excitement at the end.' },

	// ── Instruments ──
	{ words: ['upright bass', 'double bass'], title: 'Upright bass', wiki: 'Double_bass', text: 'The double bass: the biggest instrument of the violin family, taller than a person and played standing up. In jazz its strings are usually plucked with the fingers, giving a warm, round, thumping sound.', listen: 'A warm, woody, plucked bass with a soft thump, not an electric bass guitar.', image: { file: 'AGK_bass1_full.jpg', credit: 'AndrewKepert, CC BY-SA 3.0' }, audio: { file: 'Jazz_walking_bass_on_double_bass.oga', path: '7/73', credit: 'Serolillo, CC BY 2.5' } },
	{ words: ['brushed drums', 'brushes'], title: 'Brushes', wiki: 'Brush_(percussion)', text: 'Drumsticks made of a fan of thin wires. Swept across a drum they make a soft swish instead of a sharp crack: the classic sound of quiet jazz.', listen: 'A soft swish and gentle taps instead of sharp, loud drum hits.' },
	{ words: ['piano trio'], title: 'Piano trio', wiki: 'Jazz_trio', text: 'In jazz: piano, double bass and drums playing together. (In classical music, a piano trio means piano, violin and cello.)', listen: 'Only three instruments: piano, a deep plucked bass and drums.', image: { file: 'Jazz_Trio_in_Community_Garden_(5045973149).jpg', credit: 'Geoff Peters from Vancouver, BC, Canada, CC BY 2.0' } },
	{ words: ['rhodes'], title: 'Rhodes', wiki: 'Rhodes_piano', text: 'An electric piano from the 1960s and 70s. Its hammers hit small metal bars, giving a warm, bell-like, slightly wobbly sound. Common in soul and jazz.', listen: 'A warm, bell-like keyboard sound that gently wobbles, not an ordinary piano.', image: { file: 'Rhodes_MkI_Stage_88_1970.jpg', credit: 'Docrobbie, CC BY-SA 4.0' }, audio: { file: 'Rhodes_Mark_I_Tubeamp.ogg', path: 'b/b6', credit: 'Fetz, public domain' } },
	{ words: ['slap bass'], title: 'Slap bass', wiki: 'Slapping_(music)', text: 'Bass guitar played by slapping the strings with the thumb and snapping them with a finger: a punchy, popping sound from funk.', listen: 'A punchy bass with thumping slaps and snappy pops.', image: { file: 'Larry_Graham_(10398937003).jpg', credit: 'blu-news.org, CC BY-SA 2.0' }, audio: { file: 'Funky_Slap_Bass_line.ogg', path: 'b/b0', credit: 'Serolillo, CC BY 2.5' } },
	{ words: ['pedal steel'], title: 'Pedal steel guitar', wiki: 'Pedal_steel_guitar', text: 'A guitar that lies flat and is played with a metal bar sliding over the strings, plus pedals that bend the notes. Its gliding, crying sound is typical of country music.', listen: 'Gliding, crying guitar notes that slide smoothly from one note to the next.', image: { file: 'Pedals_steel_guitar_moderne.jpg', credit: 'Patlaff, CC BY-SA 3.0' }, audio: { file: 'Pedal_Steel_demo_of_E9_sound.ogg', path: 'a/a6', credit: 'Eagledj, CC0' } },
	{ words: ['slide guitar'], title: 'Slide guitar', wiki: 'Slide_guitar', text: 'Guitar played with a glass or metal tube sliding along the strings, so the notes glide and wail like a voice. Central to old Mississippi blues.', listen: 'Guitar notes that glide and wail like a voice, with a metallic edge.', image: { file: 'Fingandslide.jpg', credit: 'Lubos Bena, CC BY-SA 3.0' } },
	{ words: ['nylon-string guitar'], title: 'Nylon-string guitar', wiki: 'Classical_guitar', text: 'The classical or Spanish guitar. Its nylon strings sound softer and rounder than the steel strings of a typical acoustic guitar.', listen: 'A soft, round, warm guitar sound, gentler than a bright, jangly steel-string guitar.', image: { file: 'Classical_Guitar_two_views2.png', credit: 'User:Martin Möller, CC BY-SA 2.0 de' }, audio: { file: 'ClassicalRiff.ogg', path: '9/96', credit: 'RiverCO, CC BY-SA 3.0' } },
	{ words: ['fingerpicked'], title: 'Fingerpicking', wiki: 'Fingerstyle_guitar', text: 'Plucking single guitar strings with the fingers instead of strumming them all at once. It lets one guitar play a low part and a tune at the same time.', listen: 'Single plucked notes in a flowing pattern, not the whoosh of all the strings strummed together.' },
	{ words: ['fiddle'], title: 'Fiddle', wiki: 'Fiddle', text: 'A violin, when it is played in folk or country style: bouncier and more decorated, sliding between notes and often playing two strings at once.', listen: 'A violin played in a lively, bouncing folk way, with slides and little flourishes.', image: { file: 'Morris_fiddler_-_Festivals_of_Winds,_2012.jpg', credit: 'Newtown grafitti from Sydney, Australia, CC BY 2.0' } },
	{ words: ['banjo'], title: 'Banjo', wiki: 'Banjo', text: 'A string instrument with a round, drum-like body, giving a bright, twangy, plucky sound heard in bluegrass and country.', listen: 'A bright, twangy, plucked sound, often in fast rolling patterns.' },
	{ words: ['accordion'], title: 'Accordion', wiki: 'Accordion', text: 'A squeezebox: pulling and pushing its folding middle (the bellows) blows air through small metal tongues, while keys or buttons choose the notes. Heard in French cafés and folk music around the world.', listen: 'A reedy, breathing squeezebox sound, like a Paris café.', image: { file: 'A_converter_free-bass_piano-accordion_and_a_Russian_bayan.jpg', credit: 'Necz0r, CC BY-SA 3.0' }, audio: { file: 'Pietro_Frosini_-_New_York_Blues_(1916)_-_hiss_reduced.ogg', path: '3/3d', credit: 'Pietro Frosini (1916), public domain' } },
	{ words: ['cello'], title: 'Cello', wiki: 'Cello', text: 'A large string instrument played with a bow while seated, with a deep, singing sound close to the human voice.', listen: 'A deep, warm, singing sound played with a bow, close to a low human voice.', image: { file: 'Cello_front_side.png', credit: 'Georg Feitscher, CC BY 3.0' }, audio: { file: 'Bach_-_Cello_Suite_no._1_in_G_major,_BWV_1007_-_I._Prélude.ogg', path: '9/9d', credit: 'Pablo Casals, public domain' } },
	{ words: ['alto saxophone'], title: 'Alto saxophone', wiki: 'Alto_saxophone', text: 'A medium-sized saxophone with a bright, flexible, singing sound. Common in jazz, funk and the sax solos of 1980s pop.', listen: 'A bright, nimble saxophone, clearly a real sax and not an electronic imitation.', image: { file: 'Yamaha_Saxophone_YAS-62.png', credit: 'Yamaha Corporation, CC BY-SA 4.0' }, audio: { file: 'Chromatic.ogg', path: 'b/bf', credit: 'Adwiii, CC BY-SA 3.0' } },
	{ words: ['congas'], title: 'Congas', wiki: 'Conga', text: 'Tall Cuban hand drums, usually played in pairs or threes. They give salsa and rumba their warm, rolling rhythm.', listen: 'Warm, rolling hand-drum patterns under the band.', image: { file: 'Collectie_Nationaal_Museum_van_Wereldculturen_TM-6335-1a_Enkelvellige_tonvormige_buistrom,_onderdeel_van_een_set_Cuba.jpg', credit: 'Nationaal Museum van Wereldculturen, CC BY-SA 3.0' } },
	{ words: ['timbales'], title: 'Timbales', wiki: 'Timbales', text: 'Two shallow metal drums with a cowbell, played with sticks: the sharp drum rolls and clicks you hear in salsa.', listen: 'Sharp, metallic drum bursts, clicks and cowbell, especially just before a new part of the song.', image: { file: 'Timbalesy_HLTBR-1011_firmy_Hayman.jpg', credit: 'muzyczny.pl, CC BY-SA 4.0' }, audio: { file: 'Timbales.ogg', path: '6/69', credit: 'Krol111, CC BY-SA 4.0' } },
	{ words: ['montuno'], title: 'Montuno', wiki: 'Montuno', text: 'A short, bouncy piano pattern repeated over and over in salsa, fitted around the clave rhythm. The word also names the lively part of a song where the lead singer improvises.', listen: 'A short, bouncy piano pattern repeating over and over and pushing the song along.' },
	{ words: ['coro'], title: 'Coro', wiki: 'Salsa_music', text: 'Spanish for chorus: the backing singers in salsa who repeat a short line while the lead singer improvises in between.', listen: 'A group of backing singers repeating a short line, answered each time by the lead singer.' },
	{ words: ['mambo'], title: 'Mambo section', wiki: 'Mambo_(music)', text: 'In salsa, a part without singing where the horns (trumpets, trombones, saxophones) play short, punchy phrases that fit together, pushing the song to its high point.', listen: 'A stretch where the horns take over with short, punchy phrases.' },
	{ words: ['oud'], title: 'Oud', wiki: 'Oud', text: 'A pear-shaped string instrument with a short neck and no frets (the metal lines across a guitar’s neck), so notes can slide freely. The central instrument of Arabic music, with a warm, woody sound.', listen: 'A warm, woody plucked sound with notes that slide and bend.', image: { file: 'Ūd_MET_DP340079.jpg', credit: 'The Metropolitan Museum of Art, CC0' }, audio: { file: 'OUD.ogg', path: '0/03', credit: 'Houssem bettaibi, CC BY-SA 3.0' } },
	{ words: ['qanun'], title: 'Qanun', wiki: 'Qanun_(instrument)', text: 'A large, flat, harp-like instrument laid on the lap and plucked with picks on the fingers. Small levers retune its strings for the in-between notes of Arabic music.', listen: 'Fast, shimmering plucked runs, like a harp, with curling Arabic decorations.', image: { file: 'Qānūn_-_MET_89.4.330.jpg', credit: 'The Metropolitan Museum of Art, CC0' } },
	{ words: ['riqq'], title: 'Riqq', wiki: 'Riq', text: 'A small Arabic tambourine with pairs of brass jingles. It keeps the rhythm with crisp, detailed patterns.', listen: 'A crisp tambourine with bright jingles playing busy little patterns.' },
	{ words: ['bağlama', 'baglama', 'saz'], title: 'Bağlama', wiki: 'Bağlama', text: 'A Turkish string instrument with a long neck (also called saz) and a bright, ringing sound, central to Turkish folk music.', listen: 'A bright, ringing, slightly metallic plucked sound playing quick tunes.', image: { file: 'Tamburasaz-Baglamasaz.jpg', credit: 'Wikimedia Commons, CC BY-SA 3.0' }, audio: { file: 'Saz_(sonido_del_instrumento).ogg', path: '3/39', credit: 'Poniol, CC BY-SA 3.0' } },
	{ words: ['davul'], title: 'Davul', wiki: 'Davul', text: 'A big drum from Turkey and the Balkans, hit with a heavy stick on one side and a thin stick on the other: the loud heart of village weddings and festivals.', listen: 'A big, booming drum with sharp, cracking hits in between.', image: { file: 'Mehter_davul.jpg', credit: 'Michal Maňas, CC BY 4.0' }, audio: { file: 'Davul_demo.ogg', path: '4/43', credit: 'Derbake, CC BY-SA 4.0' } },
	{ words: ['harmonium'], title: 'Harmonium', wiki: 'Harmonium', text: 'A small keyboard with a hand-pumped bellows that blows air through metal tongues, giving a breathy, organ-like sound. In Indian music it follows the singer’s tune.', listen: 'A reedy, breathy keyboard sound following the singer’s tune.' },
	{ words: ['tabla'], title: 'Tabla', wiki: 'Tabla', text: 'A pair of North Indian hand drums: a small, high one and a bigger, deeper one whose sound can swoop up and down. Players can make dozens of different strokes.', listen: 'Hand drums with a ringing high drum and a deep drum that swoops up and down.', image: { file: 'Prop._Tabla.jpg', credit: 'Wikimedia Commons, CC BY-SA 3.0' } },
	{ words: ['tanpura'], title: 'Tanpura', wiki: 'Tanpura', text: 'A long-necked string instrument that plays no tune at all, only a shimmering hum, so the singer always has the home note to tune to.', listen: 'A shimmering, buzzing hum that never changes, under the whole piece.' },
	{ words: ['808s', '808'], title: '808', wiki: 'Roland_TR-808', text: 'Short for the Roland TR-808, a 1980s drum machine. Its long, booming bass drum is tuned to play notes, so it doubles as the bass of a song: the foundation of trap and much hip-hop.', listen: 'A long, deep, booming bass drum that slides from note to note and carries the low end of the song.', image: { file: 'TR-808_-_MIM,_Phoenix_(2019-08-30_14.59.26_by_Bryan_Pocius)_(cropped).jpg', credit: 'Bryan Pocius from New York, USA, CC BY 2.0' }, audio: { file: '808patterns_01.ogg', path: 'a/a7', credit: 'Theofanis Siassios, CC BY-SA 3.0' } },
	{ words: ['drum machine'], title: 'Drum machine', wiki: 'Drum_machine', text: 'An electronic box that plays programmed drum patterns with perfectly steady timing: the sound of electro, house and techno.', listen: 'Electronic drums with perfectly steady, machine-like timing.', image: { file: 'Elektron_Analog_RYTM_-_2014_NAMM_Show.jpg', credit: 'Brandon Daniel from USA, CC BY-SA 2.0' } },
	{ words: ['bass sequence'], title: 'Sequencer', wiki: 'Music_sequencer', text: 'A device that plays a programmed pattern of notes over and over. A bass part played by a sequencer repeats exactly, like a machine.', listen: 'A tight, repeating electronic bass pattern with machine-like precision.' },
	{ words: ['synth pads', 'analog pads', 'synthesized pads'], title: 'Synth pad', wiki: 'Synth_pad', text: 'Soft, long-held notes from a synthesizer (an electronic keyboard) that sit in the background like a cushion of sound.', listen: 'A soft, smooth electronic haze filling the background.' },
	{ words: ['synth stab'], title: 'Stab', wiki: 'Orchestra_hit', text: 'A short, punchy burst of several notes at once, cut off sharply like a jab. Common in house and techno.', listen: 'Short, punchy electronic hits that cut off sharply.', audio: { file: 'Orchestra_hit.ogg', path: '7/7d', credit: 'Mattgirling, CC BY-SA 3.0' } },
	{ words: ['sub bass'], title: 'Sub-bass', wiki: 'Sub-bass', text: 'The very deepest bass, so low you feel it in your chest as much as you hear it, especially on big club speakers.', listen: 'Very deep bass you feel more than hear. On phone or laptop speakers it may be faint, so use headphones.' },
	{ words: ['field recordings'], title: 'Field recording', wiki: 'Field_recording', text: 'Sounds recorded outside a studio, such as rain, birds, streets or voices, used as part of the music.', listen: 'Real-world sounds (rain, birds, streets, rooms) woven into the music.' },
	{ words: ['full orchestra', 'orchestral'], title: 'Orchestra', wiki: 'Orchestra', text: 'A large group of classical musicians, often sixty or more: violins and cellos, flutes and clarinets, trumpets and horns, and drums.', listen: 'The full, wide sound of many real instruments playing together.' },
	{ words: ['brass'], title: 'Brass', wiki: 'Brass_instrument', text: 'Metal instruments played by buzzing the lips into a cup-shaped mouthpiece: trumpets, trombones, French horns and tubas. They can sound bold and bright or warm and noble.', listen: 'Bold, bright or warm horn sounds playing together.' },
	{ words: ['horn section'], title: 'Horn section', wiki: 'Horn_section', text: 'A small group of trumpet, trombone and saxophone players who play short, punchy parts together.', listen: 'Several real horns playing short, punchy phrases together, answering the other instruments.' },
	{ words: ['baritone sax', 'baritone saxophone'], title: 'Baritone saxophone', wiki: 'Baritone_saxophone', text: 'A big, low saxophone with a deep, gruff, buzzing sound, often used for punchy low parts in a horn section.', listen: 'A deep, gruff horn underneath the higher horns.' },
	{ words: ['taiko drums', 'taiko'], title: 'Taiko', wiki: 'Taiko', text: 'Large Japanese drums hit with thick sticks. They are huge and loud, and in film music they give a scene a thundering, powerful pulse.', listen: 'Deep, thundering drum hits you can feel, not an ordinary drum kit.' },
	{ words: ['hi-hat', 'hi-hats'], title: 'Hi-hat', wiki: 'Hi-hat', text: 'Two cymbals on a stand that the drummer opens and closes with a foot pedal. They make the ticking “ts-ts-ts” that keeps time in most pop, rock and dance music.', listen: 'A light ticking or hissing cymbal keeping time.' },
	{ words: ['gated drums'], title: 'Gated reverb', wiki: 'Gated_reverb', text: 'A 1980s drum sound: a big echo is added to the drums and then cut off sharply, so each hit sounds huge but short. Phil Collins’ “In the Air Tonight” made it famous.', listen: 'Big, booming drum hits that stop abruptly instead of ringing out.' },
	{ words: ['double-kick'], title: 'Double kick', wiki: 'Bass_drum', text: 'Two bass-drum pedals, so the drummer can play very fast kicks with both feet: the rapid, rumbling thunder of metal.', listen: 'A fast, machine-gun rumble of deep drum hits under the guitars.' },
	{ words: ['distorted guitars', 'distorted'], title: 'Distortion', wiki: 'Distortion_(music)', text: 'A gritty, fuzzy guitar sound made by turning the amplifier up so far that the sound breaks up, on purpose. It is what makes rock and metal guitars sound heavy and powerful.', listen: 'Thick, fuzzy, crunching guitars rather than clean, clear ones.' },
	{ words: ['low-tuned'], title: 'Low tuning', wiki: 'Guitar_tunings', text: 'Guitars tuned lower than normal, so they sound darker, deeper and heavier. Common in modern metal.', listen: 'Very deep, heavy guitars that rumble.' },
	{ words: ['choppy rhythm guitar', 'rhythm guitar'], title: 'Rhythm guitar', wiki: 'Rhythm_guitar', text: 'Guitar that strums along to drive the band, rather than playing the tune or solos. In funk it plays short, choppy, scratchy strums.', listen: 'Short, scratchy, choppy guitar strums locking in with the drums.' },
	{ words: ['flamenco guitar'], title: 'Flamenco guitar', wiki: 'Flamenco', text: 'A Spanish guitar built light and bright for flamenco, played with fast strums, taps on the wood and rapid runs of notes.', listen: 'A bright, sharp, almost drum-like Spanish guitar.' },
	{ words: ['rasgueado'], title: 'Rasgueado', wiki: 'Rasgueado', text: 'A flamenco way of strumming: the fingers flick out one after another across the strings, making a fast, rattling burst of sound.', listen: 'Explosive, rolling strums, like a drum roll on the guitar.' },
	{ words: ['picado'], title: 'Picado', wiki: 'Picado', text: 'Fast runs of single notes on the flamenco guitar, plucked with two fingers taking turns: crisp, sharp and very quick.', listen: 'Very fast, clear single notes running up and down.' },
	{ words: ['palmas'], title: 'Palmas', wiki: 'Palmas_(music)', text: 'Rhythmic hand clapping in flamenco. Sharp and muffled claps mark the strong beats of the rhythm.', listen: 'Hand claps landing on the strong beats of the rhythm.' },
	{ words: ['cajón', 'cajon'], title: 'Cajón', wiki: 'Cajón', text: 'A wooden box drum from Peru: the player sits on it and slaps the front. It has a deep thump and a snappy slap, and is now common in flamenco.', listen: 'A woody, slapped box drum with a deep thump and a sharp snap.' },
	{ words: ['no cante', 'cante'], title: 'Cante', wiki: 'Flamenco', text: 'The singing in flamenco: raw, intense and full of decoration. “No cante” means no singer.', listen: 'Here the request is no singing at all: guitar, claps and box drum only.' },
	{ words: ['shekere'], title: 'Shekere', wiki: 'Shekere', text: 'A West African rattle made from a dried gourd covered in a net of beads. Shaken or slapped, it makes a crisp, swishing rhythm.', listen: 'A bright, swishing rattle keeping a steady pattern.' },
	{ words: ['organ solo', 'organ'], title: 'Organ', wiki: 'Hammond_organ', text: 'Here, an electric organ like the Hammond: a keyboard whose notes keep sounding as long as the keys are held, with a warm, buzzing tone that can swirl and growl in a solo.', listen: 'A held, buzzing keyboard sound, often with a swirling wobble.' },
	{ words: ['square-wave'], title: 'Square wave', wiki: 'Square_wave', text: 'The basic buzzy, hollow beep of old games consoles, used to play the melody.', listen: 'A hollow, buzzy beep carrying the tune.' },
	{ words: ['noise channels'], title: 'Sound chip channels', wiki: 'Ricoh_2A03', text: 'Old games consoles like the NES could only play a few sounds at once: two beeps for the tune, a softer, rounder tone for the bass, and a hiss (the noise channel) for drums and effects.', listen: 'Only a few sounds at once: beeps for the tune, a soft low tone underneath and hissing noise for the drums.' },
	{ words: ['vinyl crackle'], title: 'Vinyl crackle', wiki: 'Phonograph_record', text: 'The soft popping and hissing of an old record, added on purpose to make music sound warm and nostalgic.', listen: 'Quiet pops and crackles in the background, like an old vinyl record.' },
	{ words: ['ukulele'], title: 'Ukulele', wiki: 'Ukulele', text: 'A small four-string guitar from Hawaii with a bright, happy, plucky sound.', listen: 'A small, bright, plinky guitar sound.' },
	{ words: ['glockenspiel'], title: 'Glockenspiel', wiki: 'Glockenspiel', text: 'A set of tuned metal bars struck with small hammers, making clear, bell-like, twinkling notes.', listen: 'Sparkly, bell-like notes on top of the music.' },
	{ words: ['supersaw'], title: 'Supersaw', wiki: 'Roland_JP-8000', text: 'A very bright, wide synthesizer sound made by stacking several slightly out-of-tune copies of the same buzzing tone. The signature lead sound of trance and festival dance music.', listen: 'A huge, bright, shimmering electronic melody that fills the whole space.' },
	{ words: ['tin whistle'], title: 'Tin whistle', wiki: 'Tin_whistle', text: 'A small metal whistle with six finger holes and a bright, sweet, high sound. A staple of Irish folk music.', listen: 'A high, bright whistle playing a quick, decorated tune.' },
	{ words: ['bodhrán', 'bodhran'], title: 'Bodhrán', wiki: 'Bodhrán', text: 'An Irish frame drum: a thin, round drum held in one hand and played with a small stick, while the other hand presses the skin from behind to change the sound.', listen: 'A rolling, thumping hand drum, not a drum kit.' },
	{ words: ['sitar'], title: 'Sitar', wiki: 'Sitar', text: 'A long-necked Indian string instrument with many strings, some of which ring along by themselves. Its notes bend and buzz, giving a shimmering sound. Ravi Shankar made it famous worldwide.', listen: 'A buzzing, shimmering plucked string sound with notes that bend.' },
	{ words: ['bandoneón', 'bandoneon'], title: 'Bandoneón', wiki: 'Bandoneon', text: 'A square cousin of the accordion, with buttons on both sides. Its breathy, melancholy sound is the voice of tango.', listen: 'A reedy, breathing squeezebox sound, sometimes sharp, sometimes sighing.' },

	// ── Voices and vocal style ──
	{ words: ['harsh vocals', 'screamed'], title: 'Harsh vocals', wiki: 'Harsh_vocals', text: 'Screamed or growled singing, used in metal and hardcore punk. Done well it is controlled, and you can still make out the words.', listen: 'Screamed or growled singing that stays controlled and in rhythm, ideally with words you can still make out.' },
	{ words: ['runs'], title: 'Runs', wiki: 'Melisma', text: 'Quick strings of notes sung on a single syllable: the curly flourishes of soul and R&B singers, like a long, winding “oh-oh-oh”.', listen: 'Quick, smooth vocal flourishes over several notes on one syllable, sung cleanly and in tune.', audio: { file: 'U.S._Army_Band_-_Angels_We_Have_Heard_on_High.ogg', path: '8/87', credit: 'U.S. Army Band, public domain' } },
	{ words: ['ad-libs'], title: 'Ad-libs', wiki: 'Ad_lib', text: 'Extra words, cries and phrases a singer makes up on the spot around the main tune.', listen: 'Extra made-up words and cries around the main singing, often in the background or between lines.' },
	{ words: ['internal rhymes'], title: 'Internal rhyme', wiki: 'Internal_rhyme', text: 'Rhymes in the middle of a line, not only at the end: a sign of skilled rap writing.', listen: 'Rhymes inside the lines, not only at the end, landing in rhythm.' },
	{ words: ['flows', 'flow'], title: 'Flow', wiki: 'Flow_(music)', text: 'How a rapper rides the beat: the rhythm of the words, the speed, the pauses and where the rhymes land.', listen: 'Rapping that rides the beat confidently, changing pace and pausing, but always on time.' },
	{ words: ['alto'], title: 'Alto', wiki: 'Alto', text: 'A lower female voice, darker and fuller than a high soprano. Also the second-highest group of voices in a choir.', listen: 'A lower, darker female voice rather than a high, bright soprano.' },

	// ── Genres ──
	{ words: ['minimal techno'], title: 'Minimal techno', wiki: 'Minimal_techno', text: 'A stripped-down form of techno: few sounds, lots of repetition and small changes over time, so tiny details become hypnotic.', listen: 'A few sounds repeating, with small, slow changes. Busy tunes or big drops miss the style.', audio: { file: 'André_Michelle_-_Construct_Infinity.ogg', path: 'e/e3', credit: 'André Michelle, CC BY-SA 3.0' } },
	{ words: ['techno'], title: 'Techno', wiki: 'Techno', text: 'Electronic dance music born in 1980s Detroit: a steady, driving beat at about 120–140 beats per minute, machine-made sounds and lots of repetition.', listen: 'A steady, driving, machine-made beat that repeats, with little or no singing.' },
	{ words: ['ambient'], title: 'Ambient', wiki: 'Ambient_music', text: 'Music made for atmosphere rather than for a beat or a song: slowly changing sounds you can listen to closely or let drift into the background. Brian Eno gave it its name.', listen: 'Slowly changing layers of sound, with no strong beat and no catchy song shape.', audio: { file: 'Tamaki_Tso_-_La_Silla_-_01_Interstellar.flac', path: 'a/a5', credit: 'Tamaki Tso, CC BY 3.0' } },
	{ words: ['house'], title: 'House', wiki: 'House_music', text: 'Dance music from 1980s Chicago: a bass drum on every beat at about 120–128 beats per minute, with piano and soulful singing.', listen: 'A thump on every beat, a ticking cymbal in between, and a warm, steady dance rhythm.', audio: { file: 'House_Music_Demo.ogg', path: '8/88', credit: 'Wickethewok, CC BY-SA 3.0' } },
	{ words: ['dance-pop'], title: 'Dance-pop', wiki: 'Dance-pop', text: 'Pop songs built for the dance floor: a club beat under a catchy song with a big chorus.', listen: 'A club beat under a catchy pop song with a big chorus.' },
	{ words: ['liquid drum and bass', 'drum and bass'], title: 'Liquid drum and bass', wiki: 'Liquid_funk', text: 'A smooth, tuneful kind of drum and bass: very fast, chopped-up drums (about 170–175 beats per minute) under warm keyboards, very deep bass and soulful singing.', listen: 'Very fast drums with smooth, warm keyboards and a deep bass underneath.', audio: { file: 'Ars_Niemo_-_Small_Talk_Build_IV.ogg', path: '0/08', credit: 'Eric Niemeyer, CC BY 3.0' } },
	{ words: ['electroclash'], title: 'Electroclash', wiki: 'Electroclash', text: 'Early-2000s electronic music that mixed 1980s synth-pop with punk attitude: cold drum machines, buzzy synthesizers and flat, bored-sounding vocals.', listen: 'Cold machine drums, buzzy electronic sounds and cool, deadpan singing.' },
	{ words: ['boom-bap', 'boom bap'], title: 'Boom bap', wiki: 'Boom_bap', text: 'The classic 1990s New York hip-hop sound, named after its hard bass drum (boom) and cracking snare drum (bap): short pieces of old records looped, dusty drums and the rap up front.', listen: 'A hard boom and a cracking bap repeating under a slightly dusty loop, with the rap up front.' },
	{ words: ['trap beat', 'trap'], title: 'Trap', wiki: 'Trap_music', text: 'Hip-hop from the US South with booming 808 bass, very fast ticking cymbals and dark, sparse melodies. It usually feels slow and heavy even when the beat underneath is fast.', listen: 'Booming bass, fast rattling cymbals and a slow, heavy feel.' },
	{ words: ['neo-soul'], title: 'Neo-soul', wiki: 'Neo_soul', text: 'Soul music from the late 1990s on, mixing classic soul with the warm, complex sound of jazz and the beats of hip-hop (Erykah Badu, D’Angelo).', listen: 'A warm, jazzy sound, a laid-back beat and soulful, expressive singing.' },
	{ words: ['salsa'], title: 'Salsa', wiki: 'Salsa_music', text: 'Latin dance music born in New York’s Puerto Rican and Cuban communities: the clave rhythm, a bouncy repeating piano part, hand drums and bright trumpets and trombones.', listen: 'A bouncy repeating piano part, hand drums and bright horns, all fitted to one rhythm pattern.' },
	{ words: ['reggaeton'], title: 'Reggaeton', wiki: 'Reggaeton', text: 'Latin urban music from Puerto Rico built on the dembow drum pattern, mixing hip-hop, Jamaican dancehall and Latin pop.', listen: 'The boom-ch-boom-chick dembow beat with Latin pop tunes and half-rapped singing.', audio: { file: 'Perreo_Wiki.wav', path: '9/94', credit: 'ProtoplasmaKid, CC BY-SA 4.0' } },
	{ words: ['bossa nova'], title: 'Bossa nova', wiki: 'Bossa_nova', text: 'Brazilian music from the late 1950s that mixes samba rhythm with the rich sound of jazz: a soft voice, a nylon-string guitar and a gentle, swaying beat.', listen: 'A soft, intimate voice and a gentle guitar with a quiet, swaying Brazilian rhythm.' },
	{ words: ['chanson'], title: 'Chanson', wiki: 'Chanson', text: 'The French song tradition where the lyrics come first: poetic, storytelling songs, often with accordion and acoustic instruments (Piaf, Brel).', listen: 'Lyrics up front, sung expressively, with simple acoustic instruments such as accordion.' },
	{ words: ['city pop'], title: 'City pop', wiki: 'City_pop', text: 'Polished Japanese pop from the late 1970s and 1980s, influenced by funk, soft rock and jazz: bright, urban and upbeat.', listen: 'A glossy 1980s sound: funky bass, bright electric piano and smooth, upbeat singing.' },
	{ words: ['k-pop'], title: 'K-pop', wiki: 'K-pop', text: 'Pop music from South Korea: very polished songs that often switch style mid-song, several singers and rappers in one group, and a dance break made for the choreography.', listen: 'A slick, polished sound, a big catchy chorus, and often a change of style or a rap within the song.' },
	{ words: ['mandopop'], title: 'Mandopop', wiki: 'Mandopop', text: 'Pop music sung in Mandarin Chinese, from Taiwan, mainland China and beyond. Its ballads are known for piano, strings and big emotional choruses.', listen: 'Mandarin singing with a pop sound, often piano or strings and an emotional chorus.' },
	{ words: ['indie pop'], title: 'Indie pop', wiki: 'Indie_pop', text: 'Catchy pop with a homemade or guitar-band feel, more modest and personal than mainstream pop.', listen: 'A catchy tune with a lighter, less polished sound than chart pop.' },
	{ words: ['pop rock'], title: 'Pop rock', wiki: 'Pop_rock', text: 'Rock with guitars and live drums but pop songwriting: catchy hooks and big choruses.', listen: 'Live drums and guitars with a catchy, singalong chorus.' },
	{ words: ['punk rock'], title: 'Punk rock', wiki: 'Punk_rock', text: 'Fast, loud, raw rock from the mid-1970s: short songs, simple guitar parts and attitude over polish.', listen: 'Fast, loud, raw guitars and urgent singing, with no polish.' },
	{ words: ['metalcore'], title: 'Metalcore', wiki: 'Metalcore', text: 'A mix of heavy metal and hardcore punk: screamed verses, sung choruses, tight, heavy guitar patterns and slow, crushing breakdowns.', listen: 'Heavy, tight guitars, screamed verses, sung choruses and a slow, crushing heavy part.' },
	{ words: ['progressive metal'], title: 'Progressive metal', wiki: 'Progressive_metal', text: 'Heavy metal with big ambitions: unusual rhythms that are hard to count, long and complex songs and very skilled playing.', listen: 'Complex, heavy guitar parts, rhythms that are hard to count, and changing sections played with precision.' },
	{ words: ['progressive rock'], title: 'Progressive rock', wiki: 'Progressive_rock', text: 'Rock from the late 1960s on that borrows from classical music and jazz: long pieces, unusual rhythms and complex arrangements.', listen: 'Long, complex sections, rhythms that are hard to count, and changes of mood within one song.', audio: { file: 'The_Fourth_Colour.mp3', path: '4/48', credit: 'King Gizzard & the Lizard Wizard, public domain' } },
	{ words: ['traditional country'], title: 'Traditional country', wiki: 'Country_music', text: 'Country music in its older style: fiddle, pedal steel and acoustic guitar, plain storytelling and a twang in the voice.', listen: 'Fiddle, crying slide guitar and acoustic guitar with a plain, storytelling voice and a twang.' },
	{ words: ['acoustic blues'], title: 'Acoustic blues', wiki: 'Country_blues', text: 'Blues played on acoustic guitar, often solo, in the tradition of the Mississippi Delta: slide guitar, a bouncing shuffle rhythm and verses that follow the classic twelve-bar shape.', listen: 'An acoustic guitar, often with a sliding, wailing sound, a bouncing rhythm and a raw, expressive voice.' },
	{ words: ['trailer cue'], title: 'Trailer music', wiki: 'Trailer_music', text: 'Music written for film trailers: short, dramatic pieces that grow from quiet to huge in a couple of minutes, usually with an orchestra, pounding drums and big final hits.', listen: 'A clear build from small to enormous, with orchestra and drums, and a dramatic ending. Background music that never builds misses it.' },
	{ words: ['lo-fi hip hop'], title: 'Lo-fi hip hop', wiki: 'Lo-fi_music', text: 'Relaxed, deliberately worn-sounding hip-hop beats without rapping, made for studying or unwinding: slow drums, soft jazzy keyboards and gentle noise like an old record.', listen: 'A slow, mellow, looping beat with soft keyboards and a slightly muffled, old sound.' },
	{ words: ['post-rock'], title: 'Post-rock', wiki: 'Post-rock', text: 'Rock music, usually without singing, that uses guitars, bass and drums to build atmosphere and long journeys of sound instead of verse-and-chorus songs. Pieces often grow slowly from quiet to very loud.', listen: 'A long, slow build from a quiet, clean guitar to a huge, loud wall of guitars, with no singing.' },
	{ words: ['festival edm', 'edm'], title: 'EDM', wiki: 'Electronic_dance_music', text: 'Electronic dance music, here the big, bright, high-energy style played at large festivals, built around long build-ups and explosive drops.', listen: 'A loud, polished club sound with clear build-ups and big drops, made for a festival crowd.' },
	{ words: ['funk'], title: 'Funk', wiki: 'Funk', text: 'Dance music from 1960s and 70s America (James Brown, Parliament) where everything serves the rhythm: punchy bass, choppy guitar, tight drums and short horn blasts.', listen: 'A tight, bouncy rhythm that is hard to sit still to, with every instrument playing short parts that lock together.' },
	{ words: ['flamenco'], title: 'Flamenco', wiki: 'Flamenco', text: 'The music and dance of Andalusia in southern Spain: fiery guitar, hand clapping, stamping feet and passionate singing, with complex rhythms.', listen: 'Fast, fiery Spanish guitar with sharp strums, rapid notes and hand claps.' },
	{ words: ['bulerías', 'bulerias'], title: 'Bulerías', wiki: 'Bulerías', text: 'One of the fastest and most playful flamenco styles, counted in a 12-beat cycle with strong beats on 3, 6, 8, 10 and 12.', listen: 'A fast, jumpy 12-beat rhythm with claps on the strong beats. If it settles into steady groups of four, it is wrong.' },
	{ words: ['afrobeat'], title: 'Afrobeat', wiki: 'Afrobeat', text: 'Music created by Fela Kuti in 1970s Nigeria, mixing West African rhythms with funk and jazz: long, hypnotic grooves, many guitar and drum parts fitting together, and a punchy horn section.', listen: 'A long, hypnotic rhythm where many simple parts lock together, with horns and lots of drums and shakers.' },
	{ words: ['8-bit', 'chiptune'], title: 'Chiptune', wiki: 'Chiptune', text: 'Music made with, or imitating, the sound chips of old games consoles like the NES. Those chips could only play a few simple electronic beeps at once, giving a bright, video-game sound.', listen: 'Simple, bright beeping sounds like a 1980s video game, with no real instruments.' },
	{ words: ['synthwave'], title: 'Synthwave', wiki: 'Synthwave', text: 'Music from the 2010s on that recreates the sound of 1980s films and TV: warm synthesizers, big echoing drums and nostalgic melodies, like driving through a neon city at night.', listen: 'Warm 1980s-style electronic keyboards, punchy echoing drums and a nostalgic tune.' },
	{ words: ['celtic reel', 'reel'], title: 'Reel', wiki: 'Reel_(dance)', text: 'A fast Irish and Scottish folk dance tune with a steady, driving beat. Most reels have two parts, each played twice (AABB).', listen: 'A fast, driving dance tune where the melody runs along in quick, even notes.' },
	{ words: ['session feel'], title: 'Session', wiki: 'Irish_traditional_music_session', text: 'An informal gathering, often in an Irish pub, where musicians play traditional tunes together just for fun. The feel is lively and a little loose, not polished.', listen: 'Acoustic instruments playing together as if in a pub: lively and natural, not a slick studio recording.' },
	{ words: ['tango nuevo'], title: 'Tango nuevo', wiki: 'Nuevo_tango', text: 'A modern Argentine tango created by Astor Piazzolla in the 1950s, adding ideas from jazz and classical music: more tense, dramatic and complex than dance-hall tango.', listen: 'Dramatic tango rhythms with sharp accents, a tense mood and the breathy sound of the bandoneón.' }
];

// ── Patterns ──────────────────────────────────────────────────

const NOTE_NAMES: Record<string, string> = { flat: '♭', sharp: '♯' };
/** "D minor", "E-flat major", "F# minor". */
const KEY_RE = /\b([A-G])(?:[- ]?(flat|sharp)|([#b♭♯]))? (major|minor)\b/gi;
/** "7/8", "4/4", "3/4". */
const METER_RE = /(?<![\d/])(\d{1,2})\/(2|4|8|16)(?![\d/])/g;
/** "124 BPM", "140 bpm". */
const BPM_RE = /\b(\d{2,3}) ?bpm\b/gi;

function keyTerm(letter: string, acc: string | undefined, quality: string): MusicTerm {
	const a = acc ? (NOTE_NAMES[acc.toLowerCase()] ?? (acc === '#' ? '♯' : acc === 'b' ? '♭' : acc)) : '';
	const name = `${letter.toUpperCase()}${a} ${quality.toLowerCase()}`;
	const wikiName = `${letter.toUpperCase()}${a === '♭' ? '-flat' : a === '♯' ? '-sharp' : ''}_${quality.toLowerCase()}`;
	const minor = quality.toLowerCase() === 'minor';
	const root = (({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }) as Record<string, number>)[letter.toUpperCase()] + (a === '♭' ? -1 : a === '♯' ? 1 : 0);
	return {
		demo: { kind: 'key', root: (root + 12) % 12, minor, label: `Hear the ${name} scale and chord` },
		title: name,
		wiki: wikiName,
		text: `The key is the “home” of a piece: the note ${letter.toUpperCase()}${a} that the music keeps returning to and comes to rest on. ${minor ? 'A minor key tends to sound darker, sadder or more dramatic.' : 'A major key tends to sound brighter, happier and more settled.'}`,
		listen: minor
			? 'A darker, more serious mood. Naming the exact key by ear takes training, but a bright, happy sound is a clear miss.'
			: 'A bright, settled mood. Naming the exact key by ear takes training, but a dark, sad sound is a clear miss.'
	};
}

function meterTerm(n: number, d: number): MusicTerm {
	const extra =
		n === 4 && d === 4
			? ' The most common count in pop, rock and dance music.'
			: n === 3 && d === 4
				? ' The count of the waltz: ONE-two-three.'
				: [5, 7, 9, 11, 13].includes(n)
					? ` An odd count: the beats fall into uneven groups (for example ${n === 7 ? '2+2+3' : n === 9 ? '2+2+2+3' : n === 5 ? '3+2' : 'twos and threes'}), which makes the pulse feel lopsided and restless.`
					: '';
	const listen =
		n === 4 && d === 4
			? 'Count along: one-two-three-four, with the pattern restarting every four beats.'
			: n === 3 && d === 4
				? 'Count along: ONE-two-three. If it falls into fours, the count is wrong.'
				: [5, 7, 9, 11, 13].includes(n)
					? `Count along: the pattern should restart every ${n} beats and feel slightly lopsided. Many systems slip back into an even count of four.`
					: `Count along: the pattern should restart every ${n} beats.`;
	const groups =
		d === 8 && n % 3 === 0 && n > 3
			? Array(n / 3).fill(3)
			: { 5: [3, 2], 7: [2, 2, 3], 9: [2, 2, 2, 3], 11: [2, 2, 2, 2, 3], 13: [2, 2, 2, 2, 2, 3] }[n] ?? [n];
	const bpm = { 2: 60, 4: 100, 8: 240, 16: 400 }[d] ?? 100;
	return {
		title: `${n}/${d} time`,
		wiki: 'Time_signature',
		text: `A time signature: it says how the beats are grouped. In ${n}/${d}, each group (a bar) has ${n} beats${d >= 8 ? ', each one short and quick' : ''}.${extra}`,
		listen,
		demo: { kind: 'click', bpm, groups, bars: 4, label: groups.length > 1 ? `Hear ${n}/${d} counted ${groups.join('+')}` : `Hear ${n}/${d} counted` }
	};
}

function bpmTerm(n: number): MusicTerm {
	const feel = n < 80 ? 'slow' : n < 105 ? 'relaxed to moderate' : n < 135 ? 'the typical range of pop and dance music' : n < 160 ? 'fast' : 'very fast, as in drum and bass';
	return {
		title: `${n} BPM`,
		wiki: 'Tempo',
		text: `The speed of the music, in beats per minute: how many times a minute you would tap your foot. ${n} BPM is ${feel}.`,
		demo: { kind: 'click', bpm: n, groups: [4], bars: 4, label: `Hear ${n} BPM` },
		listen: `Tap along: about ${n} taps a minute, ${(n / 60).toFixed(1).replace(/\.0$/, '')} a second. A clearly faster or slower song, or one that drifts, misses it. Hip-hop and trap are often felt at half that speed.`
	};
}

// ── Finding terms in text ────────────────────────────────────

export type Segment = { text: string; term?: MusicTerm };

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Each word list as one pattern; a space also matches a hyphen and the other way round. */
const WORD_RE = new RegExp(
	TERMS.flatMap((t, i) => t.words.map((w, j) => ({ name: `t${i}_${j}`, p: escape(w).replace(/[ -]/g, '[ -]'), len: w.length })))
		.sort((a, b) => b.len - a.len)
		.map(({ name, p }) => `(?<${name}>${p})`)
		.join('|'),
	'giu'
);
const BOUNDARY = /[\p{L}\p{N}]/u;

/**
 * Text split into plain runs and explained terms. Each term is explained once,
 * where it first appears; overlapping matches keep the earlier, then the longer.
 */
export function annotate(text: string): Segment[] {
	type Hit = { start: number; end: number; key: string; term: MusicTerm };
	const hits: Hit[] = [];
	for (const m of text.matchAll(WORD_RE)) {
		const start = m.index!, end = start + m[0].length;
		if ((start > 0 && BOUNDARY.test(text[start - 1])) || (end < text.length && BOUNDARY.test(text[end]))) continue;
		const group = Object.entries(m.groups ?? {}).find(([, v]) => v !== undefined)![0];
		const i = +group.slice(1, group.indexOf('_'));
		hits.push({ start, end, key: `w${i}`, term: TERMS[i] });
	}
	for (const m of text.matchAll(KEY_RE)) {
		const term = keyTerm(m[1], m[2] ?? m[3], m[4]);
		hits.push({ start: m.index!, end: m.index! + m[0].length, key: term.title, term });
	}
	for (const m of text.matchAll(METER_RE)) {
		const term = meterTerm(+m[1], +m[2]);
		hits.push({ start: m.index!, end: m.index! + m[0].length, key: term.title, term });
	}
	for (const m of text.matchAll(BPM_RE)) hits.push({ start: m.index!, end: m.index! + m[0].length, key: 'bpm', term: bpmTerm(+m[1]) });

	hits.sort((a, b) => a.start - b.start || b.end - a.end);
	const out: Segment[] = [];
	const used = new Set<string>();
	let at = 0;
	for (const h of hits) {
		if (h.start < at || used.has(h.key)) continue;
		if (h.start > at) out.push({ text: text.slice(at, h.start) });
		out.push({ text: text.slice(h.start, h.end), term: h.term });
		used.add(h.key);
		at = h.end;
	}
	if (at < text.length) out.push({ text: text.slice(at) });
	return out;
}

export const wikiUrl = (t: MusicTerm) => `https://en.wikipedia.org/wiki/${encodeURIComponent(t.wiki).replace(/%2F/g, '/')}`;

/** Every fixed term's Wikipedia article, for checking the links. */
export const allWikiTitles = () => [...new Set(TERMS.map((t) => t.wiki))];
