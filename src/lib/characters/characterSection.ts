import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

import { gettext as _ } from 'resource:///org/gnome/shell/extensions/extension.js';

import { SignalMethods, registerClass } from '../common/gjs.js';
import { CharacterButton } from './characterButton.js';
import { CharacterCategory, CharacterRecord, DEFAULT_CHARACTER_COLUMNS } from './characterTypes.js';

const CHARACTER_BUTTON_SIZE_PX = 36;
const CHARACTER_ROW_SPACING_PX = 3;

const CharacterSectionSignals = {
	'character-selected': { param_types: [GObject.TYPE_STRING] },
	'character-activated': { param_types: [GObject.TYPE_STRING] },
	'clear-recents': {},
} as const;

@registerClass({
	Signals: CharacterSectionSignals,
})
export class CharacterSection extends St.BoxLayout {
	declare emit: SignalMethods<this, typeof CharacterSectionSignals>['emit'];

	public readonly category: CharacterCategory;
	private readonly _gridPlaceholder: Clutter.Actor;
	private readonly _gridBox: St.Widget;
	private readonly _gridLayout: Clutter.GridLayout;
	private _records: CharacterRecord[];
	private readonly _buttons: CharacterButton[] = [];
	private _columns: number = DEFAULT_CHARACTER_COLUMNS;
	private _spacing: number = CHARACTER_ROW_SPACING_PX;
	private _isMounted: boolean = false;
	private _inViewport: boolean = false;
	private _measuredHeight: number | null = null;

	constructor(category: CharacterCategory, title: string, records: CharacterRecord[]) {
		super({
			orientation: Clutter.Orientation.VERTICAL,
			style_class: 'character-section',
			x_expand: true,
			visible: records.length > 0,
		});

		this.category = category;
		this._records = records;

		this.add_child(this._createHeader(title, category === CharacterCategory.Recent));

		this._gridPlaceholder = new Clutter.Actor({
			layout_manager: new Clutter.BinLayout(),
			x_expand: true,
		});
		this._gridLayout = new Clutter.GridLayout({
			orientation: Clutter.Orientation.HORIZONTAL,
			column_spacing: this._spacing,
			row_spacing: CHARACTER_ROW_SPACING_PX,
		});
		this._gridBox = new St.Widget({
			style_class: 'character-grid-box',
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

	setRecords(records: CharacterRecord[], columns: number = DEFAULT_CHARACTER_COLUMNS, spacing: number = 3): void {
		this._records = records;
		this._isMounted = false;
		this._measuredHeight = null;
		this._buttons.length = 0;
		this._gridBox.destroy_all_children();
		this.visible = records.length > 0;
		this._columns = columns;
		this._spacing = spacing;
		this._updatePlaceholderHeight();
		if (this.visible && this._inViewport) {
			this.ensureMounted(columns, spacing);
		}
	}

	setGridMetrics(columns: number, spacing: number): void {
		if (this._columns === columns && this._spacing === spacing) return;
		this._columns = columns;
		this._spacing = spacing;
		this._measuredHeight = null;
		this._gridLayout.column_spacing = spacing;
		this._updatePlaceholderHeight();
		if (!this._isMounted) return;
		if (this._inViewport) this._repackButtons();
		else this._invalidateButtons();
	}

	setInViewport(inViewport: boolean, columns: number = this._columns, spacing: number = this._spacing): void {
		this._inViewport = inViewport;
		if (!this.visible) return;
		if (inViewport) {
			this.ensureMounted(columns, spacing);
			this._gridBox.visible = true;
			this._gridPlaceholder.height = -1;
		} else {
			this._updatePlaceholderHeight();
			this._gridBox.visible = false;
		}
	}

	ensureMounted(columns: number = DEFAULT_CHARACTER_COLUMNS, spacing: number = 3): void {
		if (this._records.length === 0) return;

		if (this._isMounted) {
			if (this._columns !== columns || this._spacing !== spacing) {
				this._columns = columns;
				this._spacing = spacing;
				this._measuredHeight = null;
				this._gridLayout.column_spacing = spacing;
				this._repackButtons();
			}
			return;
		}

		this._isMounted = true;
		this._columns = columns;
		this._spacing = spacing;
		this._gridLayout.column_spacing = spacing;
		this._createButtons();
	}

	private _estimateGridHeight(): number {
		if (this._records.length === 0) return 0;
		const rows = Math.ceil(this._records.length / Math.max(1, this._columns));
		const scaleFactor = St.ThemeContext.get_for_stage(global.stage)?.scale_factor ?? 1;
		const rowHeight = CHARACTER_BUTTON_SIZE_PX * scaleFactor;
		const rowSpacing = CHARACTER_ROW_SPACING_PX * scaleFactor;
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

	private _repackButtons(): void {
		this._buttons.length = 0;
		this._gridBox.destroy_all_children();
		this._createButtons();
	}

	private _createHeader(title: string, isRecent: boolean): St.BoxLayout {
		const box = new St.BoxLayout({
			style_class: 'character-section-header-box',
			x_expand: true,
			y_align: Clutter.ActorAlign.CENTER,
		});
		box.add_child(new St.Label({ style_class: 'character-section-header', text: title, x_expand: true }));
		if (isRecent) {
			const clearBtn = new St.Button({
				style_class: 'dialog-clear-button character-clear-recents-button',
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

	private _createButtons(): void {
		for (let i = 0; i < this._records.length; i++) {
			const record = this._records[i];
			if (!record) continue;

			const button = new CharacterButton(record.ch, record.n);
			button.connect('selected', (_actor, character: string) => {
				this.emit('character-selected', character);
			});
			button.connect('activated', (_actor, character: string) => {
				this.emit('character-activated', character);
			});

			this._buttons.push(button);
			this._gridLayout.attach(button, i % this._columns, Math.floor(i / this._columns), 1, 1);
		}
	}
}
