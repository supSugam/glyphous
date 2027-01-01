import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

import { SignalMethods, registerClass } from '../common/gjs.js';
import { EmojiDataManager } from './emojiData.js';
import { EmojiSection } from './emojiSection.js';
import { CATEGORY_DEFINITIONS, DEFAULT_EMOJI_COLUMNS, EmojiCategory, EmojiRecord, SkinTone } from './emojiTypes.js';

const MIN_VIEWPORT_HEIGHT_PX = 520;
const MIN_VIEWPORT_BUFFER_PX = 240;

const Signals = {
	'emoji-selected': { param_types: [GObject.TYPE_STRING] },
	'emoji-activated': { param_types: [GObject.TYPE_STRING] },
	'clear-recents': {},
} as const;

@registerClass({ Signals })
export class EmojiSectionsContainer extends St.BoxLayout {
	declare emit: SignalMethods<this, typeof Signals>['emit'];

	public readonly sections: Map<EmojiCategory, EmojiSection> = new Map();
	private _columns: number = DEFAULT_EMOJI_COLUMNS;
	private _spacing: number = 3;
	private _tone: SkinTone = SkinTone.Default;

	constructor(dataManager: EmojiDataManager, recentRecords: EmojiRecord[]) {
		super({ orientation: Clutter.Orientation.VERTICAL, style_class: 'emoji-continuous-box', x_expand: true });

		for (const { id, label } of CATEGORY_DEFINITIONS) {
			const isRecent = id === EmojiCategory.Recent;
			const records = isRecent ? recentRecords : dataManager.getEmojisByCategory(id);
			const section = new EmojiSection(id, label, records);
			section.connect('emoji-selected', (_actor, emoji: string) => this.emit('emoji-selected', emoji));
			section.connect('emoji-activated', (_actor, emoji: string) => this.emit('emoji-activated', emoji));
			section.connect('clear-recents', () => this.emit('clear-recents'));
			this.sections.set(id, section);
			this.add_child(section);
		}
	}

	mountInitial(tone: SkinTone, columns: number = DEFAULT_EMOJI_COLUMNS, spacing: number = 3): void {
		this._tone = tone;
		this._columns = columns;
		this._spacing = spacing;
		this.updateGridMetrics(columns, spacing, tone);
		this.updateVisibleRange(0, MIN_VIEWPORT_HEIGHT_PX);
	}

	ensureCategoryMounted(category: EmojiCategory, tone: SkinTone = this._tone): void {
		this._tone = tone;
		this.sections.get(category)?.setInViewport(true, tone, this._columns, this._spacing);
	}

	updateVisibleRange(scrollValue: number, viewportHeight: number): void {
		const effectiveHeight = viewportHeight > 0 ? viewportHeight : MIN_VIEWPORT_HEIGHT_PX;
		const buffer = Math.max(MIN_VIEWPORT_BUFFER_PX, effectiveHeight);
		const viewTop = scrollValue - buffer;
		const viewBottom = scrollValue + effectiveHeight + buffer;

		let fallbackY = 0;
		for (const section of this.sections.values()) {
			if (!section.visible) continue;
			const box = section.get_allocation_box();
			const hasAllocation = box.y2 > box.y1;
			const top = hasAllocation ? box.y1 : fallbackY;
			const bottom = hasAllocation ? box.y2 : fallbackY + section.estimatedHeight;
			fallbackY = bottom;

			const inViewport = bottom >= viewTop && top <= viewBottom;
			section.setInViewport(inViewport, this._tone, this._columns, this._spacing);
		}
	}

	updateGridMetrics(columns: number, spacing: number, tone: SkinTone): void {
		this._tone = tone;
		this._columns = columns;
		this._spacing = spacing;
		for (const section of this.sections.values()) {
			section.setGridMetrics(columns, spacing, tone);
		}
	}

	updateSkinTone(tone: SkinTone): void {
		this._tone = tone;
		for (const section of this.sections.values()) {
			if (section.isMounted) section.updateSkinTone(tone);
		}
	}

	updateRecentRecords(
		recentRecords: EmojiRecord[],
		tone: SkinTone,
		columns: number = DEFAULT_EMOJI_COLUMNS,
		spacing: number = 3,
	): void {
		this._tone = tone;
		this._columns = columns;
		this._spacing = spacing;
		this.sections.get(EmojiCategory.Recent)?.setRecords(recentRecords, tone, this._columns, this._spacing);
	}
}
