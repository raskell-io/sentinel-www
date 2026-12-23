// =============================================================================
// Search - Elasticlunr-powered with keyboard navigation
// =============================================================================

(function() {
  'use strict';

  let searchIndex = null;
  let indexLoading = null;
  const thisScript = document.currentScript;
  let searchOverlay = null;
  let searchInput = null;
  let searchResults = null;
  let selectedIndex = -1;

  function initSearch() {
    searchOverlay = document.querySelector('.search-overlay');
    searchInput = document.querySelector('.search__input');
    searchResults = document.querySelector('.search__results');

    if (!searchOverlay || !searchInput) return;

    setupListeners();

    // Search index is loaded lazily (see loadIndex); use it if a page already provides it
    if (typeof window.searchIndex !== 'undefined' && typeof elasticlunr !== 'undefined') {
      searchIndex = elasticlunr.Index.load(window.searchIndex);
    }
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  // Fetch elasticlunr and the (large) search index on first use only
  function loadIndex() {
    if (searchIndex) return Promise.resolve();
    if (indexLoading) return indexLoading;
    const lunrSrc = thisScript && thisScript.dataset.lunrSrc;
    const indexSrc = thisScript && thisScript.dataset.indexSrc;
    if (!lunrSrc || !indexSrc) return Promise.resolve();
    indexLoading = loadScript(lunrSrc)
      .then(() => loadScript(indexSrc))
      .then(() => {
        searchIndex = elasticlunr.Index.load(window.searchIndex);
        if (searchInput && searchInput.value.trim()) performSearch();
      })
      .catch(() => { indexLoading = null; });
    return indexLoading;
  }

  function setupListeners() {
    // Search toggle buttons
    document.querySelectorAll('.search-toggle').forEach(btn => {
      btn.addEventListener('click', openSearch);
      // Start fetching the index when the user is about to search
      btn.addEventListener('pointerenter', loadIndex, { once: true });
      btn.addEventListener('focus', loadIndex, { once: true });
    });

    // Close button
    const closeBtn = document.querySelector('.search__close');
    if (closeBtn) closeBtn.addEventListener('click', closeSearch);

    // Overlay click to close
    searchOverlay.addEventListener('click', (e) => {
      if (e.target === searchOverlay) closeSearch();
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      // Open search with /
      if (e.key === '/' && !isInputFocused()) {
        e.preventDefault();
        openSearch();
      }

      // Close with Escape
      if (e.key === 'Escape' && searchOverlay.classList.contains('open')) {
        closeSearch();
      }
    });

    // Search input
    searchInput.addEventListener('input', debounce(performSearch, 200));
    searchInput.addEventListener('keydown', handleSearchKeydown);
  }

  function isInputFocused() {
    const active = document.activeElement;
    return active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable);
  }

  function openSearch() {
    // Close mobile menu if open
    const mobileOverlay = document.getElementById('mobile-menu-overlay');
    if (mobileOverlay && mobileOverlay.classList.contains('active')) {
      mobileOverlay.classList.remove('active');
      const menuButton = document.getElementById('mobile-menu-button');
      if (menuButton) {
        menuButton.setAttribute('aria-expanded', 'false');
      }
    }

    loadIndex();
    searchOverlay.classList.add('open');
    document.body.style.overflow = 'hidden';
    // Delay focus to ensure visibility transition has completed
    setTimeout(() => {
      searchInput.focus();
    }, 50);
  }

  function closeSearch() {
    searchOverlay.classList.remove('open');
    searchInput.value = '';
    searchResults.innerHTML = '';
    selectedIndex = -1;
    document.body.style.overflow = '';
  }

  function getCurrentVersionPrefix() {
    const path = window.location.pathname;
    const versionMatch = path.match(/^(\/docs)?\/v\/([^/]+)\//);
    if (versionMatch) {
      return `/v/${versionMatch[2]}/`;
    }
    return null;
  }

  function filterResultsByVersion(results) {
    const versionPrefix = getCurrentVersionPrefix();

    return results.filter(result => {
      const doc = searchIndex.documentStore.getDoc(result.ref);
      const docPath = new URL(doc.id, window.location.origin).pathname;

      if (versionPrefix) {
        // Viewing versioned docs: only show results from this version
        return docPath.includes(versionPrefix);
      } else {
        // Viewing latest docs: exclude all versioned paths
        return !docPath.match(/\/v\/[^/]+\//);
      }
    });
  }

  function performSearch() {
    const query = searchInput.value.trim();

    if (!query || !searchIndex) {
      searchResults.innerHTML = '';
      return;
    }

    const allResults = searchIndex.search(query, {
      fields: {
        title: { boost: 2 },
        description: { boost: 1 },
        path: { boost: 1 },
        body: { boost: 1 }
      },
      expand: true
    });

    const results = filterResultsByVersion(allResults);

    if (results.length === 0) {
      searchResults.innerHTML = `
        <div class="search__no-results">
          No results found for "<strong>${escapeHtml(query)}</strong>"
        </div>
      `;
      return;
    }

    searchResults.innerHTML = results.slice(0, 10).map((result, index) => {
      const doc = searchIndex.documentStore.getDoc(result.ref);
      const preview = getPreview(doc.body, query);

      return `
        <a href="${doc.id}" class="search__result" data-index="${index}" role="option">
          <div class="search__result-title">${highlightMatch(doc.title, query)}</div>
          <div class="search__result-path">${doc.id}</div>
          ${preview ? `<div class="search__result-preview">${preview}</div>` : ''}
        </a>
      `;
    }).join('');

    selectedIndex = -1;
  }

  function handleSearchKeydown(e) {
    const results = searchResults.querySelectorAll('.search__result');

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      selectedIndex = Math.min(selectedIndex + 1, results.length - 1);
      updateSelection(results);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      selectedIndex = Math.max(selectedIndex - 1, -1);
      updateSelection(results);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (selectedIndex >= 0 && results[selectedIndex]) {
        results[selectedIndex].click();
      }
    }
  }

  function updateSelection(results) {
    results.forEach((result, index) => {
      result.classList.toggle('selected', index === selectedIndex);
      if (index === selectedIndex) {
        result.scrollIntoView({ block: 'nearest' });
      }
    });
  }

  function getPreview(body, query) {
    if (!body) return '';

    const lowerBody = body.toLowerCase();
    const lowerQuery = query.toLowerCase();
    const index = lowerBody.indexOf(lowerQuery);

    if (index === -1) return '';

    const start = Math.max(0, index - 50);
    const end = Math.min(body.length, index + query.length + 100);
    let preview = body.slice(start, end);

    if (start > 0) preview = '...' + preview;
    if (end < body.length) preview = preview + '...';

    return highlightMatch(preview, query);
  }

  function highlightMatch(text, query) {
    if (!query) return escapeHtml(text);

    const escaped = escapeHtml(text);
    const regex = new RegExp(`(${escapeRegex(query)})`, 'gi');
    return escaped.replace(regex, '<mark>$1</mark>');
  }

  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  function escapeRegex(string) {
    return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function debounce(func, wait) {
    let timeout;
    return function(...args) {
      clearTimeout(timeout);
      timeout = setTimeout(() => func.apply(this, args), wait);
    };
  }

  // Initialize when DOM is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initSearch);
  } else {
    initSearch();
  }
})();
