// YouTube Popular This Year Extension
// Adds a "Popular This Year" filter to YouTube channel video pages

const BUTTON_LABEL = '🔥 Popular This Year';
const BUTTON_LABEL_LOADING = '🔥 Loading...';
const CHIP_BAR_SELECTOR = 'chip-bar-view-model, ytd-feed-filter-chip-bar-renderer #chips, yt-chip-cloud-modern, yt-chip-cloud, #chips-container';

class YouTubePopularThisYear {
  constructor() {
    this.isActive = false;
    this.originalVideos = [];
    this.filteredVideos = [];
    this.twelveMonthsAgo = new Date();
    this.twelveMonthsAgo.setMonth(this.twelveMonthsAgo.getMonth() - 12);
    this.observer = null;
    this.buttonAdded = false;
    this.waitObserver = null;
    this.isLoading = false;

    this.init();
  }

  init() {
    if (this.isChannelPage()) {
      this.waitForChipBar();
      this.setupButtonGuard();
    }
  }

  isChannelPage() {
    const path = window.location.pathname;
    return path.includes('/channel/') ||
           path.includes('/c/') ||
           path.includes('/user/') ||
           path.includes('/@');
  }

  waitForChipBar() {
    // Try immediately
    const chipBar = document.querySelector(CHIP_BAR_SELECTOR);
    if (chipBar) {
      this.addButton();
      return;
    }

    // Watch for it to appear
    this.waitObserver = new MutationObserver(() => {
      if (this.buttonAdded) {
        this.waitObserver.disconnect();
        this.waitObserver = null;
        return;
      }
      if (document.querySelector(CHIP_BAR_SELECTOR)) {
        this.waitObserver.disconnect();
        this.waitObserver = null;
        this.addButton();
      }
    });

    this.waitObserver.observe(document.body, { childList: true, subtree: true });
  }

  setupButtonGuard() {
    // Re-add button if YouTube removes it (SPA navigation within channel)
    this.observer = new MutationObserver((mutations) => {
      if (!this.buttonAdded) return;
      // Only check if our button was removed
      if (!document.querySelector('.popular-this-year-btn')) {
        this.buttonAdded = false;
        setTimeout(() => this.addButton(), 200);
      }
    });

    this.observer.observe(document.body, { childList: true, subtree: true });
  }

  addButton() {
    if (this.buttonAdded) return;
    if (document.querySelector('.popular-this-year-btn')) {
      this.buttonAdded = true;
      return;
    }

    const chipBar = document.querySelector(CHIP_BAR_SELECTOR);
    if (!chipBar) return;

    const button = document.createElement('button');
    button.className = 'popular-this-year-btn';
    button.textContent = this.isActive ? BUTTON_LABEL : BUTTON_LABEL;
    if (this.isActive) button.classList.add('active');
    button.addEventListener('click', () => this.handleClick());

    // New YouTube layout: chip-bar-view-model with scroll container
    const scrollContainer = chipBar.querySelector('.ytChipBarViewModelChipBarScrollContainer');
    if (scrollContainer) {
      scrollContainer.appendChild(button);
    } else {
      // Legacy: insert after chip bar
      const parent = chipBar.parentElement;
      if (parent) {
        parent.style.display = 'flex';
        parent.style.alignItems = 'center';
        parent.style.gap = '8px';
        chipBar.after(button);
      } else {
        chipBar.appendChild(button);
      }
    }

    this.buttonAdded = true;

    // Watch for YouTube's native chip clicks — deactivate our filter
    const chipContainer = scrollContainer || chipBar;
    chipContainer.addEventListener('click', (e) => {
      if (e.target.closest('.popular-this-year-btn')) return;
      if (this.isActive) {
        this.isActive = false;
        this.updateButtonState(BUTTON_LABEL, false, false);
      }
    });
  }

  handleClick() {
    if (this.isLoading) return;

    if (this.isActive) {
      this.resetToOriginal();
    } else {
      this.applyFilter();
    }
  }

  applyFilter() {
    this.isLoading = true;
    this.updateButtonState(BUTTON_LABEL_LOADING, false, true);

    this.waitForVideos().then(videoElements => {
      this.isLoading = false;

      if (videoElements.length === 0) {
        this.updateButtonState(BUTTON_LABEL, false, false);
        return;
      }

      this.originalVideos = this.extractVideoData();

      // Keep videos from past 12 months (include if date unparseable)
      this.filteredVideos = this.originalVideos.filter(video => {
        if (!video.uploadDate) return true;
        return video.uploadDate >= this.twelveMonthsAgo;
      });

      // Sort by view count descending
      this.filteredVideos.sort((a, b) => b.viewCount - a.viewCount);

      this.updateVideoDisplay();
      this.isActive = true;
      this.updateButtonState(BUTTON_LABEL, true, false);
    });
  }

  resetToOriginal() {
    this.updateVideoDisplay(this.originalVideos);
    this.isActive = false;
    this.updateButtonState(BUTTON_LABEL, false, false);
  }

  updateButtonState(text, active, disabled) {
    const btn = document.querySelector('.popular-this-year-btn');
    if (!btn) return;
    btn.textContent = text;
    btn.disabled = disabled;
    if (active) {
      btn.classList.add('active');
    } else {
      btn.classList.remove('active');
    }
  }

  waitForVideos() {
    const selector = 'ytd-rich-grid-renderer #contents ytd-rich-item-renderer, #contents ytd-rich-item-renderer, #contents ytd-video-renderer';

    return new Promise((resolve) => {
      const existing = document.querySelectorAll(selector);
      if (existing.length > 0) {
        resolve(existing);
        return;
      }

      const observer = new MutationObserver(() => {
        const videos = document.querySelectorAll(selector);
        if (videos.length > 0) {
          observer.disconnect();
          clearTimeout(timeout);
          resolve(videos);
        }
      });

      observer.observe(document.body, { childList: true, subtree: true });

      const timeout = setTimeout(() => {
        observer.disconnect();
        resolve(document.querySelectorAll(selector));
      }, 10000);
    });
  }

  extractVideoData() {
    const videos = [];
    const videoElements = document.querySelectorAll('ytd-rich-grid-renderer #contents ytd-rich-item-renderer, #contents ytd-rich-item-renderer, #contents ytd-video-renderer');

    videoElements.forEach((element, index) => {
      const data = this.parseVideoElement(element, index);
      if (data) videos.push(data);
    });

    return videos;
  }

  parseVideoElement(element, index) {
    try {
      const titleEl = element.querySelector('#video-title, a#video-title, h3 a');
      if (!titleEl) return null;

      const title = titleEl.textContent.trim();
      const videoUrl = titleEl.href;
      const allText = element.textContent || '';

      // View count: match "1.3K views", "347 views", "2M views", etc.
      const viewMatch = allText.match(/([\d][,.\d]*\s*[KkMmBb]?)\s*views?/i);
      let viewCount = 0;
      if (viewMatch) {
        viewCount = this.parseViewCount(viewMatch[1]);
      }

      // Date: match "10 days ago", "1 month ago", "2 years ago", etc.
      const dateMatch = allText.match(/(\d+)\s*(hour|day|week|month|year)s?\s*ago/i);
      let uploadDate = null;
      if (dateMatch) {
        uploadDate = this.parseRelativeDate(parseInt(dateMatch[1]), dateMatch[2].toLowerCase());
      }

      return { element, title, url: videoUrl, viewCount, uploadDate, originalIndex: index };
    } catch {
      return null;
    }
  }

  parseViewCount(text) {
    if (!text) return 0;
    const cleaned = text.replace(/[,\s]/g, '').toLowerCase();
    const num = parseFloat(cleaned);
    if (isNaN(num)) return 0;

    if (cleaned.endsWith('k')) return Math.floor(num * 1000);
    if (cleaned.endsWith('m')) return Math.floor(num * 1000000);
    if (cleaned.endsWith('b')) return Math.floor(num * 1000000000);
    return Math.floor(num);
  }

  parseRelativeDate(amount, unit) {
    const now = new Date();
    switch (unit) {
      case 'hour': return new Date(now.getTime() - amount * 3600000);
      case 'day': return new Date(now.getTime() - amount * 86400000);
      case 'week': return new Date(now.getTime() - amount * 604800000);
      case 'month': { const d = new Date(now); d.setMonth(d.getMonth() - amount); return d; }
      case 'year': { const d = new Date(now); d.setFullYear(d.getFullYear() - amount); return d; }
      default: return null;
    }
  }

  updateVideoDisplay(videos = this.filteredVideos) {
    const container = document.querySelector('ytd-rich-grid-renderer #contents, ytd-section-list-renderer #contents');
    if (!container) return;

    // Remove video elements only
    const existing = container.querySelectorAll(':scope > ytd-rich-item-renderer, :scope > ytd-video-renderer');
    existing.forEach(el => el.remove());

    // Re-add in order, before any non-video children (like continuation items)
    const insertPoint = container.querySelector(':scope > :not(ytd-rich-item-renderer):not(ytd-video-renderer)');
    videos.forEach(video => {
      if (insertPoint) {
        container.insertBefore(video.element, insertPoint);
      } else {
        container.appendChild(video.element);
      }
    });
  }

  cleanup() {
    if (this.observer) { this.observer.disconnect(); this.observer = null; }
    if (this.waitObserver) { this.waitObserver.disconnect(); this.waitObserver = null; }
    this.buttonAdded = false;
  }
}

// --- Lifecycle ---

let currentInstance = null;

function initExtension() {
  if (currentInstance) currentInstance.cleanup();
  currentInstance = new YouTubePopularThisYear();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initExtension);
} else {
  initExtension();
}

// SPA navigation handler
let currentUrl = window.location.href;
const urlObserver = new MutationObserver(() => {
  if (window.location.href !== currentUrl) {
    currentUrl = window.location.href;
    if (currentInstance) { currentInstance.cleanup(); currentInstance = null; }
    document.querySelectorAll('.popular-this-year-btn').forEach(btn => btn.remove());
    setTimeout(initExtension, 1000);
  }
});

urlObserver.observe(document.body, { childList: true, subtree: true });
