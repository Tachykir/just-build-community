  // ---- CHAT (Global / Raid / Direct) ----
  //
  // Lives in its own full-height slide-out drawer (partials/
  // chat-drawer.html), same open/close mechanism as the main
  // side-drawer (23-side-drawer.js) but a dedicated toggle tab. REST
  // for history/search/unread (server/routes/chat.js) + one shared
  // WebSocket for live send/receive (server/lib/chat-hub.js at
  // /ws/chat). Requires login, same gating pattern as Raid
  // (21-raid.js) - logged-out visitors see #chat-logged-out instead.

  const SESSION_CHAT = window.__SESSION__ || { loggedIn: false };

  const chatDrawer = document.getElementById('chat-drawer');
  const chatDrawerToggle = document.getElementById('chat-drawer-toggle');
  const chatDrawerClose = document.getElementById('chat-drawer-close');
  const chatLoggedOutSection = document.getElementById('chat-logged-out');
  const chatLoggedInSection = document.getElementById('chat-logged-in');

  if (chatDrawer && chatDrawerToggle) {
    function setChatDrawerOpen(open){
      chatDrawer.classList.toggle('open', open);
      chatDrawerToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open && typeof window.__chatOnDrawerOpen === 'function') {
        window.__chatOnDrawerOpen();
      }
    }

    chatDrawerToggle.addEventListener('click', () => {
      setChatDrawerOpen(!chatDrawer.classList.contains('open'));
    });
    if (chatDrawerClose) {
      chatDrawerClose.addEventListener('click', () => setChatDrawerOpen(false));
    }

    // ---- FULLSCREEN ----
    // The drawer is a 400px column pinned to the right edge; fullscreen
    // lifts it out to cover the viewport so long conversations and
    // shared build cards have room. Purely a class on .chat-drawer (see
    // .is-fullscreen in redesign.css) - the rooms, sockets and DM logic
    // below don't know or care which mode it's in. The choice is
    // remembered so reopening the chat comes back the way you left it.
    const chatFullscreenBtn = document.getElementById('chat-fullscreen-btn');
    const CHAT_FULLSCREEN_KEY = 'justbuild_chat_fullscreen';
    function setChatFullscreen(on){
      chatDrawer.classList.toggle('is-fullscreen', on);
      if (chatFullscreenBtn) {
        chatFullscreenBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
        chatFullscreenBtn.setAttribute('aria-label', on ? 'Exit fullscreen chat' : 'Expand chat to fullscreen');
        chatFullscreenBtn.title = on ? 'Exit fullscreen' : 'Fullscreen';
      }
      try { localStorage.setItem(CHAT_FULLSCREEN_KEY, on ? '1' : '0'); } catch (e) {}
      // The message list is scrolled to the bottom; resizing the panel
      // would otherwise leave it mid-history.
      document.querySelectorAll('.chat-room-panel.active .chat-messages').forEach(el => {
        el.scrollTop = el.scrollHeight;
      });
    }
    if (chatFullscreenBtn) {
      // Logged out the drawer only holds the Discord login prompt
      // nothing worth a full-screen window.
      if (!SESSION_CHAT.loggedIn) chatFullscreenBtn.style.display = 'none';
      chatFullscreenBtn.addEventListener('click', () => {
        setChatFullscreen(!chatDrawer.classList.contains('is-fullscreen'));
      });
      try {
        if (localStorage.getItem(CHAT_FULLSCREEN_KEY) === '1') setChatFullscreen(true);
      } catch (e) {}
    }

    // Close on outside click/tap, same pattern as the main side-drawer.
    // Checked on the CAPTURE phase, before any click handler inside the
    // drawer gets a chance to run. Some in-drawer actions (e.g. picking a
    // DM search result) remove the clicked element from the DOM as part
    // of handling the click; if we only checked on the bubble phase,
    // chatDrawer.contains(e.target) would see an already-detached node
    // and wrongly report "outside", closing the drawer right after the
    // user picked something inside it.
    document.addEventListener('click', (e) => {
      if (!chatDrawer.classList.contains('open')) return;
      if (chatDrawer.contains(e.target)) return;
      setChatDrawerOpen(false);
    }, true);
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      // In fullscreen, Escape steps back to the drawer rather than
      // closing the chat outright - losing the whole window on a
      // stray keypress is the more annoying of the two.
      if (chatDrawer.classList.contains('is-fullscreen')) {
        setChatFullscreen(false);
        return;
      }
      setChatDrawerOpen(false);
    });
  }

  if (!chatLoggedOutSection || !chatLoggedInSection) {
    // chat-drawer.html not present for some reason - nothing to wire up.
  } else if (!SESSION_CHAT.loggedIn) {
    chatLoggedOutSection.style.display = '';
  } else {
    chatLoggedInSection.style.display = '';
    initChat();
  }

  // Lifted out of initChat to the top level of this file. The Share to
  // Chat modal further down is a separate IIFE and calls avatarUrl for
  // its Direct search results; while this lived inside initChat that
  // call threw a ReferenceError, the modal's empty catch swallowed it,
  // and the Direct search silently never showed anyone.
  // Avatar source for any chat UI element. Discord's own avatar when
  // the user has one; otherwise a generated disc with their initial,
  // tinted deterministically from the name. Without this an empty
  // avatar field renders as the browser's broken-image glyph, which
  // is what every message, DM row and open tab used to show for users
  // with no Discord avatar.
  const avatarCache = new Map();
  function avatarUrl(u){
    const real = (u && u.avatar) || '';
    if (real) return real;
    const name = (u && (u.displayName || u.username)) || '?';
    const key = name.trim().toLowerCase() || '?';
    if (avatarCache.has(key)) return avatarCache.get(key);
    const initial = (name.trim().charAt(0) || '?').toUpperCase();
    let hash = 0;
    for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) % 360;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">`
      + `<rect width="64" height="64" rx="32" fill="hsl(${hash} 45% 32%)"/>`
      + `<text x="32" y="43" text-anchor="middle" font-family="monospace" font-size="30"`
      + ` font-weight="700" fill="hsl(${hash} 70% 86%)">${escapeHtml(initial)}</text></svg>`;
    const url = 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
    avatarCache.set(key, url);
    return url;
  }

  function initChat(){
    // escapeHtml: the shared one in 01-ui-core.js, which also escapes quotes.

    const messageTemplate = document.getElementById('chat-message-template');

    // ---- room tab switching (Global / Raid / Direct) ----
    const roomTabs = document.querySelectorAll('.chat-room-tab');
    const roomPanels = {
      global: document.getElementById('chat-room-global'),
      raid: document.getElementById('chat-room-raid'),
      dm: document.getElementById('chat-room-dm')
    };
    let activeRoom = 'global';
    let myGuildId = null;
    const knownDmChannels = new Set();

    function activateRoom(room){
      activeRoom = room;
      roomTabs.forEach(t => t.classList.toggle('active', t.getAttribute('data-chat-room') === room));
      Object.entries(roomPanels).forEach(([key, el]) => {
        if (el) el.classList.toggle('active', key === room);
      });
      if (room === 'global') openChannel('global', 'global');
      else if (room === 'raid' && myGuildId) openChannel('raid', `raid:${myGuildId}`);
      else if (room === 'dm') {
        if (activeDmChannel) markChannelRead(activeDmChannel);
      }
      refreshUnreadBadges();
    }

    roomTabs.forEach(tab => {
      tab.addEventListener('click', () => activateRoom(tab.getAttribute('data-chat-room')));
    });

    // Loads history for whichever room tab is active the first time
    // the drawer is actually opened - no point fetching Global's
    // history before anyone's looked at it, but it must happen on
    // open (not just on room-tab click) since Global starts "active"
    // with nothing yet having triggered activateRoom().
    let hasLoadedInitialRoom = false;
    window.__chatOnDrawerOpen = () => {
      if (hasLoadedInitialRoom) {
        // Drawer re-opened later - just make sure the active room's
        // read state is current (handles messages that arrived while
        // it was closed on a room other than 'dm', which doesn't
        // need a live container to already exist).
        if (activeRoom === 'global') markChannelRead('global');
        else if (activeRoom === 'raid' && myGuildId) markChannelRead(`raid:${myGuildId}`);
        else if (activeRoom === 'dm' && activeDmChannel) markChannelRead(activeDmChannel);
        refreshUnreadBadges();
        return;
      }
      hasLoadedInitialRoom = true;
      activateRoom(activeRoom);
    };

    // ---- WebSocket connection, shared across all three rooms ----
    let socket = null;
    let socketReady = false;
    const pendingSubscriptions = new Set();
    const subscribedChannels = new Set();
    let reconnectDelay = 1000;
    let reconnectTimer = null;

    function connectSocket(){
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      socket = new WebSocket(`${proto}//${window.location.host}/ws/chat`);

      socket.addEventListener('open', () => {
        socketReady = true;
        reconnectDelay = 1000;
        // Re-subscribe to whatever should be live right now, PLUS
        // every channel the caller has any business hearing about
        // not just the one currently on screen. This is what makes
        // messages/unread-dots update with no page reload even while
        // sitting on a different sub-tab (or a completely different
        // main tab, e.g. Equipment) - see subscribeToEverything below.
        subscribedChannels.forEach(ch => sendSocket({ type: 'subscribe', channel: ch }));
        pendingSubscriptions.forEach(ch => sendSocket({ type: 'subscribe', channel: ch }));
        pendingSubscriptions.clear();
        subscribeToEverything();
      });

      socket.addEventListener('message', (event) => {
        let msg;
        try { msg = JSON.parse(event.data); } catch (e) { return; }
        if (!msg || typeof msg.type !== 'string') return;

        if (msg.type === 'subscribed') {
          subscribedChannels.add(msg.channel);
          return;
        }
        if (msg.type === 'message') {
          handleIncomingMessage(msg.channel, msg.message);
          return;
        }
        // msg.type === 'error' - surfaced quietly, chat is low-stakes.
      });

      socket.addEventListener('close', () => {
        socketReady = false;
        subscribedChannels.clear();
        clearTimeout(reconnectTimer);
        reconnectTimer = setTimeout(connectSocket, reconnectDelay);
        reconnectDelay = Math.min(reconnectDelay * 2, 15000);
      });

      socket.addEventListener('error', () => {
        try { socket.close(); } catch (e) {}
      });
    }

    function sendSocket(payload){
      if (socketReady && socket && socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify(payload));
      }
    }

    function subscribe(channel){
      if (subscribedChannels.has(channel)) return;
      if (socketReady) sendSocket({ type: 'subscribe', channel });
      else pendingSubscriptions.add(channel);
    }

    // Subscribes to every channel the caller can currently hear from
    // - called once on connect/reconnect, and again whenever the set
    // of "channels that exist for this player" changes (joining a
    // Raid, starting a new DM thread). This is separate from
    // openChannel() (which ALSO points a channel at a visible DOM
    // container) - a channel can be subscribed-for-live-updates
    // without being the one currently on screen.
    function subscribeToEverything(){
      subscribe('global');
      if (myGuildId) subscribe(`raid:${myGuildId}`);
      knownDmChannels.forEach(ch => subscribe(ch));
    }

    connectSocket();

    // Public entry point for the Share Build to Chat modal
    // (12-community-builds.js / 11-local-builds.js open it; the
    // modal's own submit handler, wired up further down in this file,
    // calls this). Sends straight over the shared socket rather than
    // duplicating subscribe/send plumbing in the modal's own code.
    // `dest` is 'global' | 'raid' | a literal dm: channel key. Exactly
    // one of buildId (Community Build, by reference) / buildSnapshot
    // (Local Build, by value - see sanitizeBuildSnapshot in
    // chat-hub.js) should be passed, not both.
    window.__chatShareBuild = function(dest, buildId, caption, buildSnapshot){
      const channel = dest === 'raid' && myGuildId ? `raid:${myGuildId}` : dest;
      if (!channel) return false;
      subscribe(channel);
      sendSocket({ type: 'message', channel, body: (caption || '').trim(), buildId, buildSnapshot });
      return true;
    };

    // ---- message rendering ----
    function formatTime(iso){
      try {
        const d = new Date(iso);
        return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      } catch (e) { return ''; }
    }


    function renderMessage(container, m){
      if (!messageTemplate) return;
      const node = messageTemplate.content.firstElementChild.cloneNode(true);
      node.classList.toggle('chat-message-own', m.discordId === SESSION_CHAT.discordId);
      // Consecutive messages from the same person are visually grouped
      // (the repeat of the avatar and name line is hidden in CSS), so a
      // back-and-forth reads as a conversation rather than a stack of
      // identical cards.
      const prev = container.lastElementChild;
      const prevAuthor = prev && prev.classList.contains('chat-message') ? prev.dataset.author : null;
      node.dataset.author = m.discordId || '';
      if (prevAuthor && prevAuthor === (m.discordId || '')) node.classList.add('chat-message-grouped');
      const avatarEl = node.querySelector('.chat-message-avatar');
      if (avatarEl) avatarEl.src = avatarUrl(m);
      const nameEl = node.querySelector('.chat-message-name');
      if (nameEl) {
        nameEl.textContent = m.displayName || m.username || 'Unknown';
        // The name is drawn in the sender's own colour and font (their
        // Appearance Options), the same way a build card credits its
        // author. Only the name - the bubble and everything else stays
        // in the reader's theme so the conversation still reads as one.
        if (typeof window.applyUserAppearance === 'function') {
          nameEl.classList.add('user-styled-name');
          window.applyUserAppearance(nameEl, m.appearance, ['name', 'font']);
        }
      }
      const timeEl = node.querySelector('.chat-message-time');
      if (timeEl) timeEl.textContent = formatTime(m.createdAt);
      const textEl = node.querySelector('.chat-message-text');
      if (textEl) {
        textEl.textContent = m.body;
        textEl.style.display = m.body ? '' : 'none';
      }

      // 'sharedBuild' present (even if null, meaning the build was
      // since deleted) marks this as a Community Build share - see
      // chat_messages.share_build_id / formatMessageRow in
      // server/lib/chat-hub.js. 'sharedLocalBuild' marks a Local
      // Build share instead (full snapshot, see
      // shared_build_snapshot's comment in server/db.js) - a message
      // carries at most one of the two.
      if (m.sharedBuild !== undefined) {
        const bodyEl = node.querySelector('.chat-message-body');
        if (bodyEl) bodyEl.appendChild(renderSharedBuildCard(m.sharedBuild));
      } else if (m.sharedLocalBuild) {
        const bodyEl = node.querySelector('.chat-message-body');
        if (bodyEl) bodyEl.appendChild(renderSharedLocalBuildCard(m.sharedLocalBuild));
      }

      container.appendChild(node);
    }

    // "DPR 16.2B" chip on shared-build cards (value saved with the build).
    function appendDprChip(head, build){
      const v = build ? Number(build.dpr) : NaN;
      if (!build || build.dpr == null || !Number.isFinite(v)) return;
      const chip = document.createElement('span');
      chip.className = 'local-build-card-dpr';
      chip.textContent = `DPR ${typeof window.formatDprCompact === 'function' ? window.formatDprCompact(v) : Math.round(v)}`;
      head.appendChild(chip);
    }

    // Builds the compact shared-build card appended under a chat
    // message's text (see .chat-shared-build in style.css). `build` is
    // the small summary chat-hub.js's fetchSharedBuildSummary()
    // sends - id/name/mastery/masteryColor/tag/authorName - or null if
    // it's since been deleted.
    function renderSharedBuildCard(build){
      const wrap = document.createElement('div');
      wrap.className = 'chat-shared-build';

      if (!build) {
        wrap.innerHTML = '<p class="chat-shared-build-removed">This shared build has been removed.</p>';
        return wrap;
      }

      if (build.masteryColor) wrap.style.setProperty('--archetype-color', build.masteryColor);

      const head = document.createElement('div');
      head.className = 'chat-shared-build-head';
      const nameSpan = document.createElement('span');
      nameSpan.className = 'chat-shared-build-name';
      nameSpan.textContent = build.name || 'Untitled Build';
      head.appendChild(nameSpan);
      if (build.mastery) {
        const masterySpan = document.createElement('span');
        masterySpan.className = 'chat-shared-build-mastery';
        masterySpan.textContent = build.mastery;
        head.appendChild(masterySpan);
      }
      if (build.tag) {
        const tagSpan = document.createElement('span');
        tagSpan.className = 'local-build-tag-badge';
        renderBuildTagBadge(tagSpan, build.tag, build.huntNo);
        if (tagSpan.style.display !== 'none') head.appendChild(tagSpan);
      }
      if (build.siteTag) {
        const siteTagSpan = document.createElement('span');
        siteTagSpan.className = 'build-site-tag';
        siteTagSpan.textContent = build.siteTag;
        head.appendChild(siteTagSpan);
      }
      appendDprChip(head, build);
      wrap.appendChild(head);

      const byLine = document.createElement('p');
      byLine.className = 'chat-shared-build-mastery';
      byLine.style.marginTop = '4px';
      byLine.textContent = `Build by ${build.authorName || 'Unknown'}`;
      wrap.appendChild(byLine);

      const actions = document.createElement('div');
      actions.className = 'chat-shared-build-actions';

      const loadBtn = document.createElement('button');
      loadBtn.type = 'button';
      loadBtn.className = 'local-build-action-btn';
      loadBtn.textContent = 'Load';
      loadBtn.addEventListener('click', async () => {
        try {
          const full = typeof fetchCommunityBuildById === 'function'
            ? await fetchCommunityBuildById(build.id)
            : null;
          if (full && typeof loadBuildSnapshot === 'function') {
            if (typeof recordCommunityBuildLoad === 'function') recordCommunityBuildLoad(build.id);
            loadBuildSnapshot(full, { fromCommunity: true });
          }
        } catch (err) {
          window.alert('Could not load that build - it may have been removed.');
        }
      });
      actions.appendChild(loadBtn);

      const viewBtn = document.createElement('a');
      viewBtn.className = 'local-build-action-btn';
      viewBtn.textContent = 'View';
      viewBtn.href = `/share/build/${encodeURIComponent(build.id)}`;
      viewBtn.target = '_blank';
      viewBtn.rel = 'noopener';
      actions.appendChild(viewBtn);

      wrap.appendChild(actions);
      return wrap;
    }

    // Local Build equivalent of renderSharedBuildCard above - the
    // build data IS the snapshot (no id to fetch, no "removed" state:
    // it either arrived with the message or it didn't), so Load wires
    // straight to loadBuildSnapshot with no network round trip, and
    // there's no View button since a Local Build has no public page.
    // No separate "Build by" line either - the sender is already the
    // message's own author, shown right above this card.
    function renderSharedLocalBuildCard(snapshot){
      const wrap = document.createElement('div');
      wrap.className = 'chat-shared-build';
      if (snapshot.masteryColor) wrap.style.setProperty('--archetype-color', snapshot.masteryColor);

      const head = document.createElement('div');
      head.className = 'chat-shared-build-head';
      const nameSpan = document.createElement('span');
      nameSpan.className = 'chat-shared-build-name';
      nameSpan.textContent = snapshot.name || 'Untitled Build';
      head.appendChild(nameSpan);
      if (snapshot.mastery) {
        const masterySpan = document.createElement('span');
        masterySpan.className = 'chat-shared-build-mastery';
        masterySpan.textContent = snapshot.mastery;
        head.appendChild(masterySpan);
      }
      if (snapshot.tag) {
        const tagSpan = document.createElement('span');
        tagSpan.className = 'local-build-tag-badge';
        renderBuildTagBadge(tagSpan, snapshot.tag, snapshot.huntNo);
        if (tagSpan.style.display !== 'none') head.appendChild(tagSpan);
      }
      appendDprChip(head, snapshot);
      wrap.appendChild(head);

      const actions = document.createElement('div');
      actions.className = 'chat-shared-build-actions';

      const loadBtn = document.createElement('button');
      loadBtn.type = 'button';
      loadBtn.className = 'local-build-action-btn';
      loadBtn.textContent = 'Load';
      loadBtn.addEventListener('click', () => {
        if (typeof loadBuildSnapshot === 'function') loadBuildSnapshot(snapshot);
      });
      actions.appendChild(loadBtn);

      wrap.appendChild(actions);
      return wrap;
    }

    function scrollToBottom(container){
      container.scrollTop = container.scrollHeight;
    }

    // channel key -> DOM container currently displaying it (so an
    // incoming socket message knows whether/where to render live)
    const liveContainers = new Map();

    async function loadHistory(channel, container){
      container.innerHTML = '';
      try {
        const res = await fetch(`/api/chat/history/${encodeURIComponent(channel)}`);
        if (!res.ok) throw new Error('Could not load history.');
        const body = await res.json();
        (body.messages || []).forEach(m => renderMessage(container, m));
        scrollToBottom(container);
      } catch (err) {
        const p = document.createElement('p');
        p.className = 'db-hint';
        p.textContent = 'Could not load messages.';
        container.appendChild(p);
      }
    }

    function markChannelRead(channel){
      fetch(`/api/chat/${encodeURIComponent(channel)}/read`, { method: 'POST' }).catch(() => {});
      sendSocket({ type: 'read', channel });
      refreshUnreadBadges();
    }

    function handleIncomingMessage(channel, message){
      // A DM from someone with no prior thread arrives on a channel
      // we're now subscribed to (see subscribeToEverything) but may
      // not have in knownDmChannels/the sidebar yet - track it so the
      // conversations list picks it up on next refresh.
      if (channel.startsWith('dm:') && !knownDmChannels.has(channel)) {
        knownDmChannels.add(channel);
      }

      const container = liveContainers.get(channel);
      if (container) {
        renderMessage(container, message);
        scrollToBottom(container);
        markChannelRead(channel);
      } else {
        refreshUnreadBadges();
        // A message landed on a DM tab that's open but not the one
        // currently showing (liveContainers only points at whichever
        // DM tab is active, since they all share one message list DOM
        // node) - light up that tab's own unread dot rather than
        // waiting on the slower channel-level badge refresh.
        if (channel.startsWith('dm:') && openDmTabs.has(channel) && channel !== activeDmChannel) {
          const tabEl = chatDmOpenTabs && chatDmOpenTabs.querySelector(`.chat-dm-open-tab[data-channel="${CSS.escape(channel)}"] .chat-unread-dot`);
          if (tabEl) tabEl.style.display = '';
        }
      }

      // Keep the DM sidebar's previews/ordering live too, regardless
      // of which sub-tab is open - cheap enough to just refetch.
      if (channel.startsWith('dm:')) loadDmThreads();
    }

    async function openChannel(kind, channel){
      subscribe(channel);
      let container;
      if (kind === 'global') container = document.getElementById('chat-messages-global');
      else if (kind === 'raid') container = document.getElementById('chat-messages-raid');
      else container = document.getElementById('chat-messages-dm');
      if (!container) return;
      liveContainers.set(channel, container);
      await loadHistory(channel, container);
      markChannelRead(channel);
    }

    // ---- GLOBAL ----
    const chatFormGlobal = document.getElementById('chat-form-global');
    const chatInputGlobal = document.getElementById('chat-input-global');
    if (chatFormGlobal) {
      chatFormGlobal.addEventListener('submit', (e) => {
        e.preventDefault();
        const body = (chatInputGlobal.value || '').trim();
        if (!body) return;
        sendSocket({ type: 'message', channel: 'global', body });
        chatInputGlobal.value = '';
      });
    }

    // ---- RAID ----
    const chatRaidNoGuild = document.getElementById('chat-raid-no-guild');
    const chatMessagesRaid = document.getElementById('chat-messages-raid');
    const chatFormRaid = document.getElementById('chat-form-raid');
    const chatInputRaid = document.getElementById('chat-input-raid');

    async function loadMyGuildForChat(){
      try {
        const res = await fetch('/api/guilds/mine');
        if (!res.ok) return;
        const body = await res.json();
        myGuildId = body.guild ? body.guild.id : null;
        const inGuild = !!myGuildId;
        if (chatRaidNoGuild) chatRaidNoGuild.style.display = inGuild ? 'none' : '';
        if (chatMessagesRaid) chatMessagesRaid.style.display = inGuild ? '' : 'none';
        if (chatFormRaid) chatFormRaid.style.display = inGuild ? '' : 'none';
        if (inGuild) {
          // Subscribe right away so Raid messages arrive live even
          // while sitting on Global/Direct (or another tab entirely)
          // - not just once the Raid sub-tab happens to be opened.
          subscribe(`raid:${myGuildId}`);
          if (activeRoom === 'raid') openChannel('raid', `raid:${myGuildId}`);
        }
      } catch (err) { /* Raid tab just stays in its "no guild" state */ }
    }
    loadMyGuildForChat();

    if (chatFormRaid) {
      chatFormRaid.addEventListener('submit', (e) => {
        e.preventDefault();
        if (!myGuildId) return;
        const body = (chatInputRaid.value || '').trim();
        if (!body) return;
        sendSocket({ type: 'message', channel: `raid:${myGuildId}`, body });
        chatInputRaid.value = '';
      });
    }

    // ---- DIRECT (1-on-1) ----
    // The drawer is too narrow for sidebar+conversation side by side,
    // so only one pane shows at a time - chatDmLayout's data-view
    // attribute ("list" or "active") drives which one, toggled by
    // picking a conversation/starting a new one vs. the back button.
    const chatDmLayout = document.getElementById('chat-dm-layout');
    const chatDmBackBtn = document.getElementById('chat-dm-back-btn');
    const chatDmSearchInput = document.getElementById('chat-dm-search-input');
    if (chatDmLayout) chatDmLayout.setAttribute('data-view', 'list');
    const chatDmSearchResults = document.getElementById('chat-dm-search-results');
    const chatDmThreads = document.getElementById('chat-dm-threads');
    const chatDmThreadsEmpty = document.getElementById('chat-dm-threads-empty');
    const chatDmNoSelection = document.getElementById('chat-dm-no-selection');
    const chatDmActive = document.getElementById('chat-dm-active');
    const chatDmActiveHeader = document.getElementById('chat-dm-active-header');
    const chatDmOpenTabs = document.getElementById('chat-dm-open-tabs');
    const chatFormDm = document.getElementById('chat-form-dm');
    const chatInputDm = document.getElementById('chat-input-dm');

    let activeDmChannel = null;
    let activeDmUser = null;
    // Every conversation currently open as its own tab (channel ->
    // user), independent of which one is actively showing - browser-
    // tab style, see .chat-dm-open-tabs in style.css. Insertion order
    // is what the tabs render in.
    const openDmTabs = new Map();

    function nameOf(u){ return u.displayName || u.username || 'Unknown'; }

    // Redraws the open-tabs strip from openDmTabs - called any time a
    // tab is opened/closed/switched, or a background tab's unread
    // state changes (see handleIncomingMessage).
    //
    // The strip itself is hidden (see the early return below): the
    // bigger .chat-dm-active-header right underneath already shows the
    // open conversation's avatar/name, so the tabs just duplicated
    // that. Kept internally (not deleted) since switching/closing
    // conversations still goes through openDmTabs/switchToDmTab/
    // closeDmTab elsewhere in this file.
    function renderDmTabs(){
      if (!chatDmOpenTabs) return;
      chatDmOpenTabs.style.display = 'none';
      chatDmOpenTabs.innerHTML = '';
      return;
      // eslint-disable-next-line no-unreachable
      if (openDmTabs.size === 0) {
        chatDmOpenTabs.style.display = 'none';
        chatDmOpenTabs.innerHTML = '';
        return;
      }
      chatDmOpenTabs.style.display = '';
      chatDmOpenTabs.innerHTML = '';
      openDmTabs.forEach((user, channel) => {
        const tab = document.createElement('button');
        tab.type = 'button';
        tab.className = 'chat-dm-open-tab' + (channel === activeDmChannel ? ' active' : '');
        tab.setAttribute('data-channel', channel);
        tab.innerHTML = `
          <img src="${escapeHtml(avatarUrl(user))}" alt="">
          <span class="chat-dm-open-tab-name">${escapeHtml(nameOf(user))}</span>
          <span class="chat-unread-dot" style="display:none;"></span>
          <span class="chat-dm-open-tab-close" title="Close">✕</span>
        `;
        tab.addEventListener('click', (e) => {
          if (e.target.closest('.chat-dm-open-tab-close')) {
            closeDmTab(channel);
            return;
          }
          switchToDmTab(channel);
        });
        chatDmOpenTabs.appendChild(tab);
      });
    }

    // Closes a tab without necessarily switching away - if it was the
    // active one, falls back to the next open tab, or the sidebar list
    // if none are left.
    function closeDmTab(channel){
      openDmTabs.delete(channel);
      if (activeDmChannel === channel) {
        activeDmChannel = null;
        activeDmUser = null;
        const next = openDmTabs.keys().next();
        if (!next.done) {
          switchToDmTab(next.value);
          return;
        }
        if (chatDmActive) chatDmActive.style.display = 'none';
        if (chatDmNoSelection) chatDmNoSelection.style.display = '';
        if (chatDmLayout) chatDmLayout.setAttribute('data-view', 'list');
      }
      renderDmTabs();
    }

    // Switches to an ALREADY-open tab (no re-subscribe/history-reload
    // needed, unlike selectDmUser below which is for opening a
    // conversation for the first time - but switching still loads its
    // history fresh, same as openChannel does everywhere else, so
    // anything sent while this tab was in the background shows up).
    function switchToDmTab(channel){
      const user = openDmTabs.get(channel);
      if (!user) return;
      activeDmChannel = channel;
      activeDmUser = user;
      renderDmActiveHeader(user);
      openChannel('dm', channel);
      renderDmTabs();
      document.querySelectorAll('.chat-dm-thread-row').forEach(row => {
        row.classList.toggle('active', row.getAttribute('data-channel') === channel);
      });
      if (chatDmLayout) chatDmLayout.setAttribute('data-view', 'active');
      if (chatDmBackBtn) chatDmBackBtn.style.display = '';
    }

    function renderDmActiveHeader(user){
      if (!chatDmActiveHeader) return;
      // Keys the highlighted background (.chat-dm-active-header's
      // --dm-accent-color, style.css) off something stable per player
      // rather than a random color - their Discord id - so the same
      // person's tab/header always washes the same color for this
      // viewer, falling back to the theme accent if that math ever
      // produces something degenerate.
      chatDmActiveHeader.style.setProperty('--dm-accent-color', colorForDiscordId(user.discordId));
      chatDmActiveHeader.innerHTML = `<img src="${escapeHtml(avatarUrl(user))}" alt=""><span>${escapeHtml(nameOf(user))}</span>`;
      if (chatDmNoSelection) chatDmNoSelection.style.display = 'none';
      if (chatDmActive) chatDmActive.style.display = '';
    }

    // Deterministic, cheap per-player accent color for the DM header
    // wash - same id always maps to the same hue for this viewer, no
    // server round trip or stored preference needed.
    function colorForDiscordId(discordId){
      const s = String(discordId || '');
      let hash = 0;
      for (let i = 0; i < s.length; i++) hash = (hash * 31 + s.charCodeAt(i)) >>> 0;
      const hue = hash % 360;
      return `hsl(${hue}, 65%, 55%)`;
    }

    // Opens a conversation - either bringing an already-open tab to
    // the front (switchToDmTab) or adding a brand new one (from the
    // sidebar list, a search result, or a fresh incoming DM with no
    // tab open yet).
    function selectDmUser(user){
      knownDmChannels.add(user.channel);
      subscribe(user.channel);
      if (!openDmTabs.has(user.channel)) openDmTabs.set(user.channel, user);
      switchToDmTab(user.channel);
    }

    if (chatDmBackBtn) {
      chatDmBackBtn.addEventListener('click', () => {
        if (chatDmLayout) chatDmLayout.setAttribute('data-view', 'list');
      });
    }

    if (chatFormDm) {
      chatFormDm.addEventListener('submit', (e) => {
        e.preventDefault();
        if (!activeDmChannel) return;
        const body = (chatInputDm.value || '').trim();
        if (!body) return;
        sendSocket({ type: 'message', channel: activeDmChannel, body });
        chatInputDm.value = '';
      });
    }

    async function loadDmThreads(){
      if (!chatDmThreads) return;
      try {
        const res = await fetch('/api/chat/dm/threads');
        if (!res.ok) throw new Error();
        const body = await res.json();
        const threads = body.threads || [];
        if (!threads.length) {
          if (chatDmThreadsEmpty) chatDmThreadsEmpty.style.display = '';
          chatDmThreads.querySelectorAll('.chat-dm-thread-row').forEach(el => el.remove());
          return;
        }
        if (chatDmThreadsEmpty) chatDmThreadsEmpty.style.display = 'none';
        chatDmThreads.querySelectorAll('.chat-dm-thread-row').forEach(el => el.remove());
        threads.forEach(t => {
          // Subscribe to every known DM thread up front - same
          // reasoning as the Raid channel above, so a reply lands
          // live (and updates the thread preview/unread dot) even
          // if this particular conversation isn't the one open.
          knownDmChannels.add(t.channel);
          subscribe(t.channel);

          const row = document.createElement('button');
          row.type = 'button';
          row.className = 'raid-member-row chat-dm-thread-row' + (t.channel === activeDmChannel ? ' active' : '');
          row.setAttribute('data-channel', t.channel);
          const preview = t.lastFromSelf ? `You: ${t.lastMessage}` : t.lastMessage;
          row.innerHTML = `
            <img class="raid-member-avatar" src="${escapeHtml(avatarUrl(t))}" alt="">
            <span class="raid-member-name user-styled-name">${escapeHtml(nameOf(t))}</span>
            <span class="chat-dm-thread-preview">${escapeHtml(preview)}</span>
          `;
          if (typeof window.applyUserAppearance === 'function') {
            window.applyUserAppearance(row.querySelector('.raid-member-name'), t.appearance, ['name', 'font']);
          }
          row.addEventListener('click', () => selectDmUser({
            discordId: t.discordId, username: t.username, displayName: t.displayName,
            avatar: t.avatar, channel: t.channel
          }));
          chatDmThreads.appendChild(row);
        });
      } catch (err) { /* thread list just stays as-is */ }
    }
    loadDmThreads();

    // The search box lives in its own <form> (chat-dm-search-form) so
    // it gets Enter-to-submit for free, but there's nothing to
    // actually submit - results are driven live by the 'input'
    // listener below. Without this, pressing Enter falls through to
    // the browser's default form submission, which reloads/navigates
    // the page and takes the whole app (chat included) down with it.
    const chatDmSearchForm = document.getElementById('chat-dm-search-form');
    if (chatDmSearchForm) {
      chatDmSearchForm.addEventListener('submit', (e) => e.preventDefault());
    }

    let dmSearchDebounce = null;
    let dmSearchAbort = null;
    if (chatDmSearchInput) {
      chatDmSearchInput.addEventListener('input', () => {
        const q = chatDmSearchInput.value.trim();
        clearTimeout(dmSearchDebounce);
        if (!q) {
          if (chatDmSearchResults) { chatDmSearchResults.style.display = 'none'; chatDmSearchResults.innerHTML = ''; }
          return;
        }
        dmSearchDebounce = setTimeout(async () => {
          if (dmSearchAbort) dmSearchAbort.abort();
          dmSearchAbort = new AbortController();
          try {
            const res = await fetch(`/api/chat/dm/users/search?q=${encodeURIComponent(q)}`, { signal: dmSearchAbort.signal });
            if (!res.ok) throw new Error();
            const body = await res.json();
            const users = body.users || [];
            if (!chatDmSearchResults) return;
            if (!users.length) {
              chatDmSearchResults.style.display = 'none';
              chatDmSearchResults.innerHTML = '';
              return;
            }
            chatDmSearchResults.style.display = '';
            chatDmSearchResults.innerHTML = users.map(u => `
              <button type="button" class="raid-member-row raid-suggestion-row" data-discord-id="${escapeHtml(u.discordId)}">
                <img class="raid-member-avatar" src="${escapeHtml(avatarUrl(u))}" alt="">
                <span class="raid-member-name">${escapeHtml(nameOf(u))}</span>
              </button>
            `).join('');
            chatDmSearchResults.querySelectorAll('[data-discord-id]').forEach((btn, i) => {
              btn.addEventListener('click', () => {
                selectDmUser(users[i]);
                chatDmSearchInput.value = '';
                chatDmSearchResults.style.display = 'none';
                chatDmSearchResults.innerHTML = '';
                setTimeout(loadDmThreads, 300);
              });
            });
          } catch (err) {
            if (err.name === 'AbortError') return;
            // Logged, not swallowed: an empty catch here is what hid the
            // avatarUrl ReferenceError that broke the Share to Chat search.
            console.error('[chat] DM user search failed:', err);
          }
        }, 200);
      });
    }

    // ---- unread badges ----
    const unreadDotGlobal = document.getElementById('chat-unread-dot-global');
    const unreadDotRaid = document.getElementById('chat-unread-dot-raid');
    const unreadDotDm = document.getElementById('chat-unread-dot-dm');
    const unreadDotDrawerToggle = document.getElementById('chat-drawer-toggle-dot');

    async function refreshUnreadBadges(){
      try {
        const res = await fetch('/api/chat/unread');
        if (!res.ok) return;
        const body = await res.json();

        // A room only counts as "seen" (so its dot stays hidden) when
        // the drawer is actually open AND that room is the active
        // sub-tab - closed-but-technically-"active" shouldn't suppress
        // the badge, since the person can't see it.
        const drawerOpen = !!(chatDrawer && chatDrawer.classList.contains('open'));
        const roomIsVisible = (room) => drawerOpen && activeRoom === room;

        const globalUnread = !!body.global && !roomIsVisible('global');
        const raidUnread = !!body.raid && !roomIsVisible('raid');
        const dmUnread = (body.dms || []).some(d => d.unread) &&
          !(roomIsVisible('dm') && activeDmChannel && (body.dms || []).find(d => d.channel === activeDmChannel && d.unread) === undefined);

        if (unreadDotGlobal) unreadDotGlobal.style.display = globalUnread ? '' : 'none';
        if (unreadDotRaid) unreadDotRaid.style.display = raidUnread ? '' : 'none';
        if (unreadDotDm) unreadDotDm.style.display = dmUnread ? '' : 'none';

        const anyUnread = globalUnread || raidUnread || dmUnread;
        if (unreadDotDrawerToggle) unreadDotDrawerToggle.style.display = anyUnread ? '' : 'none';
      } catch (err) { /* badges just stay as they were */ }
    }

    refreshUnreadBadges();
    setInterval(refreshUnreadBadges, 20000);

    // Re-check badges the moment the drawer opens/closes, not just on
    // the 20s poll - otherwise the dot can linger for a few seconds
    // after actually being seen.
    if (chatDrawer) {
      const drawerObserver = new MutationObserver(() => refreshUnreadBadges());
      drawerObserver.observe(chatDrawer, { attributes: true, attributeFilter: ['class'] });
    }
  }

  // ---- SHARE BUILD TO CHAT MODAL ----
  //
  // Independent of initChat()/login state at parse time (the modal can
  // only actually be opened via a Share-to-Chat button, which only
  // exists on a logged-in Community Builds card in the first place),
  // but wired up unconditionally here so it's ready the moment
  // openShareBuildToChatModal() is called from 12-community-builds.js.
  // Sending itself goes through window.__chatShareBuild, set up inside
  // initChat() above - see there for why.
  (function(){
    const overlay = document.getElementById('share-build-chat-overlay');
    if (!overlay) return;

    const closeBtn = document.getElementById('share-build-chat-close');
    const cancelBtn = document.getElementById('share-build-chat-cancel');
    const submitBtn = document.getElementById('share-build-chat-submit');
    const buildNameEl = document.getElementById('share-build-chat-build-name');
    const destTabs = overlay.querySelectorAll('.chat-room-tab[data-share-dest]');
    const raidTab = document.getElementById('share-build-chat-raid-tab');
    const noGuildMsg = document.getElementById('share-build-chat-no-guild');
    const dmPicker = document.getElementById('share-build-chat-dm-picker');
    const dmSearchInput = document.getElementById('share-build-chat-dm-search-input');
    const dmSearchResults = document.getElementById('share-build-chat-dm-search-results');
    const dmSelectedEl = document.getElementById('share-build-chat-dm-selected');
    const captionInput = document.getElementById('share-build-chat-caption');

    // Same fix as the main chat drawer's DM search box: this input
    // lives in a <form> for free Enter-key handling, but there's
    // nothing to submit (results are live via 'input'), so an
    // unhandled submit would otherwise reload the page and close
    // this modal (and the chat) out from under the user.
    const dmSearchForm = document.getElementById('share-build-chat-dm-search-form');
    if (dmSearchForm) {
      dmSearchForm.addEventListener('submit', (e) => e.preventDefault());
    }

    // escapeHtml: the shared one in 01-ui-core.js, which also escapes quotes.

    let currentBuildId = null;
    let currentBuildSnapshot = null;
    let currentDest = 'global';
    let selectedDmChannel = null;
    let selectedDmName = null;

    // Populated lazily the first time the modal opens, same "does the
    // caller have a Raid" check the chat drawer itself makes - kept
    // separate rather than sharing chat-drawer.js's own myGuildId so
    // this modal works even before the chat drawer's own script has
    // finished its first load.
    let myGuildIdForShare = undefined; // undefined = not checked yet

    async function ensureGuildChecked(){
      if (myGuildIdForShare !== undefined) return myGuildIdForShare;
      try {
        const res = await fetch('/api/guilds/mine');
        const body = res.ok ? await res.json() : null;
        myGuildIdForShare = body && body.guild ? body.guild.id : null;
      } catch (err) {
        myGuildIdForShare = null;
      }
      return myGuildIdForShare;
    }

    function updateSubmitEnabled(){
      if (!submitBtn) return;
      const ready = currentDest === 'global'
        || (currentDest === 'raid' && myGuildIdForShare)
        || (currentDest === 'dm' && selectedDmChannel);
      submitBtn.disabled = !ready;
    }

    function setDest(dest){
      currentDest = dest;
      destTabs.forEach(t => t.classList.toggle('active', t.getAttribute('data-share-dest') === dest));
      if (dmPicker) dmPicker.style.display = dest === 'dm' ? '' : 'none';
      if (noGuildMsg) noGuildMsg.style.display = (dest === 'raid' && !myGuildIdForShare) ? '' : 'none';
      updateSubmitEnabled();
    }

    destTabs.forEach(tab => {
      tab.addEventListener('click', async () => {
        const dest = tab.getAttribute('data-share-dest');
        if (dest === 'raid') await ensureGuildChecked();
        setDest(dest);
      });
    });

    let dmDebounce = null;
    let dmAbort = null;
    if (dmSearchInput) {
      dmSearchInput.addEventListener('input', () => {
        const q = dmSearchInput.value.trim();
        clearTimeout(dmDebounce);
        if (!q) {
          if (dmSearchResults) { dmSearchResults.style.display = 'none'; dmSearchResults.innerHTML = ''; }
          return;
        }
        dmDebounce = setTimeout(async () => {
          if (dmAbort) dmAbort.abort();
          dmAbort = new AbortController();
          try {
            const res = await fetch(`/api/chat/dm/users/search?q=${encodeURIComponent(q)}`, { signal: dmAbort.signal });
            if (!res.ok) throw new Error();
            const body = await res.json();
            const users = body.users || [];
            if (!dmSearchResults) return;
            if (!users.length) {
              dmSearchResults.style.display = 'none';
              dmSearchResults.innerHTML = '';
              return;
            }
            dmSearchResults.style.display = '';
            dmSearchResults.innerHTML = users.map(u => `
              <button type="button" class="raid-member-row raid-suggestion-row" data-discord-id="${escapeHtml(u.discordId)}">
                <img class="raid-member-avatar" src="${escapeHtml(avatarUrl(u))}" alt="">
                <span class="raid-member-name user-styled-name">${escapeHtml(u.displayName || u.username || 'Unknown')}</span>
              </button>
            `).join('');
            // Each result's name in that player's own colour and font.
            // Applied after the markup is in place rather than as inline
            // attributes, so there is one definition of what "their
            // look" means (applyUserAppearance in 01-ui-core.js).
            if (typeof window.applyUserAppearance === 'function') {
              dmSearchResults.querySelectorAll('.raid-member-name').forEach((el, i) => {
                window.applyUserAppearance(el, users[i] && users[i].appearance, ['name', 'font']);
              });
            }
            dmSearchResults.querySelectorAll('[data-discord-id]').forEach((btn, i) => {
              btn.addEventListener('click', () => {
                const u = users[i];
                selectedDmChannel = u.channel;
                selectedDmName = u.displayName || u.username || 'Unknown';
                if (dmSelectedEl) {
                  dmSelectedEl.style.display = '';
                  dmSelectedEl.innerHTML = `<span class="chat-dm-selected-row"><img src="${escapeHtml(avatarUrl(u))}" alt="">Sending to ${escapeHtml(selectedDmName)}</span>`;
                }
                dmSearchInput.value = '';
                dmSearchResults.style.display = 'none';
                dmSearchResults.innerHTML = '';
                updateSubmitEnabled();
              });
            });
          } catch (err) {
            if (err.name === 'AbortError') return;
            // Logged, not swallowed: an empty catch here is what hid the
            // avatarUrl ReferenceError that broke the Share to Chat search.
            console.error('[chat] DM user search failed:', err);
          }
        }, 200);
      });
    }

    function closeModal(){
      overlay.classList.remove('open');
    }

    if (closeBtn) closeBtn.addEventListener('click', closeModal);
    if (cancelBtn) cancelBtn.addEventListener('click', closeModal);
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) closeModal();
    });

    if (submitBtn) {
      submitBtn.addEventListener('click', () => {
        if ((!currentBuildId && !currentBuildSnapshot) || typeof window.__chatShareBuild !== 'function') return;
        const dest = currentDest === 'dm' ? selectedDmChannel : currentDest;
        if (!dest) return;
        const ok = window.__chatShareBuild(dest, currentBuildId, captionInput ? captionInput.value : '', currentBuildSnapshot);
        if (ok) {
          closeModal();
          submitBtn.textContent = 'Sent!';
          setTimeout(() => { submitBtn.textContent = 'Send'; }, 1200);
        }
      });
    }

    // Entry point called from a card's Share-to-Chat button
    // 12-community-builds.js passes (buildId, buildName) for a
    // Community Build (shared by reference); 11-local-builds.js passes
    // (null, buildName, snapshot) for a Local Build (shared by value,
    // since it has no public id - see shared_build_snapshot's comment
    // in server/db.js). Resets the modal to a clean state for this
    // build and opens it.
    window.openShareBuildToChatModal = async function(buildId, buildName, buildSnapshot){
      currentBuildId = buildId || null;
      currentBuildSnapshot = buildSnapshot || null;
      selectedDmChannel = null;
      selectedDmName = null;
      if (buildNameEl) buildNameEl.textContent = buildName ? `"${buildName}"` : '';
      if (captionInput) captionInput.value = '';
      if (dmSelectedEl) { dmSelectedEl.style.display = 'none'; dmSelectedEl.innerHTML = ''; }
      if (dmSearchInput) dmSearchInput.value = '';
      if (dmSearchResults) { dmSearchResults.style.display = 'none'; dmSearchResults.innerHTML = ''; }
      // Close the chat drawer if it happens to be open behind this
      // avoids two overlapping panels (see #share-build-chat-overlay's
      // raised z-index in style.css for the case where it's left open).
      const openChatDrawer = document.getElementById('chat-drawer');
      if (openChatDrawer && openChatDrawer.classList.contains('open')) {
        openChatDrawer.classList.remove('open');
      }
      await ensureGuildChecked();
      setDest('global');
      overlay.classList.add('open');
    };
  })();
