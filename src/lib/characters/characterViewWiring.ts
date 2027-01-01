import St from 'gi://St';

import { CharacterBottomBar } from './characterBottomBar.js';
import { CharacterScrollSpy } from './characterScrollSpy.js';
import { CharacterSectionsContainer } from './characterSectionsContainer.js';
import { CharacterCategory } from './characterTypes.js';
import { RecentCharactersStore } from './recentCharactersStore.js';

export function setupCharacterBottomBar(
	scrollView: St.ScrollView,
	bottomBar: CharacterBottomBar,
	sectionsContainer: CharacterSectionsContainer,
	recentStore: RecentCharactersStore,
	onRecentCleared?: () => void,
): CharacterScrollSpy {
	const scrollSpy = new CharacterScrollSpy(scrollView, sectionsContainer.sections, bottomBar.categoryBar);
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
		const category = cat as CharacterCategory;
		sectionsContainer.ensureCategoryMounted(category);
		const targetSection = sectionsContainer.sections.get(category);
		if (targetSection) {
			sectionsContainer.updateVisibleRange(
				targetSection.get_allocation_box().y1,
				scrollView.vadjustment.page_size,
			);
		}
		scrollSpy.scrollToCategory(category);
	});

	sectionsContainer.connect('clear-recents', () => {
		recentStore.clear();
		onRecentCleared?.();
	});

	return scrollSpy;
}
