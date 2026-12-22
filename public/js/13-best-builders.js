  // =========================================================
  // BEST BUILDERS - leaderboard of Community Builds upvotes, grouped by
  // the Discord identity that published the build(s). Two switchable
  // ranges (All Time / This Week), backed by
  // GET /api/community-builds/leaderboard (see
  // server/routes/community-builds.js for how each range is computed).
  // =========================================================

  const SESSION_BB = window.__SESSION__ || { loggedIn: false };

  const leaderboardListEl = document.getElementById('leaderboard-list');
  const leaderboardEmptyEl = document.getElementById('leaderboard-empty');
  const leaderboardLoadingEl = document.getElementById('leaderboard-loading');
  const leaderboardErrorEl = document.getElementById('leaderboard-error');
  const leaderboardErrorDetailEl = document.getElementById('leaderboard-error-detail');
  const leaderboardRowTemplate = document.getElementById('leaderboard-row-template');
  const leaderboardRangeTabs = document.querySelectorAll('#leaderboard-range-tabs .leaderboard-range-tab');
  const leaderboardModeTabs = document.querySelectorAll('.leaderboard-mode-tab');
  const leaderboardRangeRow = document.getElementById('leaderboard-range-tabs');
  const leaderboardNoMatchEl = document.getElementById('leaderboard-no-match');
  const leaderboardSearchInput = document.getElementById('leaderboard-search');
  const leaderboardWeekHint = document.getElementById('leaderboard-week-hint');
  let leaderboardMode = 'builders';
  let raidLeaderboard = null;
  let groupLeaderboard = null;
  let leaderboardQuery = '';

  let leaderboardData = null; // { allTime: [...], thisWeek: [...] } once loaded
  let activeLeaderboardRange = 'allTime';

  // ---- BUILDER PROFILE MODAL ----
  // Opened by clicking a name on the leaderboard, or by clicking your
  // own account row in Options -> Account. Fetches everything fresh
  // from GET /api/community-builds/builder/:discordId each time rather
  // than caching, so upvote counts/newly-published builds/bio edits
  // stay current.
  const builderProfileOverlay = document.getElementById('builder-profile-overlay');
  const builderProfileClose = document.getElementById('builder-profile-close');
  const builderProfileTitle = document.getElementById('builder-profile-title');
  const builderProfileUpvotesCount = document.getElementById('builder-profile-upvotes-count');
  const builderProfileTrophies = document.getElementById('builder-profile-trophies');
  const builderProfileTrophyPlaces = document.getElementById('builder-profile-trophy-places');
  const builderProfileBuildsList = document.getElementById('builder-profile-builds-list');
  const builderProfileLoadingEl = document.getElementById('builder-profile-loading');
  const builderProfileErrorEl = document.getElementById('builder-profile-error');
  const builderProfileErrorDetailEl = document.getElementById('builder-profile-error-detail');
  const builderProfileNoBuildsEl = document.getElementById('builder-profile-no-builds');
  const builderProfileBuildCardTemplate = document.getElementById('builder-profile-build-card-template');

  // Bio: always read-only here, for everyone including the account
  // owner - editing lives in the Profile modal now (20-profile.js).
  const builderProfileBioText = document.getElementById('builder-profile-bio-text');

  let openProfileDiscordId = null; // whose profile is currently shown

  function setBuilderProfileState(state, detail){
    if(builderProfileLoadingEl) builderProfileLoadingEl.style.display = state === 'loading' ? '' : 'none';
    if(builderProfileErrorEl) builderProfileErrorEl.style.display = state === 'error' ? '' : 'none';
    if(state === 'error' && builderProfileErrorDetailEl){
      builderProfileErrorDetailEl.textContent = detail || 'Please try again in a moment.';
    }
  }

  function renderBuilderProfileBuilds(builds){
    builderProfileBuildsList.querySelectorAll('.local-build-card').forEach(el => el.remove());

    if(builderProfileNoBuildsEl) builderProfileNoBuildsEl.style.display = builds.length ? 'none' : '';

    builds.forEach(build => {
      const frag = builderProfileBuildCardTemplate.content.cloneNode(true);
      const card = frag.querySelector('.local-build-card');
      frag.querySelector('.local-build-card-name').textContent = build.name || 'Untitled Build';
      const masteryEl = frag.querySelector('.local-build-card-mastery');
      masteryEl.textContent = build.mastery || '';
      // Set on the card root (not just masteryEl) so the card's own
      // background wash (.local-build-card::before/::after, see
      // style.css) - the same archetype-color wash used on the
      // share-link OG-image card - can pick it up too.
      if(build.masteryColor && card) card.style.setProperty('--archetype-color', build.masteryColor);

      if(typeof renderBuildTagBadge === 'function'){
        renderBuildTagBadge(frag.querySelector('.local-build-tag-badge'), build.tag, build.huntNo);
      }
      if(typeof window.renderBuildSiteTag === 'function'){
        window.renderBuildSiteTag(frag.querySelector('.build-site-tag'), build.siteTag);
      }
      if(typeof renderBuildDprChip === 'function'){
        renderBuildDprChip(frag.querySelector('.local-build-card-dpr'), build);
        if(typeof window.__renderBuildScoreChip === 'function') window.__renderBuildScoreChip(frag.querySelector('.local-build-card-score'), build);
      }

      frag.querySelector('.local-build-card-date').textContent = formatSavedDate(new Date(build.createdAt).getTime());
      frag.querySelector('.builder-profile-build-score-count').textContent = build.upvotes;

      renderEffectsSummary(frag.querySelector('.local-build-card-effects'), build.equipment);
      if(typeof window.__renderPetSummary === 'function') window.__renderPetSummary(frag.querySelector('.local-build-card-pet-row'), build);
      if(typeof renderMasteryTagsSummary === 'function'){
        renderMasteryTagsSummary(frag.querySelector('.local-build-card-mastery-tags'), build.equipment);
      }

      const loadBtn = frag.querySelector('.builder-profile-build-load-btn');
      if(loadBtn){
        loadBtn.addEventListener('click', () => {
          if(typeof recordCommunityBuildLoad === 'function') recordCommunityBuildLoad(build.id);
          if(typeof loadBuildSnapshot !== 'function') return;
          // loadBuildSnapshot() already confirms with the user when it
          // would overwrite an in-progress build, and switches to the
          // Equipment tab once done - closing the profile modal here
          // just gets it out of the way so that tab is actually visible.
          loadBuildSnapshot(build, { fromCommunity: true });
          closeBuilderProfile();
        });
      }

      builderProfileBuildsList.appendChild(frag);
    });
  }

  function renderBuilderProfileBio(description){
    const text = (description || '').trim();
    if(builderProfileBioText){
      builderProfileBioText.textContent = text || 'No bio yet.';
      builderProfileBioText.classList.toggle('builder-profile-bio-empty', !text);
    }
  }

  // Weekly Trophies (top 3 of a week), per place. Hidden until there
  // is one.
  function renderBuilderProfileTrophies(places){
    if(!builderProfileTrophies) return;
    const n = window.renderTrophyPlaces(builderProfileTrophyPlaces, places);
    builderProfileTrophies.style.display = n >= 1 ? '' : 'none';
  }

  function closeBuilderProfile(){
    builderProfileOverlay.classList.remove('open');
    openProfileDiscordId = null;
  }

  if(builderProfileClose) builderProfileClose.addEventListener('click', closeBuilderProfile);
  if(builderProfileOverlay){
    builderProfileOverlay.addEventListener('click', (e) => {
      if(e.target === builderProfileOverlay) closeBuilderProfile();
    });
  }

  async function openBuilderProfile(discordId, fallbackName){
    if(!builderProfileOverlay || !discordId) return;

    openProfileDiscordId = discordId;

    builderProfileTitle.textContent = fallbackName || 'Builder';
    // Drop the previous builder's look until this one's arrives.
    if(typeof window.applyUserAppearance === 'function'){
      window.applyUserAppearance(builderProfileOverlay.querySelector('.modal'), null);
      window.applyUserAppearance(builderProfileTitle, null, ['name', 'font']);
    }
    builderProfileUpvotesCount.textContent = '0';
    renderBuilderProfileTrophies(null);
    renderBuilderProfileBio('');
    setBuilderProfileState('loading');
    if(builderProfileNoBuildsEl) builderProfileNoBuildsEl.style.display = 'none';
    builderProfileBuildsList.querySelectorAll('.local-build-card').forEach(el => el.remove());
    builderProfileOverlay.classList.add('open');

    try{
      const res = await fetch(`/api/community-builds/builder/${encodeURIComponent(discordId)}`);
      if(!res.ok){
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `Request failed (${res.status})`);
      }
      const profile = await res.json();
      // Ignore a stale response if the modal was reopened for someone
      // else while this request was in flight.
      if(openProfileDiscordId !== discordId) return;

      builderProfileTitle.textContent = profile.discordUsername || fallbackName || 'Builder';
      // The window is this builder's profile, so it is framed the way
      // they frame their own app: their border, corners, name colour
      // and font. .modal already picks up every frame rule; the
      // [data-user-*] attributes point those rules at this one element
      // (see applyUserAppearance in 01-ui-core.js).
      if(typeof window.applyUserAppearance === 'function'){
        window.applyUserAppearance(builderProfileOverlay.querySelector('.modal'), profile.appearance);
        window.applyUserAppearance(builderProfileTitle, profile.appearance, ['name', 'font']);
        if(builderProfileTitle) builderProfileTitle.classList.add('user-styled-name');
      }
      builderProfileUpvotesCount.textContent = profile.totalUpvotes;
      renderBuilderProfileTrophies(profile.trophyPlaces);
      renderBuilderProfileBio(profile.profileDescription);
      setBuilderProfileState('none');
      renderBuilderProfileBuilds(profile.builds || []);
    } catch(e){
      if(openProfileDiscordId !== discordId) return;
      setBuilderProfileState('error', e.message || 'Unknown error.');
    }
  }

  // Exposed so 20-profile.js can open this modal for the logged-in
  // user's own profile from the "View your builds" button (and from
  // clicking the account row), without duplicating the fetch logic.
  window.openBuilderProfile = openBuilderProfile;

  function setLeaderboardState(state, detail){
    if(leaderboardEmptyEl) leaderboardEmptyEl.style.display = state === 'empty' ? '' : 'none';
    if(leaderboardNoMatchEl) leaderboardNoMatchEl.style.display = state === 'no-match' ? '' : 'none';
    if(leaderboardLoadingEl) leaderboardLoadingEl.style.display = state === 'loading' ? '' : 'none';
    if(leaderboardErrorEl) leaderboardErrorEl.style.display = state === 'error' ? '' : 'none';
    if(state === 'error' && leaderboardErrorDetailEl){
      leaderboardErrorDetailEl.textContent = detail || 'Please try again in a moment.';
    }
  }

  // A row's rank is its place in the FULL list, so filtering never
  // renumbers anyone - searching for one builder still shows the rank
  // they actually hold. The server sends a competition rank (ties
  // share a place: 1, 2, 2, 4); list position is only a fallback.
  function rankedAndFiltered(entries, searchTextOf){
    const all = entries || [];
    const ranked = all.map((entry, index) => ({ entry, rank: Number(entry.rank) || index + 1 }));
    if(!leaderboardQuery) return ranked;
    return ranked.filter(({ entry }) =>
      String(searchTextOf(entry) || '').toLowerCase().includes(leaderboardQuery));
  }

  // 'empty' means the list itself has nothing in it; 'no-match' means
  // the search hid everything. Two different things to tell the user.
  function setListState(total, shown){
    if(!total){ setLeaderboardState('empty'); return false; }
    if(!shown){ setLeaderboardState('no-match'); return false; }
    setLeaderboardState('none');
    return true;
  }

  const emptyTitleEl = leaderboardEmptyEl ? leaderboardEmptyEl.querySelector('.local-builds-empty-title') : null;
  const emptySubEl = leaderboardEmptyEl ? leaderboardEmptyEl.querySelector('.local-builds-empty-sub') : null;
  const EMPTY_DEFAULT = [emptyTitleEl ? emptyTitleEl.textContent : '', emptySubEl ? emptySubEl.textContent : ''];
  function setEmptyText(title, sub){ if(emptyTitleEl) emptyTitleEl.textContent = title; if(emptySubEl) emptySubEl.textContent = sub; }

  function renderLeaderboardRows(entries){
    leaderboardListEl.querySelectorAll('.leaderboard-row').forEach(el => el.remove());
    setEmptyText(EMPTY_DEFAULT[0], EMPTY_DEFAULT[1]);

    const rows = rankedAndFiltered(entries, e => e.discordUsername);
    if(!setListState((entries || []).length, rows.length)) return;

    rows.forEach(({ entry, rank }) => {
      const frag = leaderboardRowTemplate.content.cloneNode(true);
      const row = frag.querySelector('.leaderboard-row');
      row.querySelector('.leaderboard-rank').textContent = '#' + rank;
      if(rank <= 3) row.classList.add('leaderboard-rank-' + rank);
      const nameEl = row.querySelector('.leaderboard-builder-name');
      nameEl.textContent = entry.discordUsername || 'Unknown';
      // The row is a player's standing, so it is framed in their own
      // border and corners, and their name keeps their colour and font.
      if(typeof window.applyUserAppearance === 'function'){
        window.applyUserAppearance(row, entry.appearance);
        window.applyUserAppearance(nameEl, entry.appearance, ['name', 'font']);
        nameEl.classList.add('user-styled-name');
      }
      if(entry.discordId){
        nameEl.classList.add('leaderboard-builder-name-clickable');
        nameEl.addEventListener('click', () => openBuilderProfile(entry.discordId, entry.discordUsername));
      }
      row.querySelector('.leaderboard-upvotes-count').textContent = entry.upvotes;
      // Their style's background (an owned pack theme, checked on the
      // server) behind the row. Same small images the spin cards use.
      const bgEl = row.querySelector('.leaderboard-row-bg');
      if(bgEl && entry.background && /^[a-z0-9]+$/.test(entry.background)){
        bgEl.style.backgroundImage = `url('/images/backgrounds/spin/${entry.background}.jpg')`;
        row.classList.add('has-user-bg');
      }
      leaderboardListEl.appendChild(frag);
    });
  }

  // Raids: ranked by their current members' combined all-time upvotes.
  function renderRaidLeaderboard(raids){
    leaderboardListEl.querySelectorAll('.leaderboard-row').forEach(el => el.remove());

    // A raid is findable by its own name or by its owner's.
    const rows = rankedAndFiltered(raids, r => `${r.name || ''} ${r.ownerName || ''}`);
    if(!setListState((raids || []).length, rows.length)) return;

    rows.forEach(({ entry: raid, rank }) => {
      const frag = leaderboardRowTemplate.content.cloneNode(true);
      const row = frag.querySelector('.leaderboard-row');
      row.querySelector('.leaderboard-rank').textContent = '#' + rank;
      if(rank <= 3) row.classList.add('leaderboard-rank-' + rank);
      const nameEl = row.querySelector('.leaderboard-builder-name');
      nameEl.textContent = raid.name;
      const meta = document.createElement('span');
      meta.className = 'leaderboard-raid-meta';
      meta.textContent = `${raid.memberCount} member${raid.memberCount === 1 ? '' : 's'}`;
      if(raid.ownerName){
        // The owner's name keeps their own colour and font, as it does
        // everywhere else their name appears; the rest of the row stays
        // in the viewer's theme.
        meta.append(' · ');
        const ownerEl = document.createElement('span');
        ownerEl.className = 'user-styled-name';
        ownerEl.textContent = raid.ownerName;
        if(typeof window.applyUserAppearance === 'function'){
          window.applyUserAppearance(ownerEl, raid.ownerAppearance, ['name', 'font']);
        }
        meta.appendChild(ownerEl);
      }
      nameEl.appendChild(meta);
      row.querySelector('.leaderboard-upvotes-count').textContent = raid.totalUpvotes;

      // A row opens the Raid in a modal, the same way a builder's name
      // opens their profile - a list ranked by position shouldn't push
      // its own rows around when you look at one of them.
      row.classList.add('leaderboard-row-clickable');
      row.setAttribute('role', 'button');
      row.setAttribute('tabindex', '0');
      row.addEventListener('click', () => openRaidDetail(raid));
      row.addEventListener('keydown', (e) => {
        if(e.key === 'Enter' || e.key === ' '){
          e.preventDefault();
          openRaidDetail(raid);
        }
      });

      leaderboardListEl.appendChild(frag);
    });
  }

  // Groups: sharing groups (Local Builds -> Sharing groups) by upvotes,
  // one upvote an account. A row shows the group's name, its owner, its
  // members and how many builds it shares - not the builds themselves.
  // ▲ gives the upvote, or takes it back.
  function renderGroupLeaderboard(groups){
    leaderboardListEl.querySelectorAll('.leaderboard-row').forEach(el => el.remove());
    setEmptyText('No groups yet', 'Sharing groups (Local Builds tab) show up here; upvote the ones you like.');
    const rows = rankedAndFiltered(groups, g => `${g.name || ''} ${g.ownerName || ''}`);
    if(!setListState((groups || []).length, rows.length)) return;

    rows.forEach(({ entry: g, rank }) => {
      const frag = leaderboardRowTemplate.content.cloneNode(true);
      const row = frag.querySelector('.leaderboard-row');
      row.querySelector('.leaderboard-rank').textContent = '#' + rank;
      if(rank <= 3 && g.upvotes > 0) row.classList.add('leaderboard-rank-' + rank);
      const nameEl = row.querySelector('.leaderboard-builder-name');
      nameEl.textContent = g.name;
      if(g.color && /^#[0-9a-f]{6}$/i.test(g.color)){ row.style.setProperty('--sg-color', g.color); row.classList.add('has-group-color'); }
      const meta = document.createElement('span');
      meta.className = 'leaderboard-raid-meta';
      meta.textContent = `${g.members} member${g.members === 1 ? '' : 's'} · ${g.builds} build${g.builds === 1 ? '' : 's'} · `;
      const ownerEl = document.createElement('span');
      ownerEl.className = 'user-styled-name';
      ownerEl.textContent = g.ownerName;
      if(typeof window.applyUserAppearance === 'function') window.applyUserAppearance(ownerEl, g.ownerAppearance, ['name', 'font']);
      meta.appendChild(ownerEl);
      if(g.mine) meta.append(' · you are in it');
      nameEl.appendChild(meta);

      // The count becomes the upvote button.
      const old = row.querySelector('.leaderboard-upvotes');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'leaderboard-upvotes leaderboard-group-vote' + (g.voted ? ' is-voted' : '');
      btn.setAttribute('aria-pressed', g.voted ? 'true' : 'false');
      btn.title = g.voted ? 'Take your upvote back' : 'Upvote this group';
      btn.innerHTML = '<span class="leaderboard-upvotes-icon" aria-hidden="true">▲</span><span class="leaderboard-upvotes-count"></span>';
      btn.querySelector('.leaderboard-upvotes-count').textContent = g.upvotes;
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        try{
          const res = await fetch(`/api/sharing-groups/${encodeURIComponent(g.id)}/vote`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ vote: !g.voted })
          });
          const body = await res.json().catch(() => ({}));
          if(!res.ok) throw new Error(body.error || `Request failed (${res.status})`);
          // (the order may have changed: the list is fetched again)
          showLeaderboardMode('groups');
        } catch(e){
          btn.disabled = false;
          btn.title = e.message || 'Could not save the vote.';
        }
      });
      old.replaceWith(btn);
      // A group that takes members from here: Join (asks its password, if any).
      if(g.joinable && typeof window.__joinSharingGroup === 'function'){
        const join = document.createElement('button');
        join.type = 'button';
        join.className = 'local-build-action-btn leaderboard-group-join';
        join.textContent = g.needsPassword ? 'Join 🔒' : 'Join';
        join.title = g.needsPassword ? 'Join this group (it asks for its password)' : 'Join this group';
        join.addEventListener('click', () => window.__joinSharingGroup(g));
        btn.before(join);
      }
      leaderboardListEl.appendChild(frag);
    });
  }

  // ---- RAID DETAIL MODAL ----
  const raidDetailOverlay = document.getElementById('raid-detail-overlay');
  const raidDetailClose = document.getElementById('raid-detail-close');
  const raidDetailTitle = document.getElementById('raid-detail-title');
  const raidDetailUpvotes = document.getElementById('raid-detail-upvotes');
  const raidDetailFacts = document.getElementById('raid-detail-facts');
  const raidDetailActions = document.getElementById('raid-detail-actions');
  const raidDetailNote = document.getElementById('raid-detail-note');

  function closeRaidDetail(){
    if(raidDetailOverlay) raidDetailOverlay.classList.remove('open');
  }
  if(raidDetailClose) raidDetailClose.addEventListener('click', closeRaidDetail);
  if(raidDetailOverlay){
    raidDetailOverlay.addEventListener('click', (e) => {
      if(e.target === raidDetailOverlay) closeRaidDetail();
    });
  }

  function openRaidDetail(raid){
    if(!raidDetailOverlay || !raid) return;

    raidDetailTitle.textContent = raid.name || 'Raid';
    raidDetailUpvotes.textContent = raid.totalUpvotes;
    raidDetailFacts.textContent = '';
    if(raid.ownerName){
      raidDetailFacts.append('Led by ');
      const ownerEl = document.createElement('span');
      ownerEl.className = 'user-styled-name';
      ownerEl.textContent = raid.ownerName;
      if(typeof window.applyUserAppearance === 'function'){
        window.applyUserAppearance(ownerEl, raid.ownerAppearance, ['name', 'font']);
      }
      raidDetailFacts.appendChild(ownerEl);
      raidDetailFacts.append(' · ');
    }
    raidDetailFacts.append(`${raid.memberCount} member${raid.memberCount === 1 ? '' : 's'}`);

    raidDetailActions.innerHTML = '';
    raidDetailNote.textContent = '';
    raidDetailNote.classList.remove('raid-detail-note-error');

    // Applying needs an account, and a player can only be in one Raid,
    // so the button is only offered when it could actually do
    // something. The server enforces both anyway (POST
    // /api/guilds/:id/apply) - this only decides what is shown.
    const myRaid = typeof window.__getMyRaid === 'function' ? window.__getMyRaid() : null;
    if(!SESSION_BB.loggedIn){
      raidDetailNote.textContent = 'Log in with Discord to apply to a Raid.';
    } else if(myRaid){
      raidDetailNote.textContent = myRaid.id === raid.id
        ? 'This is your Raid.'
        : `You're already in ${myRaid.name} - leave it from the Raid menu before applying to another.`;
    } else {
      const applyBtn = document.createElement('button');
      applyBtn.type = 'button';
      applyBtn.className = 'shop-item-buy-btn raid-detail-apply-btn';
      applyBtn.textContent = 'Apply';
      applyBtn.addEventListener('click', async () => {
        applyBtn.disabled = true;
        raidDetailNote.textContent = '';
        raidDetailNote.classList.remove('raid-detail-note-error');
        try{
          const res = await fetch(`/api/guilds/${encodeURIComponent(raid.id)}/apply`, { method: 'POST' });
          const body = await res.json().catch(() => ({}));
          if(!res.ok) throw new Error(body.error || 'Could not apply.');
          applyBtn.textContent = 'Applied';
          raidDetailNote.textContent = 'Application sent - the Raid owner needs to accept it.';
        } catch(err){
          applyBtn.disabled = false;
          raidDetailNote.classList.add('raid-detail-note-error');
          raidDetailNote.textContent = err.message || 'Could not apply.';
        }
      });
      raidDetailActions.appendChild(applyBtn);
    }

    raidDetailOverlay.classList.add('open');
  }

  async function showLeaderboardMode(mode){
    leaderboardMode = mode;
    leaderboardModeTabs.forEach(btn => btn.classList.toggle('active', btn.dataset.mode === mode));
    if(leaderboardRangeRow) leaderboardRangeRow.style.display = mode === 'builders' ? '' : 'none';
    if(leaderboardSearchInput) leaderboardSearchInput.placeholder = mode === 'groups' ? 'Search groups…' : mode === 'raids' ? 'Search raids…' : 'Search builders…';
    updateWeekHint();
    if(mode === 'builders'){
      if(leaderboardData){
        showLeaderboardRange(activeLeaderboardRange);
      } else {
        // Nothing loaded yet (or the last load failed): drop the Raid
        // rows so they never sit under the Builders tab, and try again.
        leaderboardListEl.querySelectorAll('.leaderboard-row').forEach(el => el.remove());
        refreshBestBuilders();
      }
      return;
    }
    if(!SESSION_BB.loggedIn){
      setLeaderboardState('error', 'Log in with Discord to view the Leaderboard.');
      return;
    }
    leaderboardListEl.querySelectorAll('.leaderboard-row').forEach(el => el.remove());
    setLeaderboardState('loading');
    try{
      const res = await fetch(mode === 'groups' ? '/api/sharing-groups/leaderboard' : '/api/guilds/leaderboard');
      if(!res.ok){
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `Request failed (${res.status})`);
      }
      const data = await res.json();
      if(mode === 'groups'){
        groupLeaderboard = data.groups || [];
        if(leaderboardMode === 'groups') renderGroupLeaderboard(groupLeaderboard);
      } else {
        raidLeaderboard = data.raids || [];
        if(leaderboardMode === 'raids') renderRaidLeaderboard(raidLeaderboard);
      }
    } catch(e){
      if(leaderboardMode === mode) setLeaderboardState('error', e.message || 'Unknown error.');
    }
  }
  leaderboardModeTabs.forEach(btn => btn.addEventListener('click', () => showLeaderboardMode(btn.dataset.mode)));

  // Re-renders whichever list is on screen from data already in memory.
  function rerenderLeaderboard(){
    if(leaderboardMode === 'raids'){
      if(raidLeaderboard) renderRaidLeaderboard(raidLeaderboard);
    } else if(leaderboardMode === 'groups'){
      if(groupLeaderboard) renderGroupLeaderboard(groupLeaderboard);
    } else if(leaderboardData){
      renderLeaderboardRows(leaderboardData[activeLeaderboardRange] || []);
    }
  }

  if(leaderboardSearchInput){
    leaderboardSearchInput.addEventListener('input', () => {
      leaderboardQuery = leaderboardSearchInput.value.trim().toLowerCase();
      rerenderLeaderboard();
    });
  }

  // "Resets Mon 28 Sep, 00:00" in the viewer's own clock. The week
  // itself runs Monday to Monday, Polish time (server/lib/leaderboard.js).
  function updateWeekHint(){
    if(!leaderboardWeekHint) return;
    const end = leaderboardData && leaderboardData.weekEnd ? new Date(leaderboardData.weekEnd) : null;
    const show = leaderboardMode === 'builders' && activeLeaderboardRange === 'thisWeek' && end && !isNaN(end.getTime());
    leaderboardWeekHint.style.display = show ? '' : 'none';
    if(!show) return;
    const when = end.toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    leaderboardWeekHint.textContent = `Resets ${when}. The top 3 earn a Trophy and cosmetic spins.`;
  }

  function showLeaderboardRange(range){
    activeLeaderboardRange = range;
    leaderboardRangeTabs.forEach(btn => {
      btn.classList.toggle('active', btn.dataset.range === range);
    });
    updateWeekHint();
    if(leaderboardData) renderLeaderboardRows(leaderboardData[range] || []);
  }

  leaderboardRangeTabs.forEach(btn => {
    btn.addEventListener('click', () => showLeaderboardRange(btn.dataset.range));
  });

  async function refreshBestBuilders(){
    if(!leaderboardListEl) return;
    if(!SESSION_BB.loggedIn){
      setLeaderboardState('error', 'Log in with Discord to view the Leaderboard.');
      return;
    }

    setLeaderboardState('loading');
    try{
      const res = await fetch('/api/community-builds/leaderboard');
      if(!res.ok){
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `Request failed (${res.status})`);
      }
      leaderboardData = await res.json();
      if(leaderboardMode !== 'builders') showLeaderboardMode(leaderboardMode);
      else showLeaderboardRange(activeLeaderboardRange);
    } catch(e){
      setLeaderboardState('error', e.message || 'Unknown error.');
    }
  }

  // The Leaderboard (formerly "Best Builders") is a normal tab again:
  // it sits in the tab bar, which on phones is the slide-out menu. The
  // .side-drawer-item selector is kept so anything still reaching it
  // from the profile menu keeps working.
  document.querySelectorAll('.tab-btn[data-tab="best-builders"], .side-drawer-item[data-tab="best-builders"]').forEach(btn => {
    btn.addEventListener('click', () => refreshBestBuilders());
  });
