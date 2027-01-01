import GLib from 'gi://GLib';
import Gio from 'gi://Gio';

import type CopyousExtension from '../../extension.js';
import { EmojiCategory, EmojiRecord, SkinTone } from './emojiTypes.js';

interface IndexedEmoji {
	record: EmojiRecord;
	name: string;
	nameWords: string[];
	keywords: string[];
}

const SCORE_EXACT_EMOJI = 1000;
const SCORE_EXACT_NAME = 200;
const SCORE_EXACT_KEYWORD = 80;
const SCORE_NAME_WORD_PREFIX = 45;
const SCORE_KEYWORD_PREFIX = 30;
const SCORE_NAME_PREFIX = 25;
const SCORE_NAME_SUBSTRING = 20;
const SCORE_KEYWORD_SUBSTRING = 10;
const MIN_SUBSTRING_TOKEN_LENGTH = 3;

function scoreEmojiToken(entry: IndexedEmoji, token: string): number {
	if (entry.record.e === token) return SCORE_EXACT_EMOJI;

	let best = 0;
	for (const keyword of entry.keywords) {
		if (keyword === token) {
			best = Math.max(best, SCORE_EXACT_KEYWORD);
			break;
		}
		if (keyword.startsWith(token)) {
			best = Math.max(best, SCORE_KEYWORD_PREFIX);
		} else if (token.length >= MIN_SUBSTRING_TOKEN_LENGTH && keyword.includes(token)) {
			best = Math.max(best, SCORE_KEYWORD_SUBSTRING);
		}
	}

	if (entry.nameWords.some((word) => word.startsWith(token))) {
		best = Math.max(best, SCORE_NAME_WORD_PREFIX);
	} else if (entry.name.includes(token)) {
		best = Math.max(best, SCORE_NAME_SUBSTRING);
	}

	return best;
}

export class EmojiDataManager {
	private _emojis: EmojiRecord[] = [];
	private _searchIndex: IndexedEmoji[] = [];
	private readonly _byCategory: Map<EmojiCategory, EmojiRecord[]> = new Map();
	private _isLoaded: boolean = false;

	constructor(private readonly _ext: CopyousExtension) {}

	load(): void {
		if (this._isLoaded) return;
		this._isLoaded = true;

		let jsonText: string | null = null;
		try {
			const bytes = Gio.resources_lookup_data(
				'/org/gnome/Shell/Extensions/glyphous/data/emoji.json',
				Gio.ResourceLookupFlags.NONE,
			);
			const data = bytes.get_data();
			if (data) jsonText = new TextDecoder().decode(data);
		} catch {
			// Fallback to direct file read if resource is unavailable
			const file = this._ext.dir.get_child('resources').get_child('data').get_child('emoji.json');
			if (file.query_exists(null)) {
				const [success, contents] = GLib.file_get_contents(file.get_path()!);
				if (success) jsonText = new TextDecoder().decode(contents);
			}
		}

		if (!jsonText) return;

		try {
			this._emojis = JSON.parse(jsonText) as EmojiRecord[];
			this._searchIndex = this._emojis.map((record) => {
				const name = record.n.toLowerCase();
				return {
					record,
					name,
					nameWords: name.split(/[\s-]+/).filter(Boolean),
					keywords: record.k.map((keyword) => keyword.toLowerCase()),
				};
			});
			for (const emoji of this._emojis) {
				let list = this._byCategory.get(emoji.c);
				if (!list) {
					list = [];
					this._byCategory.set(emoji.c, list);
				}
				list.push(emoji);
			}
		} catch (error) {
			this._ext.logger.error('Failed to parse emoji dataset', error);
		}
	}

	getEmojisByCategory(category: EmojiCategory): EmojiRecord[] {
		this.load();
		return this._byCategory.get(category) ?? [];
	}

	getDisplayEmoji(record: EmojiRecord, tone: SkinTone): string {
		if (tone === SkinTone.Default || !record.s) return record.e;
		const variation = record.s[tone - 1];
		return variation ?? record.e;
	}

	searchEmojis(query: string, limit: number = 72): EmojiRecord[] {
		this.load();
		const trimmed = query.trim();
		if (!trimmed) return [];

		const normalized = trimmed.toLowerCase();
		const tokens = normalized.split(/\s+/).filter(Boolean);
		const ranked: { record: EmojiRecord; score: number }[] = [];

		for (const entry of this._searchIndex) {
			let score = 0;
			if (entry.record.e === trimmed) {
				score += SCORE_EXACT_EMOJI;
			} else {
				let matchedAll = true;
				for (const token of tokens) {
					const tokenScore = scoreEmojiToken(entry, token);
					if (tokenScore === 0) {
						matchedAll = false;
						break;
					}
					score += tokenScore;
				}
				if (!matchedAll) continue;
			}

			if (entry.name === normalized) score += SCORE_EXACT_NAME;
			else if (entry.name.startsWith(normalized)) score += SCORE_NAME_PREFIX;

			ranked.push({ record: entry.record, score });
		}

		ranked.sort((a, b) => b.score - a.score);
		return ranked.slice(0, limit).map((item) => item.record);
	}
}
