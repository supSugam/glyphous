import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

import { SignalMethods, registerClass } from '../common/gjs.js';
import { CharacterDataManager } from './characterData.js';
import { CharacterSection } from './characterSection.js';
import {
	CHARACTER_CATEGORY_DEFINITIONS,
	CharacterCategory,
	CharacterRecord,
	DEFAULT_CHARACTER_COLUMNS,
} from './characterTypes.js';

const MIN_VIEWPORT_HEIGHT_PX = 520;
const MIN_VIEWPORT_BUFFER_PX = 240;

const Signals = {
	'character-selected': { param_types: [GObject.TYPE_STRING] },
	'character-activated': { param_types: [GObject.TYPE_STRING] },
	'clear-recents': {},
} as const;

@registerClass({ Signals })
export class CharacterSectionsContainer extends St.BoxLayout {
	declare emit: SignalMethods<this, typeof Signals>['emit'];

	public readonly sections: Map<CharacterCategory, CharacterSection> = new Map();
	private _columns: number = DEFAULT_CHARACTER_COLUMNS;
	private _spacing: number = 3;

	constructor(dataManager: CharacterDataManager, recentRecords: CharacterRecord[]) {
		super({ orientation: Clutter.Orientation.VERTICAL, style_class: 'character-continuous-box', x_expand: true });

		for (const { id, label } of CHARACTER_CATEGORY_DEFINITIONS) {
			const isRecent = id === CharacterCategory.Recent;
			const records = isRecent ? recentRecords : dataManager.getCharactersByCategory(id);
			const section = new CharacterSection(id, label, records);
			section.connect('character-selected', (_actor, char: string) => this.emit('character-selected', char));
			section.connect('character-activated', (_actor, char: string) => this.emit('character-activated', char));
			section.connect('clear-recents', () => this.emit('clear-recents'));
			this.sections.set(id, section);
			this.add_child(section);
		}
	}

	mountInitial(columns: number = DEFAULT_CHARACTER_COLUMNS, spacing: number = 3): void {
		this._columns = columns;
		this._spacing = spacing;
		this.updateGridMetrics(columns, spacing);
		this.updateVisibleRange(0, MIN_VIEWPORT_HEIGHT_PX);
	}

	ensureCategoryMounted(category: CharacterCategory): void {
		this.sections.get(category)?.setInViewport(true, this._columns, this._spacing);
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
			section.setInViewport(inViewport, this._columns, this._spacing);
		}
	}

	updateGridMetrics(columns: number, spacing: number): void {
		this._columns = columns;
		this._spacing = spacing;
		for (const section of this.sections.values()) {
			section.setGridMetrics(columns, spacing);
		}
	}

	updateRecentRecords(
		recentRecords: CharacterRecord[],
		columns: number = DEFAULT_CHARACTER_COLUMNS,
		spacing: number = 3,
	): void {
		this._columns = columns;
		this._spacing = spacing;
		this.sections.get(CharacterCategory.Recent)?.setRecords(recentRecords, this._columns, this._spacing);
	}
}
