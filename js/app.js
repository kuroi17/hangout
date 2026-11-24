/**
 * OpenRoom — Phase 1 Application Controller
 * Handles client-side layout interactions, mock room rendering,
 * category filtering, instant search, and modal management.
 * Strictly NO emojis and NO icons.
 */

(function () {
  'use strict';

  // =========================================================================
  // Phase 1 Mock Room Dataset (Spanning All 5 Official Categories)
  // =========================================================================

  const INITIAL_ROOMS = [
    {
      id: 'mock-1',
      title: 'Silent Pomodoro Study Hall (50/10)',
      category: 'Study Together',
      description: 'Quiet virtual library for focused college revision and deep reading. Microphones stay muted; feel free to say hello in chat.',
      meetUrl: 'https://meet.google.com/qwe-rtyu-iop',
      postedMinutesAgo: 6,
      expiresInMinutes: 54,
      freshness: 'new' // 'new', 'active', 'expiring'
    },
    {
      id: 'mock-2',
      title: 'Rust & Systems Architecture Pair Discussion',
      category: 'Coding Buddies',
      description: 'Discussing memory safety, async runtimes, and building high-performance CLI utilities. Screen sharing welcome.',
      meetUrl: 'https://meet.google.com/asd-fghj-klz',
      postedMinutesAgo: 18,
      expiresInMinutes: 42,
      freshness: 'active'
    },
    {
      id: 'mock-3',
      title: 'Late Night Coffee & Open Chat',
      category: 'Meet New People',
      description: 'Spontaneous open room for strangers to connect, share book recommendations, and talk about music and travels.',
      meetUrl: 'https://meet.google.com/zxc-vbnm-qwe',
      postedMinutesAgo: 12,
      expiresInMinutes: 48,
      freshness: 'new'
    },
    {
      id: 'mock-4',
      title: 'Speedrunning & Retro Games Lounge',
      category: 'Gaming',
      description: 'Casual talk around 90s/00s platformers, speedrun routing, and favorite handheld consoles. Chill atmosphere.',
      meetUrl: 'https://meet.google.com/rty-uiop-asd',
      postedMinutesAgo: 38,
      expiresInMinutes: 22,
      freshness: 'active'
    },
    {
      id: 'mock-5',
      title: 'Indie Web & Minimalist Tooling Hangout',
      category: 'Casual Conversations',
      description: 'Casual exchange on old web aesthetics, self-hosting, personal blogs, and lightweight web software.',
      meetUrl: 'https://meet.google.com/fgh-jklz-xcv',
      postedMinutesAgo: 49,
      expiresInMinutes: 11,
      freshness: 'expiring'
    },
    {
      id: 'mock-6',
      title: 'Frontend Craft & Typography Workshop',
      category: 'Coding Buddies',
      description: 'Building custom CSS layouts, exploring font rendering, and dissecting classic UI design patterns together.',
      meetUrl: 'https://meet.google.com/bnm-qwer-tyu',
      postedMinutesAgo: 8,
      expiresInMinutes: 52,
      freshness: 'new'
    }
  ];

  // Application State
  const state = {
    rooms: [...INITIAL_ROOMS],
    selectedCategory: 'all',
    searchQuery: ''
  };

  // DOM Elements
  const roomGrid = document.getElementById('roomGrid');
  const roomCountBadge = document.getElementById('roomCountBadge');
  const categoryFilterBar = document.getElementById('categoryFilterBar');
  const roomSearchInput = document.getElementById('roomSearchInput');
  const searchActionBtn = document.getElementById('searchActionBtn');
  const createRoomModal = document.getElementById('createRoomModal');
  const createRoomForm = document.getElementById('createRoomForm');
  const modalCloseDot = document.getElementById('modalCloseDot');
  const modalCancelBtn = document.getElementById('modalCancelBtn');
  const navCreateRoomLink = document.getElementById('navCreateRoomLink');
  const heroCreateRoomBtn = document.getElementById('heroCreateRoomBtn');
  const directoryCreateBtn = document.getElementById('directoryCreateBtn');
  const topNavLinks = document.querySelectorAll('.apple-tab-link');

  // =========================================================================
  // Rendering Helpers
  // =========================================================================

  function getFreshnessLabel(freshness) {
    switch (freshness) {
      case 'new':
        return '<span class="room-freshness-tag freshness-new">JUST STARTED</span>';
      case 'expiring':
        return '<span class="room-freshness-tag freshness-expiring">EXPIRING SOON</span>';
      case 'active':
      default:
        return '<span class="room-freshness-tag freshness-active">ACTIVE</span>';
    }
  }

  function escapeHTML(str) {
    if (!str) return '';
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function renderRooms() {
    if (!roomGrid) return;

    // Filter by Category
    let filtered = state.rooms.filter(room => {
      if (state.selectedCategory !== 'all' && room.category !== state.selectedCategory) {
        return false;
      }
      return true;
    });

    // Filter by Search Query
    if (state.searchQuery.trim().length > 0) {
      const q = state.searchQuery.toLowerCase();
      filtered = filtered.filter(room => {
        const titleMatch = room.title.toLowerCase().includes(q);
        const descMatch = (room.description || '').toLowerCase().includes(q);
        const categoryMatch = room.category.toLowerCase().includes(q);
        return titleMatch || descMatch || categoryMatch;
      });
    }

    // Update Room Counter
    if (roomCountBadge) {
      const count = filtered.length;
      roomCountBadge.textContent = `${count} ${count === 1 ? 'Room' : 'Rooms'} Available`;
    }

    // Empty State Handling
    if (filtered.length === 0) {
      roomGrid.innerHTML = `
        <div class="empty-state-card">
          <div class="window-dots">
            <span class="window-dot window-dot-yellow"></span>
          </div>
          <h3 class="empty-state-title">No Rooms Found</h3>
          <p class="empty-state-desc">
            There are currently no active Google Meet rooms matching your selection. Be the first to start a conversation in this category.
          </p>
          <div style="display: flex; gap: 8px;">
            <button type="button" class="aqua-button aqua-button-platinum" id="emptyResetFilterBtn">
              Reset Filters
            </button>
            <button type="button" class="aqua-button aqua-button-blue" id="emptyCreateBtn">
              Create a Room
            </button>
          </div>
        </div>
      `;

      const emptyReset = document.getElementById('emptyResetFilterBtn');
      const emptyCreate = document.getElementById('emptyCreateBtn');

      if (emptyReset) {
        emptyReset.addEventListener('click', () => {
          state.selectedCategory = 'all';
          state.searchQuery = '';
          if (roomSearchInput) roomSearchInput.value = '';
          updateActiveCategoryTabs('all');
          renderRooms();
        });
      }

      if (emptyCreate) {
        emptyCreate.addEventListener('click', openModal);
      }

      return;
    }

    // Render Cards
    const cardsHTML = filtered.map(room => {
      const safeTitle = escapeHTML(room.title);
      const safeDesc = escapeHTML(room.description);
      const safeCat = escapeHTML(room.category);
      const safeUrl = escapeHTML(room.meetUrl);
      const freshnessTag = getFreshnessLabel(room.freshness);

      return `
        <article class="room-card" data-room-id="${room.id}">
          <div class="room-card-header">
            <span class="room-category-pill">${safeCat}</span>
            ${freshnessTag}
          </div>
          <h3 class="room-card-title">${safeTitle}</h3>
          <p class="room-card-desc">${safeDesc}</p>
          <div class="room-card-footer">
            <div class="room-meta-group">
              <span class="room-time-stamp">Posted ${room.postedMinutesAgo}m ago</span>
              <span class="room-expiry-stamp">Ends in ${room.expiresInMinutes}m</span>
            </div>
            <a 
              href="${safeUrl}" 
              target="_blank" 
              rel="noopener noreferrer" 
              class="aqua-button aqua-button-blue"
              aria-label="Join meeting: ${safeTitle}"
            >
              Join Meeting
            </a>
          </div>
        </article>
      `;
    }).join('');

    roomGrid.innerHTML = cardsHTML;
  }

  // =========================================================================
  // Category Tab Handling
  // =========================================================================

  function updateActiveCategoryTabs(category) {
    // Sync category pill bar
    const categoryButtons = document.querySelectorAll('.category-tab');
    categoryButtons.forEach(btn => {
      if (btn.getAttribute('data-category') === category) {
        btn.classList.add('active');
      } else {
        btn.classList.remove('active');
      }
    });

    // Sync top navigation bar
    topNavLinks.forEach(link => {
      const parent = link.closest('.apple-tab-item');
      if (!parent) return;
      if (link.getAttribute('data-nav-category') === category) {
        parent.classList.add('active');
      } else {
        parent.classList.remove('active');
      }
    });
  }

  function setupCategoryFiltering() {
    if (categoryFilterBar) {
      categoryFilterBar.addEventListener('click', (e) => {
        const btn = e.target.closest('.category-tab');
        if (!btn) return;
        const category = btn.getAttribute('data-category');
        state.selectedCategory = category;
        updateActiveCategoryTabs(category);
        renderRooms();
      });
    }

    // Top Navigation Tabs
    topNavLinks.forEach(link => {
      link.addEventListener('click', (e) => {
        const targetCategory = link.getAttribute('data-nav-category');
        if (targetCategory) {
          state.selectedCategory = targetCategory;
          updateActiveCategoryTabs(targetCategory);
          renderRooms();
        }
      });
    });
  }

  // =========================================================================
  // Search Handling
  // =========================================================================

  function setupSearch() {
    if (roomSearchInput) {
      roomSearchInput.addEventListener('input', (e) => {
        state.searchQuery = e.target.value;
        renderRooms();
      });

      roomSearchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          roomSearchInput.value = '';
          state.searchQuery = '';
          renderRooms();
        }
      });
    }

    if (searchActionBtn) {
      searchActionBtn.addEventListener('click', () => {
        if (roomSearchInput) {
          state.searchQuery = roomSearchInput.value;
          renderRooms();
        }
      });
    }
  }

  // =========================================================================
  // Modal Management
  // =========================================================================

  function openModal() {
    if (!createRoomModal) return;
    createRoomModal.classList.add('is-open');
    const firstInput = document.getElementById('roomTitleInput');
    if (firstInput) {
      setTimeout(() => firstInput.focus(), 100);
    }
  }

  function closeModal() {
    if (!createRoomModal) return;
    createRoomModal.classList.remove('is-open');
  }

  function setupModal() {
    [navCreateRoomLink, heroCreateRoomBtn, directoryCreateBtn].forEach(btn => {
      if (btn) btn.addEventListener('click', (e) => {
        e.preventDefault();
        openModal();
      });
    });

    if (modalCloseDot) modalCloseDot.addEventListener('click', closeModal);
    if (modalCancelBtn) modalCancelBtn.addEventListener('click', closeModal);

    // Backdrop click close
    if (createRoomModal) {
      createRoomModal.addEventListener('click', (e) => {
        if (e.target === createRoomModal) {
          closeModal();
        }
      });
    }

    // Keyboard Escape close
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && createRoomModal && createRoomModal.classList.contains('is-open')) {
        closeModal();
      }
    });

    // Mock Form Submission for Phase 1
    if (createRoomForm) {
      createRoomForm.addEventListener('submit', (e) => {
        e.preventDefault();

        const title = document.getElementById('roomTitleInput').value.trim();
        const category = document.getElementById('roomCategorySelect').value;
        const description = document.getElementById('roomDescInput').value.trim();
        const meetUrl = document.getElementById('roomMeetUrlInput').value.trim();
        const duration = parseInt(document.getElementById('roomDurationSelect').value, 10) || 60;

        if (!title || !category || !meetUrl) {
          alert('Please fill in all required fields (Title, Category, Google Meet Link).');
          return;
        }

        // Add to local state for Phase 1 demonstration
        const newRoom = {
          id: 'user-' + Date.now(),
          title,
          category,
          description: description || 'No additional description provided.',
          meetUrl,
          postedMinutesAgo: 1,
          expiresInMinutes: duration,
          freshness: 'new'
        };

        state.rooms.unshift(newRoom);
        createRoomForm.reset();
        closeModal();

        // Switch to that category or 'all' to show the new card
        state.selectedCategory = 'all';
        updateActiveCategoryTabs('all');
        renderRooms();

        // Smooth scroll to directory
        const directorySec = document.getElementById('directorySection');
        if (directorySec) {
          directorySec.scrollIntoView({ behavior: 'smooth' });
        }
      });
    }
  }

  // =========================================================================
  // Initialize Application
  // =========================================================================

  function init() {
    setupCategoryFiltering();
    setupSearch();
    setupModal();
    renderRooms();
  }

  // Run on DOM Ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
