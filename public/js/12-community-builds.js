  // =========================================================
  // COMMUNITY BUILDS - server-side list of builds published from the
  // Local Builds tab via "Make Public" (see publishLocalBuild in
  // 11-local-builds.js). Anyone can browse and load these builds,
  // logged in or not; voting needs a Discord login and only admins see
  // the Delete button. Backed by
  // server/routes/community-builds.js.
  //
  // Card layout mirrors the Local Build card (mastery glow, Active
  // Effects), plus "Build by <Discord name>" attribution and an
  // up/down vote control.
  // =========================================================

  const SESSION_CB = window.__SESSION__ || { loggedIn: false };

  const communityBuildsListEl = document.getElementById('community-builds-list');
  const communityBuildsEmptyEl = document.getElementById('community-builds-empty');
  const communityBuildsLoadingEl = document.getElementById('community-builds-loading');
  const communityBuildsErrorEl = document.getElementById('community-builds-error');
  const communityBuildsErrorDetailEl = document.getElementById('community-builds-error-detail');
  const communityBuildsNoMatchEl = document.getElementById('community-builds-no-match');
  const communityBuildsSearchInput = document.getElementById('community-builds-search');
  const communityBuildsSortBtns = document.querySelectorAll('.community-builds-sort-btn');
  const communityBuildCardTemplate = document.getElementById('community-build-card-template');

  let communityBuildsLoaded = false;

  // Every build fetched so far from GET /api/community-builds (across
  // however many pages have been loaded), unfiltered - search runs
  // client-side over this array so it's instant and doesn't need a
  // round trip per keystroke. Sort, though, is applied server-side
  // (it decides the ORDER BY for paging), so changing it re-fetches
  // from page 1 instead of just re-sorting what's here.
  let communityBuildsRaw = [];
  let communityBuildsSort = 'newest'; // 'newest' | 'popularity' | 'votes'

  const COMMUNITY_BUILDS_PAGE_SIZE = 30;
  let communityBuildsOffset = 0;
  let communityBuildsHasMore = false;
  let communityBuildsLoadingMore = false;
  let communityBuildsTotal = 0;

  const communityBuildsLoadMoreBtn = document.getElementById('community-builds-load-more');
  const communityBuildsLoadMoreLabel = document.getElementById('community-builds-load-more-label');
  const communityBuildsLoadMoreCount = document.getElementById('community-builds-load-more-count');

  // Fired whenever a build is loaded from Community Builds or the
  // Builder Profile modal - feeds the "popularity" % on cards (see
  // server/routes/community-builds.js). Fire-and-forget: a failed
  // request here shouldn't block or alert about the load itself.
  function recordCommunityBuildLoad(buildId){
    // The load counter dedupes per Discord id, so there's nothing to
    // record for a logged-out visitor - the endpoint would just 401.
    if(!SESSION_CB.loggedIn) return;
    fetch(`/api/community-builds/${encodeURIComponent(buildId)}/load`, { method: 'POST' }).catch(() => {});
  }

  // ---- "NOW VIEWING" BAR (Equipment tab) ----
  // A build loaded from Community Builds keeps its identity while you
  // look at it: who made it, and the same up/down vote control the card
  // carried, so voting doesn't mean going back to the list. Anything
  // that replaces the workspace clears it - see loadBuildSnapshot in
  // 11-local-builds.js, which calls this with null for a local build or
  // a chat snapshot, and the New Build handler in 01-ui-core.js.
  const nowViewingEl = document.getElementById('now-viewing');

  function setNowViewingBuild(build){
    if(!nowViewingEl) return;
    if(!build || !build.id){
      nowViewingEl.hidden = true;
      return;
    }

    nowViewingEl.querySelector('.now-viewing-name').textContent = build.name || 'Untitled build';
    const masteryEl = nowViewingEl.querySelector('.now-viewing-mastery');
    masteryEl.textContent = build.mastery || '';
    masteryEl.hidden = !build.mastery;
    // --archetype-color on the bar, exactly as the build cards set it on
    // the card root, so the archetype picks up the same colour and glow
    // instead of a flat inline colour.
    if(build.masteryColor) nowViewingEl.style.setProperty('--archetype-color', build.masteryColor);
    else nowViewingEl.style.removeProperty('--archetype-color');
    // discordUsername is already the resolved display name from the
    // server (resolveDisplayName in server/routes/community-builds.js).
    nowViewingEl.querySelector('.now-viewing-author').textContent =
      build.discordUsername || 'Unknown';

    // The vote control is rebuilt from the markup each time rather than
    // patched, so a second load can't stack listeners from the first.
    const oldVotes = nowViewingEl.querySelector('.now-viewing-votes');
    const votes = oldVotes.cloneNode(true);
    oldVotes.replaceWith(votes);

    const scoreEl = votes.querySelector('.community-vote-score');
    const upBtn = votes.querySelector('.community-vote-up');
    const downBtn = votes.querySelector('.community-vote-down');
    scoreEl.textContent = build.score || 0;
    upBtn.classList.toggle('active', build.myVote === 1);
    downBtn.classList.toggle('active', build.myVote === -1);

    if(SESSION_CB.loggedIn){
      upBtn.addEventListener('click', () => castCommunityVote(build.id, 1, upBtn, downBtn, scoreEl));
      downBtn.addEventListener('click', () => castCommunityVote(build.id, -1, upBtn, downBtn, scoreEl));
    } else {
      // Same rule as the cards: browsing and loading work logged out,
      // voting needs a Discord account, so the score stays and the
      // arrows go rather than sitting there and failing on click.
      upBtn.remove();
      downBtn.remove();
      scoreEl.classList.add('community-vote-score-readonly');
      scoreEl.title = 'Net upvotes - log in with Discord to vote';
    }

    nowViewingEl.hidden = false;
  }
  window.__setNowViewingBuild = setNowViewingBuild;

  // ---- COPY LINK ----
  // Points at the public, no-login-required preview page
  // (server/routes/share.js) rather than directly at "?cbuild=<id>".
  // That page carries og:title/og:description meta tags so pasting a
  // build link into Discord/Slack/Twitter/etc. unfurls into a rich
  // preview showing the build's name, archetype, Build Masteries, and
  // "Build by: <name>" - the app itself sits behind a closed-beta gate,
  // so a link straight to "?cbuild=<id>" would only ever unfurl into the
  // login screen for anyone (bot or human) without a session.
  //
  // A real visitor who opens this link still ends up in exactly the
  // same place as before: /share/build/:id immediately redirects to
  // "?cbuild=<id>", which importCommunityBuildFromShareLink() in
  // 09-app-init.js resolves via GET /api/community-builds/:id, same as
  // always.
  function buildCommunityShareUrl(buildId){
    const url = new URL(window.location.href);
    url.hash = '';
    url.search = '';
    url.pathname = `/share/build/${encodeURIComponent(buildId)}`;
    return url.toString();
  }

  // Fetches a single published build by id - used by the "Copy Link"
  // ?cbuild=<id> auto-load on page load (see importCommunityBuildFromShareLink
  // in 09-app-init.js - it can't call this directly since this file loads
  // AFTER that one, so it duplicates a minimal inline fetch instead) and
  // (in principle) anywhere else a single build needs to be resolved from
  // just its id.
  async function fetchCommunityBuildById(buildId){
    const res = await fetch(`/api/community-builds/${encodeURIComponent(buildId)}`);
    if(!res.ok){
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || `Request failed (${res.status})`);
    }
    return res.json();
  }

  // One lowercased "content" blob per build for the search box
  // name/author/description plus everything the request calls out
  // specifically: Build Mastery tag names (e.g. "Frost Mastery",
  // "Execute Mastery" - so searching "Frost Execute" matches a build
  // tagged with both), Legendary/Mythic effect names, every equipped
  // item's name, and the build's own PvP/PvE tag (see build.tag
  // 'pvp' | 'pve' | null, set in the Save/Edit Build modal and copied
  // over at publish time, server/routes/community-builds.js) so typing
  // "pvp" or "pve" filters to just those builds. Cached on the build
  // object since equipment/tag never change after fetch.
  function communityBuildSearchText(build){
    if(build.__searchText !== undefined) return build.__searchText;

    const parts = [build.name, build.mastery, build.discordUsername, build.description];
    if(build.tag === 'pvp') parts.push('pvp');
    if(build.tag === 'pve') parts.push('pve');
    if(build.tag === 'dung') parts.push('dung dungeon dungeons');
    if(build.tag === 'raid') parts.push('raid raid wars');
    if(build.tag === 'map') parts.push('map world map boss');
    if(build.tag === 'hunt') parts.push(build.huntNo ? `hunt hunts hunt ${build.huntNo} hunt${build.huntNo}` : 'hunt hunts');

    if(build.lineup && Array.isArray(build.lineup.kits)){
      parts.push('lineup', build.lineup.mode === 'dungeon' ? 'dungeon party' : (build.lineup.mode === 'raid' ? 'raid wars' : build.lineup.mode === 'map' ? 'world map' : 'pvp arena'));
      build.lineup.kits.forEach(k => {
        parts.push(k.mastery || '');
        if(typeof getEquippedEffectTagsForBuild === 'function') getEquippedEffectTagsForBuild(k.equipment || []).forEach(t => parts.push(t.effectName));
      });
    }
    if(typeof getEquippedEffectTagsForBuild === 'function'){
      getEquippedEffectTagsForBuild(build.equipment).forEach(t => parts.push(t.effectName));
    }
    if(typeof computeMasteryTagsForEquipment === 'function'){
      computeMasteryTagsForEquipment(build.equipment).forEach(t => parts.push(t.label));
    }
    (build.equipment || []).forEach(({ item }) => {
      if(item) parts.push(item.name);
    });

    const text = parts.filter(Boolean).join(' ').toLowerCase();
    build.__searchText = text;
    return text;
  }

  // Every whitespace-separated word in the query must appear somewhere
  // in the build's search text (AND, not OR) - so "Frost Execute"
  // finds builds tagged with both masteries, not either one alone.
  function communityBuildMatchesQuery(build, needle){
    if(!needle) return true;
    const haystack = communityBuildSearchText(build);
    return needle.toLowerCase().split(/\s+/).filter(Boolean).every(tok => haystack.includes(tok));
  }

  // Re-applies the current search over communityBuildsRaw (the pages
  // fetched so far) and re-renders. Ordering itself comes from the
  // server (see fetchCommunityBuildsPage) - this only filters, it
  // doesn't re-sort, so the on-screen order always matches what
  // "Load more" will keep appending.
  function applyCommunityBuildsFilters(){
    if(!communityBuildsLoaded) return; // don't touch loading/error/logged-out states
    const needle = (communityBuildsSearchInput && communityBuildsSearchInput.value || '').trim();
    const filtered = communityBuildsRaw.filter(b => communityBuildMatchesQuery(b, needle));
    renderCommunityBuildsList(filtered);
    updateCommunityBuildsLoadMoreUI(needle);
  }

  // "Load more" only makes sense while browsing the unfiltered list
  // once a search narrows things down we're just filtering what's
  // already on screen, and fetching more pages wouldn't necessarily
  // surface more matches contiguously. So it hides during an active
  // search and reappears when the search box is cleared.
  function updateCommunityBuildsLoadMoreUI(activeSearch){
    if(!communityBuildsLoadMoreBtn) return;
    const show = !activeSearch && communityBuildsHasMore;
    communityBuildsLoadMoreBtn.style.display = show ? '' : 'none';
    communityBuildsLoadMoreBtn.disabled = communityBuildsLoadingMore;
    if(communityBuildsLoadMoreLabel){
      communityBuildsLoadMoreLabel.textContent = communityBuildsLoadingMore ? 'Loading…' : 'Load more';
    }
    if(communityBuildsLoadMoreCount){
      const remaining = Math.max(0, communityBuildsTotal - communityBuildsRaw.length);
      communityBuildsLoadMoreCount.textContent = show && remaining ? `(${remaining} more)` : '';
    }
  }

  function setCommunityBuildsState(state, detail){
    if(communityBuildsEmptyEl) communityBuildsEmptyEl.style.display = state === 'empty' ? '' : 'none';
    if(communityBuildsLoadingEl) communityBuildsLoadingEl.style.display = state === 'loading' ? '' : 'none';
    if(communityBuildsErrorEl) communityBuildsErrorEl.style.display = state === 'error' ? '' : 'none';
    if(communityBuildsNoMatchEl) communityBuildsNoMatchEl.style.display = state === 'no-match' ? '' : 'none';
    if(state === 'error' && communityBuildsErrorDetailEl){
      communityBuildsErrorDetailEl.textContent = detail || 'Please try again in a moment.';
    }
  }

  function renderCommunityBuildCard(build){
    const frag = communityBuildCardTemplate.content.cloneNode(true);
    const card = frag.querySelector('.community-build-card');
    card.dataset.buildId = build.id;

    // The site version as it stood when this listing was last
    // published or updated (build.justLootVersion, from the server -
    // see server/routes/community-builds.js), NOT the site's live
    // current version: an admin bumping the version doesn't re-label
    // existing builds, but the publisher pushing "Update Public Build"
    // does re-read it.
    const versionTagEl = card.querySelector('.community-build-version-tag');
    if(versionTagEl){
      const version = build.justLootVersion || '';
      versionTagEl.textContent = version ? `Just Loot ${version}` : '';
    }

    card.querySelector('.local-build-card-name').textContent = build.name || 'Untitled Build';
    const masteryEl = card.querySelector('.local-build-card-mastery');
    masteryEl.textContent = build.mastery || '';
    // Set on the card root (not just masteryEl) so the card's own
    // background wash (.local-build-card::before/::after, see
    // style.css) - the same archetype-color wash used on the
    // share-link OG-image card - can pick it up too.
    if(build.masteryColor) card.style.setProperty('--archetype-color', build.masteryColor);

    if(typeof renderBuildTagBadge === 'function'){
      renderBuildTagBadge(card.querySelector('.local-build-tag-badge'), build.tag, build.huntNo);
    }
    if(typeof window.renderBuildSiteTag === 'function'){
      window.renderBuildSiteTag(card.querySelector('.build-site-tag'), build.siteTag);
    }
    if(typeof renderBuildDprChip === 'function'){
      renderBuildDprChip(card.querySelector('.local-build-card-dpr'), build);
      if(typeof window.__renderBuildScoreChip === 'function') window.__renderBuildScoreChip(card.querySelector('.local-build-card-score'), build);
    }

    const authorEl = card.querySelector('.community-build-card-author');
    authorEl.textContent = 'Build by ';
    // Only the name itself carries the author's look - colour and font,
    // nothing else. The rest of the card stays in the viewer's theme so
    // a list of builds still reads as one list.
    const authorNameEl = document.createElement('span');
    authorNameEl.className = 'user-styled-name';
    authorNameEl.textContent = build.discordUsername || 'Unknown';
    if(typeof window.applyUserAppearance === 'function'){
      window.applyUserAppearance(authorNameEl, build.authorAppearance, ['name', 'font']);
    }
    authorEl.appendChild(authorNameEl);

    // Last changed, not first published - "Latest" sorts on the same
    // value, so a re-published build showing its old publish date
    // would look out of order at the top of the list. Older responses
    // (and any build never updated) fall back to createdAt.
    card.querySelector('.local-build-card-date').textContent =
      formatSavedDate(new Date(build.lastChangedAt || build.createdAt).getTime());

    // How often this build's "Load" button has been clicked (distinct
    // players, see server/routes/community-builds.js).
    const popularityEl = card.querySelector('.community-build-card-popularity');
    if(popularityEl){
      const loadCount = build.loadCount || 0;
      popularityEl.textContent = `Loaded by ${loadCount}`;
      popularityEl.title = `Loaded by ${loadCount} player${loadCount === 1 ? '' : 's'}`;
    }

    const descriptionEl = card.querySelector('.local-build-card-description');
    if(descriptionEl){
      const description = (build.description || '').trim();
      descriptionEl.textContent = description;
      descriptionEl.style.display = description ? '' : 'none';
    }

    renderEffectsSummary(card.querySelector('.local-build-card-effects'), build.equipment);
    if(typeof window.__renderPetSummary === 'function') window.__renderPetSummary(card.querySelector('.local-build-card-pet-row'), build);
    if(typeof renderMasteryTagsSummary === 'function'){
      renderMasteryTagsSummary(card.querySelector('.local-build-card-mastery-tags'), build.equipment);
    }
    if(typeof window.__renderLineupCardKits === 'function') window.__renderLineupCardKits(card, build);

    const loadBtn = card.querySelector('.community-build-load-btn');
    if(loadBtn){
      loadBtn.addEventListener('click', () => {
        recordCommunityBuildLoad(build.id);
        if(typeof loadBuildSnapshot === 'function') loadBuildSnapshot(build, { fromCommunity: true });
      });
    }

    const shareBtn = card.querySelector('.community-build-share-btn');
    if(shareBtn){
      shareBtn.addEventListener('click', async () => {
        const link = buildCommunityShareUrl(build.id);
        try{
          await navigator.clipboard.writeText(link);
          shareBtn.textContent = 'Copied!';
        } catch(e){
          // Clipboard access blocked (e.g. insecure context/permissions)
          // fall back to a prompt so the link is still copyable by hand.
          window.prompt('Copy this link:', link);
        }
        setTimeout(() => { shareBtn.textContent = 'Copy Link'; }, 1200);
      });
    }

    // Opens the Share Build to Chat modal (24-chat.js owns the modal
    // itself and the actual send) - kept as a thin call-out here since
    // this card only knows the build id/name, not how chat delivery
    // works.
    const shareChatBtn = card.querySelector('.community-build-share-chat-btn');
    if(shareChatBtn && !SESSION_CB.loggedIn){
      // Same reason as the vote buttons: chat needs a Discord login.
      shareChatBtn.remove();
    } else if(shareChatBtn){
      shareChatBtn.addEventListener('click', () => {
        if(typeof window.openShareBuildToChatModal === 'function'){
          window.openShareBuildToChatModal(build.id, build.name);
        }
      });
    }

    // Archive: the build's owner or an admin. Moves the build into the
    // collapsible list below the active ones. The row is kept, so votes,
    // load count and the share link survive and it can be brought back.
    const isOwnBuild = !!SESSION_CB.discordId && build.discordId === SESSION_CB.discordId;
    const archiveBtn = card.querySelector('.community-build-archive-btn');
    if(archiveBtn && (SESSION_CB.isAdmin || isOwnBuild)){
      const isArchived = !!build.archivedAt;
      archiveBtn.style.display = '';
      archiveBtn.textContent = isArchived ? 'Restore' : 'Archive';
      archiveBtn.title = isArchived
        ? 'Put this build back in the active list'
        : 'Move this build to the archive';
      archiveBtn.addEventListener('click', () => setCommunityBuildArchived(build.id, !isArchived, archiveBtn));
    } else if(archiveBtn){
      archiveBtn.remove();
    }

    // Delete: the build's owner (takes it off Community Builds, their
    // Local Build stays) or an admin.
    const deleteBtn = card.querySelector('.community-build-delete-btn');
    if(SESSION_CB.isAdmin || isOwnBuild){
      deleteBtn.style.display = '';
      if(isOwnBuild){
        deleteBtn.textContent = 'Remove';
        deleteBtn.title = 'Take this build off Community Builds (your Local Build is kept)';
      }
      deleteBtn.addEventListener('click', () => {
        let proceed = true;
        try{
          proceed = confirm(isOwnBuild
            ? `Remove "${build.name || 'this build'}" from Community Builds? The upvotes it earned still count for you in the rankings; the listing and its load count are gone. Your Local Build is kept, and you can Make Public again later.`
            : `Delete "${build.name || 'this build'}" from Community Builds? This can't be undone.`);
        } catch(e){
          proceed = true;
        }
        if(proceed) deleteCommunityBuild(build.id);
      });
    }

    const scoreEl = card.querySelector('.community-vote-score');
    const upBtn = card.querySelector('.community-vote-up');
    const downBtn = card.querySelector('.community-vote-down');

    function applyVoteState(myVote, score){
      scoreEl.textContent = score;
      upBtn.classList.toggle('active', myVote === 1);
      downBtn.classList.toggle('active', myVote === -1);
    }
    applyVoteState(build.myVote || 0, build.score || 0);

    if(SESSION_CB.loggedIn){
      upBtn.addEventListener('click', () => castCommunityVote(build.id, 1, upBtn, downBtn, scoreEl));
      downBtn.addEventListener('click', () => castCommunityVote(build.id, -1, upBtn, downBtn, scoreEl));
    } else {
      // Browsing and loading builds works logged out; voting needs a
      // Discord account to own the vote (see POST /:id/vote, still
      // behind requireSiteAccess). The score stays visible - only the
      // buttons go, rather than sitting there and failing on click.
      upBtn.remove();
      downBtn.remove();
      // Without the arrows beside it the bare number reads as nothing
      // in particular, so it gets a static score marker (CSS ::before).
      scoreEl.classList.add('community-vote-score-readonly');
      scoreEl.title = 'Net upvotes - log in with Discord to vote';
    }

    return frag;
  }

  // Renders an already-filtered/sorted list. Zero results reads as
  // "no-match" (search too narrow) rather than "empty" (nothing
  // published) whenever communityBuildsRaw actually has builds in it.
  function renderCommunityBuildsList(builds){
    if(!communityBuildsListEl) return;
    communityBuildsListEl.querySelectorAll('.community-build-card').forEach(el => el.remove());

    if(!builds.length){
      setCommunityBuildsState(communityBuildsRaw.length ? 'no-match' : 'empty');
      return;
    }
    setCommunityBuildsState('none');
    builds.forEach(build => {
      communityBuildsListEl.appendChild(renderCommunityBuildCard(build));
    });
  }

  // Fetches one page (offset -> offset+limit) in the given sort order.
  // Used both for the initial load and for "Load more" - the caller
  // decides whether the results replace or extend communityBuildsRaw.
  async function fetchCommunityBuildsPage(offset, sort){
    const params = new URLSearchParams({
      limit: COMMUNITY_BUILDS_PAGE_SIZE,
      offset: String(offset),
      sort
    });
    const res = await fetch(`/api/community-builds?${params.toString()}`);
    if(!res.ok){
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || `Request failed (${res.status})`);
    }
    const data = await res.json();
    // Defensive fallback in case an older cached server response ever
    // returns a bare array instead of { builds, total, hasMore }.
    if(Array.isArray(data)) return { builds: data, total: data.length, hasMore: false };
    return {
      builds: Array.isArray(data.builds) ? data.builds : [],
      total: typeof data.total === 'number' ? data.total : 0,
      hasMore: !!data.hasMore
    };
  }

  const archiveSectionEl = document.getElementById('community-archive-section');
  const archiveToggleEl = document.getElementById('community-archive-toggle');
  const archiveBodyEl = document.getElementById('community-archive-body');
  const archiveListEl = document.getElementById('community-archive-list');
  const archiveEmptyEl = document.getElementById('community-archive-empty');
  const archiveCountEl = document.getElementById('community-archive-count');
  let archiveLoaded = false;

  async function setCommunityBuildArchived(id, archived, btn){
    if(btn) btn.disabled = true;
    try{
      const res = await fetch(`/api/community-builds/${encodeURIComponent(id)}/archive`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ archived })
      });
      if(!res.ok){
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Request failed.');
      }
      archiveLoaded = false;
      await refreshCommunityBuilds();
      await refreshCommunityArchive();
    } catch(e){
      alert("Couldn't change that build's archive state: " + (e.message || 'unknown error'));
    } finally {
      if(btn) btn.disabled = false;
    }
  }

  async function refreshCommunityArchive(){
    if(!archiveSectionEl || !archiveListEl) return;
    // Everyone sees the whole archive (logged out too).
    try{
      const res = await fetch('/api/community-builds?archived=1&limit=100');
      if(!res.ok) throw new Error('Request failed.');
      const data = await res.json();
      const builds = Array.isArray(data.builds) ? data.builds : [];
      archiveSectionEl.style.display = (SESSION_CB.isAdmin || builds.length) ? '' : 'none';
      // total, not builds.length: the list is capped at 100 per request,
      // so the badge would understate a bigger archive.
      if(archiveCountEl) archiveCountEl.textContent = String(Number(data.total) || builds.length || 0);
      archiveListEl.innerHTML = '';
      builds.forEach(build => archiveListEl.appendChild(renderCommunityBuildCard(build)));
      if(archiveEmptyEl) archiveEmptyEl.style.display = builds.length ? 'none' : '';
      archiveLoaded = true;
    } catch(e){
      archiveSectionEl.style.display = 'none';
    }
  }

  // The badge is on the collapsed header, so it can't wait for the
  // section to be expanded - that's the one moment the number is
  // useful. This asks for a single row and reads the total off it,
  // leaving the actual list to load on expand as before.
  async function refreshCommunityArchiveCount(){
    if(!archiveCountEl) return;
    try{
      const res = await fetch('/api/community-builds?archived=1&limit=1');
      if(!res.ok) return;
      const data = await res.json();
      const total = Number(data.total) || 0;
      archiveCountEl.textContent = String(total);
      // (shown once there's something in it; admins always)
      if(!SESSION_CB.isAdmin && archiveSectionEl) archiveSectionEl.style.display = total ? '' : 'none';
    } catch(e){
      /* the badge just stays as it was */
    }
  }

  if(archiveToggleEl && archiveBodyEl){
    archiveToggleEl.addEventListener('click', () => {
      const open = archiveBodyEl.hidden;
      archiveBodyEl.hidden = !open;
      archiveToggleEl.setAttribute('aria-expanded', open ? 'true' : 'false');
      archiveToggleEl.classList.toggle('open', open);
      if(open && !archiveLoaded) refreshCommunityArchive();
    });
  }

  // Full (re)load from page 1 - used on first tab open and whenever the
  // sort pill changes (a different sort is a different server-side
  // ORDER BY, so paging has to restart from offset 0 in that order).
  async function refreshCommunityBuilds(){
    if(!communityBuildsListEl) return;
    setCommunityBuildsState('loading');
    try{
      const { builds, total, hasMore } = await fetchCommunityBuildsPage(0, communityBuildsSort);
      communityBuildsLoaded = true;
      communityBuildsRaw = builds;
      communityBuildsOffset = builds.length;
      communityBuildsTotal = total;
      communityBuildsHasMore = hasMore;
      applyCommunityBuildsFilters();
      if(SESSION_CB.isAdmin && archiveSectionEl) archiveSectionEl.style.display = '';
      refreshCommunityArchiveCount();
    } catch(e){
      setCommunityBuildsState('error', e.message || 'Unknown error.');
    }
  }

  // Fetches the next page in the current sort order and appends it
  // fired by the "Load more" button.
  async function loadMoreCommunityBuilds(){
    if(communityBuildsLoadingMore || !communityBuildsHasMore) return;
    communityBuildsLoadingMore = true;
    updateCommunityBuildsLoadMoreUI(false);
    try{
      const { builds, total, hasMore } = await fetchCommunityBuildsPage(communityBuildsOffset, communityBuildsSort);
      communityBuildsRaw = communityBuildsRaw.concat(builds);
      communityBuildsOffset += builds.length;
      communityBuildsTotal = total;
      communityBuildsHasMore = hasMore;
      applyCommunityBuildsFilters();
    } catch(e){
      alert("Couldn't load more builds: " + (e.message || 'unknown error'));
    } finally {
      communityBuildsLoadingMore = false;
      updateCommunityBuildsLoadMoreUI(false);
    }
  }

  if(communityBuildsLoadMoreBtn){
    communityBuildsLoadMoreBtn.addEventListener('click', () => loadMoreCommunityBuilds());
  }

  async function deleteCommunityBuild(buildId){
    try{
      const res = await fetch(`/api/community-builds/${encodeURIComponent(buildId)}`, { method: 'DELETE' });
      if(!res.ok){
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `Request failed (${res.status})`);
      }
      if(typeof window.unlinkPublishedLocalBuild === 'function') window.unlinkPublishedLocalBuild(buildId);
      refreshCommunityBuilds();
    } catch(e){
      alert("Couldn't delete this build: " + (e.message || 'unknown error'));
    }
  }

  // Casting the same vote again toggles it off (handled server-side);
  // buttons are disabled during the round trip to avoid double-clicks
  // racing the optimistic-free, server-authoritative update below.
  async function castCommunityVote(buildId, vote, upBtn, downBtn, scoreEl){
    upBtn.disabled = true;
    downBtn.disabled = true;
    try{
      const res = await fetch(`/api/community-builds/${encodeURIComponent(buildId)}/vote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ vote })
      });
      if(!res.ok){
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `Request failed (${res.status})`);
      }
      const result = await res.json();
      scoreEl.textContent = result.score;
      upBtn.classList.toggle('active', result.myVote === 1);
      downBtn.classList.toggle('active', result.myVote === -1);
    } catch(e){
      alert("Couldn't record your vote: " + (e.message || 'unknown error'));
    } finally {
      upBtn.disabled = false;
      downBtn.disabled = false;
    }
  }

  // Search box: filters client-side as you type (no debounce needed
  // it's just an array scan over already-fetched builds).
  if(communityBuildsSearchInput){
    communityBuildsSearchInput.addEventListener('input', () => applyCommunityBuildsFilters());
  }

  // Sort pills: Latest / Most Popular (by load %) / Top Voted (by score).
  // Sorting is server-side (it's the ORDER BY behind pagination), so
  // switching pills restarts paging from page 1 in the new order
  // rather than re-sorting whatever happens to be loaded already.
  communityBuildsSortBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      if(btn.classList.contains('active')) return;
      communityBuildsSortBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      communityBuildsSort = btn.dataset.sort || 'newest';
      refreshCommunityBuilds();
    });
  });

  // Load the first time the tab is opened, then keep it fresh on every
  // visit (cheap GET, and a friend's newly-published build should show
  // up without a full page reload).
  const communityBuildsTabBtn = document.querySelector('.tab-btn[data-tab="community-builds"]');
  if(communityBuildsTabBtn){
    communityBuildsTabBtn.addEventListener('click', () => refreshCommunityBuilds());
  }
  refreshCommunityBuilds();
