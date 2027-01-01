import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

import { gettext as _ } from 'resource:///org/gnome/shell/extensions/extension.js';

import { SignalMethods, registerClass } from '../common/gjs.js';
import { EmojiButton } from './emojiButton.js';
import { DEFAULT_EMOJI_COLUMNS, EmojiCategory, EmojiRecord, SkinTone, resolveEmoji } from './emojiTypes.js';

const EMOJI_BUTTON_SIZE_PX = 36;
const EMOJI_ROW_SPACING_PX = 3;

const Signals = {
	'emoji-selected': { param_types: [GObject.TYPE_STRING] },
	'emoji-activated': { param_types: [GObject.TYPE_STRING] },
	'clear-recents': {},
} as const;

@registerClass({ Signals })
export class EmojiSection extends St.BoxLayout {
	declare emit: SignalMethods<this, typeof Signals>['emit'];

	public readonly category: EmojiCategory;
	private readonly _gridPlaceholder: Clutter.Actor;
	private readonly _gridBox: St.Widget;
	private readonly _gridLayout: Clutter.GridLayout;
	private _records: EmojiRecord[];
	private readonly _buttons: EmojiButton[] = [];
	private _columns: number = DEFAULT_EMOJI_COLUMNS;
	private _spacing: number = EMOJI_ROW_SPACING_PX;
	private _isMounted: boolean = false;
	private _inViewport: boolean = false;
	private _appliedTone: SkinTone = SkinTone.Default;
	private _measuredHeight: number | null = null;

	constructor(category: EmojiCategory, title: string, records: EmojiRecord[]) {
		super({
			orientation: Clutter.Orientation.VERTICAL,
			style_class: 'emoji-section',
			x_expand: true,
			visible: records.length > 0,
		});
		this.category = category;
		this._records = records;

		this.add_child(this._createHeader(title, category === EmojiCategory.Recent));

		this._gridPlaceholder = new Clutter.Actor({
			layout_manager: new Clutter.BinLayout(),
			x_expand: true,
		});
		this._gridLayout = new Clutter.GridLayout({
			orientation: Clutter.Orientation.HORIZONTAL,
			column_spacing: this._spacing,
			row_spacing: EMOJI_ROW_SPACING_PX,
		});
		this._gridBox = new St.Widget({
			style_class: 'emoji-grid-box',
			layout_manager: this._gridLayout,
			x_expand: true,
			x_align: Clutter.ActorAlign.START,
			visible: false,
		});
		this._gridBox.connect('notify::allocation', () => {
			if (!this._gridBox.visible) return;
			const height = Math.round(this._gridBox.height);
			if (height > 0) this._measuredHeight = height;
		});
		this._gridPlaceholder.add_child(this._gridBox);
		this.add_child(this._gridPlaceholder);
		this._updatePlaceholderHeight();
	}

	get isMounted(): boolean {
		return this._isMounted;
	}

	get recordCount(): number {
		return this._records.length;
	}

	get estimatedHeight(): number {
		const headerEstimate = 28;
		return headerEstimate + (this._measuredHeight ?? this._estimateGridHeight());
	}

	setRecords(records: EmojiRecord[], tone = SkinTone.Default, columns = DEFAULT_EMOJI_COLUMNS, spacing = 3): void {
		this._records = records;
		this._isMounted = false;
		this._measuredHeight = null;
		this._buttons.length = 0;
		this._gridBox.destroy_all_children();
		this.visible = records.length > 0;
		this._columns = columns;
		this._spacing = spacing;
		this._updatePlaceholderHeight();
		if (this.visible && this._inViewport) this.ensureMounted(tone, columns, spacing);
	}

	setGridMetrics(columns: number, spacing: number, tone: SkinTone): void {
		if (this._columns === columns && this._spacing === spacing) return;
		this._columns = columns;
		this._spacing = spacing;
		this._measuredHeight = null;
		this._gridLayout.column_spacing = spacing;
		this._updatePlaceholderHeight();
		if (!this._isMounted) return;
		if (this._inViewport) this._repackButtons(tone);
		else this._invalidateButtons();
	}

	setInViewport(
		inViewport: boolean,
		tone = SkinTone.Default,
		columns = this._columns,
		spacing = this._spacing,
	): void {
		this._inViewport = inViewport;
		if (!this.visible) return;
		if (inViewport) {
			this.ensureMounted(tone, columns, spacing);
			this._gridBox.visible = true;
			this._gridPlaceholder.height = -1;
		} else {
			this._updatePlaceholderHeight();
			this._gridBox.visible = false;
		}
	}

	ensureMounted(tone = SkinTone.Default, columns = DEFAULT_EMOJI_COLUMNS, spacing = 3): void {
		if (this._records.length === 0) return;
		if (this._isMounted) {
			if (this._columns !== columns || this._spacing !== spacing) {
				this._columns = columns;
				this._spacing = spacing;
				this._measuredHeight = null;
				this._gridLayout.column_spacing = spacing;
				this._repackButtons(tone);
			} else if (this._appliedTone !== tone) {
				this.updateSkinTone(tone);
			}
			return;
		}
		this._isMounted = true;
		this._columns = columns;
		this._spacing = spacing;
		this._gridLayout.column_spacing = spacing;
		this._createButtons(tone);
	}

	updateSkinTone(tone: SkinTone): void {
		if (!this._isMounted) return;
		this._appliedTone = tone;
		for (let i = 0; i < this._records.length; i++) {
			const record = this._records[i];
			const button = this._buttons[i];
			if (record?.s && button) button.updateEmoji(resolveEmoji(record, tone));
		}
	}

	private _estimateGridHeight(): number {
		if (this._records.length === 0) return 0;
		const rows = Math.ceil(this._records.length / Math.max(1, this._columns));
		const scaleFactor = St.ThemeContext.get_for_stage(global.stage)?.scale_factor ?? 1;
		const rowHeight = EMOJI_BUTTON_SIZE_PX * scaleFactor;
		const rowSpacing = EMOJI_ROW_SPACING_PX * scaleFactor;
		return Math.round(rows * rowHeight + Math.max(0, rows - 1) * rowSpacing);
	}

	private _updatePlaceholderHeight(): void {
		this._gridPlaceholder.height = this._measuredHeight ?? this._estimateGridHeight();
	}

	private _invalidateButtons(): void {
		this._isMounted = false;
		this._buttons.length = 0;
		this._gridBox.destroy_all_children();
	}

	private _createHeader(title: string, isRecent: boolean): St.BoxLayout {
		const box = new St.BoxLayout({
			style_class: 'emoji-section-header-box',
			x_expand: true,
			y_align: Clutter.ActorAlign.CENTER,
		});
		box.add_child(new St.Label({ style_class: 'emoji-section-header', text: title, x_expand: true }));
		if (isRecent) {
			const clearBtn = new St.Button({
				style_class: 'dialog-clear-button emoji-clear-recents-button',
				label: _('Clear'),
				can_focus: true,
				track_hover: true,
				y_align: Clutter.ActorAlign.CENTER,
				x_align: Clutter.ActorAlign.END,
				accessible_name: _('Clear Recents'),
			});
			clearBtn.connect('clicked', () => this.emit('clear-recents'));
			box.add_child(clearBtn);
		}
		return box;
	}

	private _repackButtons(tone: SkinTone): void {
		this._buttons.length = 0;
		this._gridBox.destroy_all_children();
		this._createButtons(tone);
	}

	private _createButtons(tone: SkinTone): void {
		this._appliedTone = tone;
		for (let i = 0; i < this._records.length; i++) {
			const record = this._records[i];
			if (!record) continue;
			const button = new EmojiButton(resolveEmoji(record, tone), record.n);
			button.connect('selected', (_actor, emoji: string) => this.emit('emoji-selected', emoji));
			button.connect('activated', (_actor, emoji: string) => this.emit('emoji-activated', emoji));
			this._buttons.push(button);
			this._gridLayout.attach(button, i % this._columns, Math.floor(i / this._columns), 1, 1);
		}
	}
}
