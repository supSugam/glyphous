import St from 'gi://St';

import { EmojiBottomBar } from './emojiBottomBar.js';
import { EmojiScrollSpy } from './emojiScrollSpy.js';
import { EmojiSectionsContainer } from './emojiSectionsContainer.js';
import { EmojiTonePopup } from './emojiTonePopup.js';
import { EmojiCategory } from './emojiTypes.js';
import { RecentEmojisStore } from './recentEmojisStore.js';

export function setupEmojiBottomBar(
	scrollView: St.ScrollView,
	tonePopup: EmojiTonePopup,
	bottomBar: EmojiBottomBar,
	sectionsContainer: EmojiSectionsContainer,
	recentStore: RecentEmojisStore,
	onRecentCleared?: () => void,
	onToneChanged?: (tone: number) => void,
): EmojiScrollSpy {
	tonePopup.connect('tone-selected', (_actor, tone: number) => bottomBar.selectTone(tone));

	const scrollSpy = new EmojiScrollSpy(scrollView, sectionsContainer.sections, bottomBar.categoryBar);
	const syncViewport = () => {
		if (!sectionsContainer.visible) return;
		const { value, page_size: pageSize } = scrollView.vadjustment;
		sectionsContainer.updateVisibleRange(value, pageSize);
		scrollSpy.onScroll();
	};
	scrollView.vadjustment.connect('notify::value', syncViewport);
	scrollView.vadjustment.connect('notify::page-size', syncViewport);

	bottomBar.setRecentVisible(recentStore.hasRecents);
	bottomBar.connect('category-selected', (_actor, cat: string) => {
		const category = cat as EmojiCategory;
		tonePopup.close();
		sectionsContainer.ensureCategoryMounted(category, bottomBar.tone);
		const targetSection = sectionsContainer.sections.get(category);
		if (targetSection) {
			sectionsContainer.updateVisibleRange(
				targetSection.get_allocation_box().y1,
				scrollView.vadjustment.page_size,
			);
		}
		scrollSpy.scrollToCategory(category);
	});
	bottomBar.connect('toggle-popup', () => tonePopup.toggle());
	bottomBar.connect('tone-changed', (_actor, tone: number) => {
		sectionsContainer.updateSkinTone(tone);
		onToneChanged?.(tone);
	});

	sectionsContainer.connect('clear-recents', () => {
		recentStore.clear();
		onRecentCleared?.();
	});

	return scrollSpy;
}
