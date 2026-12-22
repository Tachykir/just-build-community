  // =========================================================
  // SHARING GROUPS
  // =========================================================
  // Local Builds -> "Sharing groups": groups of Discord accounts that
  // share Local Builds with each other (server/routes/sharing-groups.js).
  // The owner of a group adds its members; every member shares builds
  // from "My builds" (Share to Group on a card) and sees what the others
  // shared, with Load and Copy Link. Needs a Discord login: logged out,
  // the tab's switch and the card button are not shown at all.
  // Every answer of the API carries the caller's groups again, so the
  // page keeps one list (sgGroups) and redraws from it.
  const sgLoggedIn = !!(window.__SESSION__ && window.__SESSION__.loggedIn);
  const sgViewsEl = document.getElementById('local-builds-views');
  const sgMineEl = document.getElementById('local-builds-mine');
  const sgViewEl = document.getElementById('sharing-groups-view');
  const sgListEl = document.getElementById('sharing-groups-list');
  const sgHintEl = document.getElementById('sharing-groups-hint');
  const sgCountEl = document.getElementById('sharing-groups-count');
  const sgNewForm = document.getElementById('sharing-groups-new');
  const sgNameInput = document.getElementById('sharing-groups-name');
  let sgGroups = [];
  const SG_ACTIVE_KEY = 'jb-sg-active';
  let sgActive = null;
  try{ sgActive = localStorage.getItem(SG_ACTIVE_KEY); } catch(e){ sgActive = null; }
  const sgQuery = new Map(); // group id -> its search
  let sgLoaded = false;
  const sgOpen = new Set(); // groups whose members are being managed

  function sgHint(text, bad){
    if(!sgHintEl) return;
    sgHintEl.textContent = text || '';
    sgHintEl.style.color = bad ? '#ff6b6b' : '#3ddc6f';
  }

  async function sgCall(method, path, body){
    const res = await fetch('/api/sharing-groups' + path, {
      method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined
    });
    const data = await res.json().catch(() => ({}));
    if(!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    if(Array.isArray(data.groups)){ sgGroups = data.groups; sgLoaded = true; sgRender(); }
    return data;
  }
  async function sgDo(method, path, body, done){
    try{ await sgCall(method, path, body); sgHint(done || ''); return true; }
    catch(e){ sgHint(e.message === 'Failed to fetch' ? 'Could not reach the server.' : e.message, true); return false; }
  }
  // (quietly: a message already on screen stays)
  function sgRefresh(){ if(sgLoggedIn) sgCall('GET', '').catch(() => {}); }

  // The groups a build of mine is shared with.
  function sgGroupsOfBuild(buildId){
    return sgGroups.filter(g => g.builds.some(b => b.mine && b.id === buildId));
  }
  // For the build picker (16-battle-sims-enemy.js): [{ label, builds }].
  window.__sharedBuildsForPicker = async () => {
    if(!sgLoggedIn) return [];
    if(!sgLoaded) await sgDo('GET', '');
    return sgGroups.filter(g => g.builds.length).map(g => ({ label: g.name, builds: g.builds }));
  };

  // ---- My builds: Share to Group on a card ----
  let sgMenu = null;
  function sgCloseMenu(){ if(sgMenu){ sgMenu.remove(); sgMenu = null; } }
  document.addEventListener('click', (e) => { if(sgMenu && !sgMenu.contains(e.target) && !e.target.closest('.local-build-group-share-btn')) sgCloseMenu(); });
  document.addEventListener('keydown', (e) => { if(e.key === 'Escape') sgCloseMenu(); });

  window.__wireBuildGroupShare = (card, build) => {
    const btn = card.querySelector('.local-build-group-share-btn');
    const chip = card.querySelector('.local-build-shared-chip');
    if(!sgLoggedIn){ if(btn) btn.remove(); return; }
    const mine = sgGroupsOfBuild(build.id);
    if(chip && mine.length){
      chip.textContent = 'Shared: ' + mine.map(g => g.name).join(', ');
      chip.style.display = '';
    }
    if(!btn) return;
    btn.addEventListener('click', () => {
      if(sgMenu && sgMenu.dataset.buildId === build.id){ sgCloseMenu(); return; }
      sgCloseMenu();
      sgMenu = document.createElement('div');
      sgMenu.className = 'sharing-menu themed-panel';
      sgMenu.dataset.buildId = build.id;
      const title = document.createElement('p');
      title.className = 'sharing-menu-title';
      title.textContent = sgGroups.length ? 'Share with' : 'No sharing groups yet';
      sgMenu.appendChild(title);
      sgGroups.forEach(g => {
        const on = g.builds.some(b => b.mine && b.id === build.id);
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'sharing-menu-row' + (on ? ' is-on' : '');
        row.setAttribute('aria-pressed', on ? 'true' : 'false');
        row.textContent = (on ? '✓ ' : '') + g.name;
        // A group where only the owner shares: nothing to add (a build
        // shared before the switch can still be taken out).
        if(!g.canShare && !on){
          row.disabled = true;
          row.classList.add('is-locked');
          row.textContent = g.name + ' - only the owner shares';
        }
        row.addEventListener('click', async () => {
          row.disabled = true;
          try{
            await sgCall(on ? 'DELETE' : 'PUT', `/${encodeURIComponent(g.id)}/builds/${encodeURIComponent(build.id)}`);
            sgCloseMenu();
            if(typeof renderLocalBuildsList === 'function') renderLocalBuildsList(false);
          } catch(e){
            row.disabled = false;
            title.textContent = e.message;
            title.classList.add('is-error');
          }
        });
        sgMenu.appendChild(row);
      });
      const manage = document.createElement('button');
      manage.type = 'button';
      manage.className = 'sharing-menu-row is-manage';
      manage.textContent = sgGroups.length ? 'Manage groups…' : 'Create a sharing group…';
      manage.addEventListener('click', () => { sgCloseMenu(); sgShowView('groups'); if(sgNameInput && !sgGroups.length) sgNameInput.focus(); });
      sgMenu.appendChild(manage);
      btn.parentElement.appendChild(sgMenu);
    });
  };

  // ---- the two views of the tab ----
  function sgShowView(view){
    const groups = view === 'groups';
    if(sgMineEl) sgMineEl.hidden = groups;
    if(sgViewEl) sgViewEl.hidden = !groups;
    document.querySelectorAll('#local-builds-views [data-lb-view]').forEach(b => {
      const on = (b.dataset.lbView === 'groups') === groups;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    if(groups) sgRefresh();
  }

  // ---- a shared build's card ----
  const sgCardTemplate = document.getElementById('local-build-card-template');
  function sgBuildCard(group, build){
    const frag = sgCardTemplate.content.cloneNode(true);
    const card = frag.querySelector('.local-build-card');
    card.classList.add('sharing-build-card');
    const effects = typeof getEquippedEffectTagsForBuild === 'function' ? getEquippedEffectTagsForBuild(build.equipment).map(t => t.effectName) : [];
    const kits = build.lineup && Array.isArray(build.lineup.kits) ? build.lineup.kits.map(k => k.mastery || '') : [];
    card.dataset.search = [build.name, build.description, build.mastery, build.mine ? 'you' : build.sharedByName, build.tag, build.siteTag, build.lineup ? (build.lineup.mode === 'dungeon' ? 'dungeon party lineup' : 'arena lineup') : ''].concat(kits, effects).filter(Boolean).join(' ').toLowerCase();
    card.querySelector('.local-build-card-name').textContent = build.name || 'Untitled Build';
    card.querySelector('.local-build-card-mastery').textContent = build.mastery || '';
    if(build.masteryColor) card.style.setProperty('--archetype-color', build.masteryColor);
    card.querySelector('.local-build-card-date').textContent = `Shared by ${build.mine ? 'you' : build.sharedByName} · ${formatSavedDate(build.sharedAt)}`;
    const n = (build.items || []).length;
    card.querySelector('.local-build-card-count').textContent = `${n} item${n === 1 ? '' : 's'}`;
    renderBuildTagBadge(card.querySelector('.local-build-tag-badge'), build.tag, build.huntNo);
    renderBuildSiteTag(card.querySelector('.build-site-tag'), build.siteTag);
    renderBuildDprChip(card.querySelector('.local-build-card-dpr'), build);
    renderBuildScoreChip(card.querySelector('.local-build-card-score'), build);
    const desc = card.querySelector('.local-build-card-description');
    const text = (build.description || '').trim();
    desc.textContent = text;
    desc.style.display = text ? '' : 'none';
    renderEffectsSummary(card.querySelector('.local-build-card-effects'), build.equipment);
    renderPetSummary(card.querySelector('.local-build-card-pet-row'), build);
    renderMasteryTagsSummary(card.querySelector('.local-build-card-mastery-tags'), build.equipment);
    renderLineupCardKits(card, build);
    // Only what a reader of the group can do: Load, Copy Link, and for
    // the sharer, stop sharing.
    const actions = card.querySelector('.local-build-card-actions');
    const loadBtn = card.querySelector('.local-build-load-btn');
    const linkBtn = card.querySelector('.local-build-copy-link-btn');
    actions.replaceChildren(loadBtn, linkBtn);
    loadBtn.addEventListener('click', () => loadBuildSnapshot(build, { confirmMessage: `Load "${build.name || 'this build'}" shared by ${build.mine ? 'you' : build.sharedByName}? It replaces your equipped gear and every item in "Items in your build".` }));
    linkBtn.addEventListener('click', async () => {
      const label = linkBtn.textContent;
      linkBtn.disabled = true;
      const r = await window.__copySavedBuildLink(build);
      linkBtn.disabled = false;
      linkBtn.textContent = r.copied ? 'Link copied' : r.link ? 'Copy failed' : 'No link';
      if(r.link && !r.copied){ try{ prompt('Copy this link:', r.link); } catch(e){ /* no prompt available */ } }
      setTimeout(() => { linkBtn.textContent = label; }, 1800);
    });
    if(!build.mine && group.isOwner){
      const out = document.createElement('button');
      out.type = 'button';
      out.className = 'local-build-action-btn';
      out.textContent = 'Remove';
      out.title = 'Take this build out of the group (the member keeps it)';
      out.addEventListener('click', () => sgDo('DELETE', `/${encodeURIComponent(group.id)}/builds/${encodeURIComponent(build.id)}?by=${encodeURIComponent(build.sharedBy)}`, null, `"${build.name}" taken out of ${group.name}.`));
      actions.appendChild(out);
    }
    if(build.mine){
      const stop = document.createElement('button');
      stop.type = 'button';
      stop.className = 'local-build-action-btn';
      stop.textContent = 'Stop sharing';
      stop.addEventListener('click', async () => {
        if(await sgDo('DELETE', `/${encodeURIComponent(group.id)}/builds/${encodeURIComponent(build.id)}`) && typeof renderLocalBuildsList === 'function') renderLocalBuildsList(false);
      });
      actions.appendChild(stop);
    }
    return frag;
  }

  function sgButton(label, cls, onClick){
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'local-builds-group-action' + (cls ? ' ' + cls : '');
    b.textContent = label;
    b.addEventListener('click', onClick);
    return b;
  }

  // The owner's invite link and password (shown while managing members).
  // Anyone logged in who opens the link can join; with a password set,
  // the link asks for it first.
  const sgInviteUrl = (token) => `${window.location.origin}/g/${token}`;
  function sgAccessBox(g){
    const box = document.createElement('div');
    box.className = 'sharing-group-access';
    const row = (label) => {
      const r = document.createElement('div');
      r.className = 'sharing-group-access-row';
      const l = document.createElement('span');
      l.className = 'sharing-group-access-label';
      l.textContent = label;
      r.appendChild(l);
      box.appendChild(r);
      return r;
    };
    const btn = (label, onClick, cls) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'local-build-action-btn' + (cls ? ' ' + cls : '');
      b.textContent = label;
      b.addEventListener('click', onClick);
      return b;
    };
    const path = '/' + encodeURIComponent(g.id);

    const link = row('Invite link');
    if(g.inviteToken){
      const input = document.createElement('input');
      input.type = 'text';
      input.readOnly = true;
      input.className = 'login-input';
      input.value = sgInviteUrl(g.inviteToken);
      input.addEventListener('focus', () => input.select());
      const copy = btn('Copy', async () => {
        try{ await navigator.clipboard.writeText(input.value); sgHint('Invite link copied.'); }
        catch(e){ input.focus(); input.select(); sgHint('Could not reach the clipboard - the link is selected, copy it by hand.', true); }
      }, 'local-build-load-btn');
      link.append(input, copy,
        btn('New link', () => { let ok = true; try{ ok = confirm('Make a new invite link? The old one stops working.'); } catch(e){ ok = true; } if(ok) sgDo('POST', path + '/invite', null, 'New invite link made - the old one no longer works.'); }),
        btn('Turn off', () => sgDo('DELETE', path + '/invite', null, 'Invite link turned off.')));
    } else {
      const state = document.createElement('span');
      state.className = 'sharing-group-access-state';
      state.textContent = 'Off - members are added by name only.';
      link.append(btn('Create invite link', () => sgDo('POST', path + '/invite', null, 'Invite link made - send it to the people you want in the group.'), 'local-build-load-btn'), state);
    }

    // The group's colour: its tab, its row on the leaderboard and its invite card.
    const COLORS = ['', '#ff5d5d', '#ff9f43', '#ffd24a', '#3ddc6f', '#2ec4b6', '#5ee7ff', '#4d8dff', '#9b6bff', '#e05cff', '#ff6fae', '#c9c9d4'];
    const cr = row('Colour');
    const sw = document.createElement('div');
    sw.className = 'sharing-group-swatches';
    COLORS.forEach(c => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'sharing-group-swatch' + ((g.color || '') === c ? ' active' : '') + (c ? '' : ' is-default');
      b.style.setProperty('--sw', c || 'var(--accent)');
      b.title = c ? c : 'Site colour';
      b.setAttribute('aria-label', c ? `Colour ${c}` : 'The site colour');
      b.addEventListener('click', () => sgDo('PUT', path + '/settings', { color: c || null }, 'Colour saved - the tab, the leaderboard row and the invite card use it.'));
      sw.appendChild(b);
    });
    cr.appendChild(sw);

    const share = row('Sharing');
    const label = document.createElement('label');
    label.className = 'sharing-group-switch';
    const box2 = document.createElement('input');
    box2.type = 'checkbox';
    box2.checked = g.membersCanShare;
    box2.addEventListener('change', () => sgDo('PUT', path + '/settings', { membersCanShare: box2.checked }, box2.checked ? 'Every member can share builds with the group.' : 'Only you share builds with the group now; members can still see and load them.'));
    label.append(box2, document.createTextNode(' Members can share their builds'));
    const shareState = document.createElement('span');
    shareState.className = 'sharing-group-access-state';
    shareState.textContent = g.membersCanShare ? '' : 'Off: only you share; builds members shared before stay until removed.';
    share.append(label, shareState);

    const board = row('Leaderboard');
    const bl = document.createElement('label');
    bl.className = 'sharing-group-switch';
    const bb = document.createElement('input');
    bb.type = 'checkbox';
    bb.checked = g.listed;
    bb.addEventListener('change', () => sgDo('PUT', path + '/settings', { listed: bb.checked }, bb.checked ? 'The group is on the group leaderboard.' : 'The group is off the group leaderboard.'));
    bl.append(bb, document.createTextNode(' Show this group on the group leaderboard'));
    const bs = document.createElement('span');
    bs.className = 'sharing-group-access-state';
    bs.textContent = g.listed ? 'Everyone logged in sees its name, owner, member and build counts there - never the builds.' : 'Off: only its members know it exists.';
    board.append(bl, bs);

    const joinRow = row('Joining');
    const jl = document.createElement('label');
    jl.className = 'sharing-group-switch';
    const jb = document.createElement('input');
    jb.type = 'checkbox';
    jb.checked = g.openJoin;
    jb.disabled = !g.listed;
    jb.addEventListener('change', () => sgDo('PUT', path + '/settings', { openJoin: jb.checked }, jb.checked ? 'Anyone logged in can now join this group from the leaderboard.' : 'Joining from the leaderboard is off.'));
    jl.append(jb, document.createTextNode(' Let people join from the leaderboard'));
    const js = document.createElement('span');
    js.className = 'sharing-group-access-state';
    js.textContent = !g.listed ? 'Needs the group on the leaderboard.' : g.openJoin ? (g.hasPassword ? 'On: a Join button on its row; the password below is asked for.' : 'On: a Join button on its row, no password - set one below to keep it to people you tell.') : 'Off: new members come by name or invite link only.';
    joinRow.append(jl, js);

    const pass = row('Password');
    const form = document.createElement('form');
    form.className = 'sharing-group-access-row';
    form.style.flex = '1 1 auto';
    const input = document.createElement('input');
    input.type = 'password';
    input.className = 'login-input';
    input.maxLength = 100;
    input.autocomplete = 'new-password';
    input.placeholder = g.hasPassword ? 'New password' : 'Password for joining by link or leaderboard (optional)';
    const set = document.createElement('button');
    set.type = 'submit';
    set.className = 'local-build-action-btn';
    set.textContent = g.hasPassword ? 'Change' : 'Set';
    form.append(input, set);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if(!input.value){ sgHint('Type a password first.', true); return; }
      sgDo('PUT', path + '/password', { password: input.value }, 'Password set - joining by the invite link asks for it.');
    });
    pass.appendChild(form);
    const state = document.createElement('span');
    state.className = 'sharing-group-access-state' + (g.hasPassword ? ' is-on' : '');
    state.textContent = g.hasPassword ? 'Password set' : 'No password';
    pass.appendChild(state);
    if(g.hasPassword) pass.appendChild(btn('Remove', () => sgDo('PUT', path + '/password', { password: '' }, 'Password removed.')));
    return box;
  }

  // ---- joining by an invite link (/g/<token> -> /?sg=<token>) ----
  // Logged out: the link waits (this browser remembers it) until the
  // visitor has logged in with Discord.
  const SG_PENDING_KEY = 'jb-sharing-invite';
  function sgTakeInviteToken(){
    let token = null;
    try{
      const url = new URL(window.location.href);
      token = url.searchParams.get('sg');
      if(token){ url.searchParams.delete('sg'); window.history.replaceState({}, '', url.toString()); }
    } catch(e){ /* no URL support */ }
    try{
      if(token && !sgLoggedIn){ localStorage.setItem(SG_PENDING_KEY, token); return { token, wait: true }; }
      if(!token && sgLoggedIn){ token = localStorage.getItem(SG_PENDING_KEY); }
      if(sgLoggedIn) localStorage.removeItem(SG_PENDING_KEY);
    } catch(e){ /* storage unavailable */ }
    return token && /^[A-Za-z0-9_-]{10,64}$/.test(token) ? { token, wait: !sgLoggedIn } : null;
  }
  function sgJoinWindow(build){
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay open';
    const modal = document.createElement('div');
    modal.className = 'modal sharing-join-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    const head = document.createElement('div');
    head.className = 'modal-header';
    const title = document.createElement('h3');
    title.className = 'modal-title';
    title.textContent = 'Sharing group invite';
    const x = document.createElement('button');
    x.className = 'modal-close';
    x.setAttribute('aria-label', 'Close');
    x.textContent = '✕';
    head.append(title, x);
    modal.appendChild(head);
    const close = () => overlay.remove();
    x.addEventListener('click', close);
    overlay.addEventListener('click', (e) => { if(e.target === overlay) close(); });
    build(modal, close);
    overlay.appendChild(modal);
    document.body.appendChild(overlay);
  }
  const sgEl = (tag, cls, text) => { const e = document.createElement(tag); if(cls) e.className = cls; if(text != null) e.textContent = text; return e; };
  async function sgOpenInvite(){
    const inv = sgTakeInviteToken();
    if(!inv) return;
    if(inv.wait){
      sgJoinWindow((modal, close) => {
        modal.appendChild(sgEl('p', 'sharing-join-meta', 'You were invited to a sharing group. Log in with Discord (the account menu, top right) and the invite opens again by itself.'));
        const row = sgEl('div', 'sharing-join-actions');
        const ok = sgEl('button', 'local-build-action-btn sharing-join-go', 'OK');
        ok.type = 'button';
        ok.addEventListener('click', close);
        row.appendChild(ok);
        modal.appendChild(row);
      });
      return;
    }
    let info;
    try{ info = await sgCall('GET', '/invite/' + encodeURIComponent(inv.token)); }
    catch(e){
      sgJoinWindow((modal, close) => {
        modal.appendChild(sgEl('p', 'sharing-join-meta', e.message || 'This invite link is no longer valid.'));
        const row = sgEl('div', 'sharing-join-actions');
        const ok = sgEl('button', 'local-build-action-btn', 'Close');
        ok.type = 'button';
        ok.addEventListener('click', close);
        row.appendChild(ok);
        modal.appendChild(row);
      });
      return;
    }
    if(info.alreadyMember){ sgShowGroups(); sgHint(`You are already in "${info.name}".`); return; }
    sgJoinDialog(info, `/invite/${encodeURIComponent(inv.token)}/join`, `${info.ownerName} invites you to this sharing group`);
  }
  function sgShowGroups(){
    const tabBtn = document.querySelector('.tab-btn[data-tab="builds"]');
    if(tabBtn) tabBtn.click();
    sgShowView('groups');
  }
  // The join window: info = { name, ownerName, members, needsPassword }.
  function sgJoinDialog(info, joinPath, lead){
    sgJoinWindow((modal, close) => {
      modal.appendChild(sgEl('p', 'sharing-join-name', info.name));
      modal.appendChild(sgEl('p', 'sharing-join-meta', `${lead} (${info.members} member${info.members === 1 ? '' : 's'}). Its members share Local Builds with each other: you will see what is shared there${info.canShare === false ? '.' : ' and can share yours.'}`));
      const form = sgEl('form');
      let input = null;
      if(info.needsPassword){
        input = sgEl('input', 'login-input');
        input.type = 'password';
        input.placeholder = 'Group password';
        input.maxLength = 100;
        input.autocomplete = 'off';
        form.appendChild(input);
      }
      const hint = sgEl('p', 'sharing-join-hint');
      hint.setAttribute('role', 'status');
      const row = sgEl('div', 'sharing-join-actions');
      const join = sgEl('button', 'local-build-action-btn sharing-join-go', 'Join');
      join.type = 'submit';
      const no = sgEl('button', 'local-build-action-btn', 'Not now');
      no.type = 'button';
      no.addEventListener('click', close);
      row.append(join, no);
      form.append(hint, row);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if(input && !input.value){ hint.textContent = 'Enter the group password.'; return; }
        join.disabled = true;
        try{
          const joined = await sgCall('POST', joinPath, { password: input ? input.value : '' });
          // (its tab opens)
          if(joined && joined.id){ sgActive = joined.id; try{ localStorage.setItem(SG_ACTIVE_KEY, joined.id); } catch(e){ /* no storage */ } sgRender(); }
          close();
          sgShowGroups();
          sgHint(`You joined "${info.name}".`);
        } catch(err){
          join.disabled = false;
          hint.textContent = err.message === 'Failed to fetch' ? 'Could not reach the server.' : err.message;
        }
      });
      modal.appendChild(form);
      if(input) setTimeout(() => input.focus(), 30);
    });
  }
  // Leaderboard -> Groups: Join on a row (13-best-builders.js).
  window.__joinSharingGroup = (g) => sgJoinDialog(
    { name: g.name, ownerName: g.ownerName, members: g.members, needsPassword: g.needsPassword },
    `/${encodeURIComponent(g.id)}/join`, `A sharing group owned by ${g.ownerName}`);

  function sgRender(){
    if(sgCountEl) sgCountEl.textContent = sgGroups.length ? String(sgGroups.length) : '';
    if(!sgListEl) return;
    sgListEl.replaceChildren();
    if(!sgGroups.length){
      const empty = document.createElement('div');
      empty.className = 'local-builds-empty';
      empty.innerHTML = '<p class="local-builds-empty-title">No sharing groups yet</p><p class="local-builds-empty-sub">Create one above and add the people you play with, or ask the owner of a group to add you.</p>';
      sgListEl.appendChild(empty);
      return;
    }
    // One tab a group (its colour, its build count); the open one is
    // remembered on this device.
    if(!sgGroups.some(g => g.id === sgActive)) sgActive = sgGroups[0].id;
    const tabs = document.createElement('div');
    tabs.className = 'sharing-group-tabs';
    tabs.setAttribute('role', 'tablist');
    sgGroups.forEach(g => {
      const t = document.createElement('button');
      t.type = 'button';
      t.className = 'sharing-group-tab' + (g.id === sgActive ? ' active' : '');
      t.setAttribute('role', 'tab');
      t.setAttribute('aria-selected', g.id === sgActive ? 'true' : 'false');
      if(g.color) t.style.setProperty('--sg-color', g.color);
      const dot = document.createElement('span'); dot.className = 'sharing-group-tab-dot';
      const nm = document.createElement('span'); nm.className = 'sharing-group-tab-name'; nm.textContent = g.name;
      const ct = document.createElement('span'); ct.className = 'sharing-group-tab-count'; ct.textContent = String(g.builds.length);
      t.append(dot, nm, ct);
      t.addEventListener('click', () => { sgActive = g.id; try{ localStorage.setItem(SG_ACTIVE_KEY, g.id); } catch(e){ /* no storage */ } sgRender(); });
      tabs.appendChild(t);
    });
    sgListEl.appendChild(tabs);
    sgGroups.filter(g => g.id === sgActive).forEach(g => {
      const box = document.createElement('section');
      box.className = 'sharing-group';
      if(g.color) box.style.setProperty('--sg-color', g.color);
      const head = document.createElement('div');
      head.className = 'sharing-group-head';
      const name = document.createElement('h3');
      name.className = 'sharing-group-name';
      name.textContent = g.name;
      const meta = document.createElement('span');
      meta.className = 'sharing-group-meta';
      meta.textContent = `${g.members.length} member${g.members.length === 1 ? '' : 's'} · ${g.builds.length} build${g.builds.length === 1 ? '' : 's'}${g.isOwner ? ' · you own it' : ''}${g.membersCanShare ? '' : ' · only the owner shares'}${g.listed ? (g.openJoin ? ' · open to join from the leaderboard' : '') : ' · not on the leaderboard'}${g.inviteOn ? (g.hasPassword ? ' · invite link on, with a password' : ' · invite link on') : ''}`;
      const actions = document.createElement('span');
      actions.className = 'local-builds-group-actions';
      const managing = sgOpen.has(g.id);
      actions.appendChild(sgButton(managing ? 'Done' : 'Members', '', () => { if(managing) sgOpen.delete(g.id); else sgOpen.add(g.id); sgRender(); }));
      if(g.isOwner){
        // (the same setting as the Leaderboard switch under Members)
        actions.appendChild(sgButton(g.listed ? 'Hide from leaderboard' : 'Show on leaderboard', '', () =>
          sgDo('PUT', '/' + encodeURIComponent(g.id) + '/settings', { listed: !g.listed }, g.listed ? `"${g.name}" is hidden from the group leaderboard.` : `"${g.name}" is on the group leaderboard.`)));
        actions.appendChild(sgButton('Rename', '', () => {
          let v = null;
          try{ v = prompt('Rename the group', g.name); } catch(e){ v = null; }
          if(v && v.trim() && v.trim() !== g.name) sgDo('PATCH', '/' + encodeURIComponent(g.id), { name: v.trim() });
        }));
        actions.appendChild(sgButton('Delete', 'is-danger', () => {
          let ok = true;
          try{ ok = confirm(`Delete the sharing group "${g.name}"? Its members lose access to what was shared; nobody's builds are deleted.`); } catch(e){ ok = true; }
          if(ok) sgDo('DELETE', '/' + encodeURIComponent(g.id)).then(() => { if(typeof renderLocalBuildsList === 'function') renderLocalBuildsList(false); });
        }));
      } else {
        actions.appendChild(sgButton('Leave', 'is-danger', () => {
          let ok = true;
          try{ ok = confirm(`Leave "${g.name}"? You stop seeing its builds and yours are no longer shared with it.`); } catch(e){ ok = true; }
          if(ok) sgDo('DELETE', `/${encodeURIComponent(g.id)}/members/me`).then(() => { if(typeof renderLocalBuildsList === 'function') renderLocalBuildsList(false); });
        }));
      }
      // The group's upvotes (Leaderboard -> Groups); ▲ gives or takes back the member's own.
      const vote = document.createElement('button');
      vote.type = 'button';
      vote.className = 'sharing-group-vote' + (g.voted ? ' is-voted' : '');
      vote.setAttribute('aria-pressed', g.voted ? 'true' : 'false');
      vote.title = g.voted ? 'Take your upvote back' : 'Upvote this group (it counts on the group leaderboard)';
      vote.textContent = `▲ ${g.upvotes}`;
      vote.addEventListener('click', () => sgDo('POST', `/${encodeURIComponent(g.id)}/vote`, { vote: !g.voted }));
      head.append(name, vote, meta, actions);
      box.appendChild(head);

      const members = document.createElement('div');
      members.className = 'sharing-group-members';
      g.members.forEach(m => {
        const chip = document.createElement('span');
        chip.className = 'sharing-member' + (m.isOwner ? ' is-owner' : '');
        chip.title = m.username ? '@' + m.username : m.discordId;
        chip.textContent = m.name + (m.isOwner ? ' · owner' : '');
        if(managing && g.isOwner && !m.isOwner){
          const x = document.createElement('button');
          x.type = 'button';
          x.className = 'sharing-member-remove';
          x.setAttribute('aria-label', `Remove ${m.name}`);
          x.textContent = '✕';
          x.addEventListener('click', () => sgDo('DELETE', `/${encodeURIComponent(g.id)}/members/${encodeURIComponent(m.discordId)}`, null, `${m.name} removed from ${g.name}.`));
          chip.appendChild(x);
        }
        members.appendChild(chip);
      });
      box.appendChild(members);
      if(managing && g.isOwner){
        const form = document.createElement('form');
        form.className = 'sharing-group-add';
        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'login-input';
        input.placeholder = 'Username or Discord ID';
        input.maxLength = 80;
        input.autocomplete = 'off';
        const add = document.createElement('button');
        add.type = 'submit';
        add.className = 'local-build-action-btn';
        add.textContent = 'Add member';
        form.append(input, add);
        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          const who = input.value.trim();
          if(!who) return;
          add.disabled = true;
          await sgDo('POST', `/${encodeURIComponent(g.id)}/members`, { user: who }, `${who} can now see and share builds in ${g.name}.`);
          add.disabled = false;
        });
        box.appendChild(form);
        const note = document.createElement('p');
        note.className = 'sharing-group-note';
        note.textContent = 'Only accounts that have logged in to Just Build with Discord can be added - or send them the invite link below.';
        box.appendChild(note);
        box.appendChild(sgAccessBox(g));
      } else if(managing){
        const note = document.createElement('p');
        note.className = 'sharing-group-note';
        note.textContent = 'Only the owner adds or removes members.';
        box.appendChild(note);
      }

      const list = document.createElement('div');
      list.className = 'local-builds-list sharing-group-builds';
      if(!g.builds.length){
        const none = document.createElement('p');
        none.className = 'local-builds-group-empty';
        none.textContent = g.canShare ? 'Nothing shared yet - use Share to Group on a build in My builds.' : 'Nothing shared yet - in this group only the owner shares builds.';
        list.appendChild(none);
      }
      // Search in the group's builds: name, description, mastery, who
      // shared it, its kits and effects.
      if(g.builds.length){
        const sr = document.createElement('div');
        sr.className = 'sharing-group-search';
        const si = document.createElement('input');
        si.type = 'search';
        si.className = 'items-search community-builds-search';
        si.placeholder = `Search ${g.builds.length} build${g.builds.length === 1 ? '' : 's'}: name, mastery, effect, who shared…`;
        si.value = sgQuery.get(g.id) || '';
        si.setAttribute('aria-label', `Search the builds of ${g.name}`);
        const none = document.createElement('p');
        none.className = 'local-builds-group-empty';
        none.textContent = 'No build in this group matches.';
        none.hidden = true;
        const apply = () => {
          const words = si.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
          sgQuery.set(g.id, si.value);
          let shown = 0;
          list.querySelectorAll('.sharing-build-card').forEach(card => {
            const ok = words.every(w => (card.dataset.search || '').includes(w));
            card.style.display = ok ? '' : 'none';
            if(ok) shown++;
          });
          none.hidden = shown > 0;
        };
        si.addEventListener('input', apply);
        sr.appendChild(si);
        box.appendChild(sr);
        g.builds.forEach(b => list.appendChild(sgBuildCard(g, b)));
        list.appendChild(none);
        box.appendChild(list);
        apply();
      } else box.appendChild(list);
      sgListEl.appendChild(box);
    });
  }

  sgOpenInvite();

  if(sgLoggedIn && sgViewsEl){
    sgViewsEl.hidden = false;
    document.querySelectorAll('#local-builds-views [data-lb-view]').forEach(b => b.addEventListener('click', () => sgShowView(b.dataset.lbView)));
    if(sgNewForm) sgNewForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = sgNameInput.value.trim();
      if(!name) return;
      const before = new Set(sgGroups.map(g => g.id));
      if(await sgDo('POST', '', { name }, `"${name}" created - add its members below.`)){
        sgNameInput.value = '';
        sgGroups.forEach(g => { if(!before.has(g.id)){ sgOpen.add(g.id); sgActive = g.id; } });
        sgRender();
      }
    });
    // The groups, once, so the cards in My builds can say where they are shared.
    sgDo('GET', '').then(() => { if(typeof renderLocalBuildsList === 'function') renderLocalBuildsList(false); });
    const buildsTab = document.querySelector('.tab-btn[data-tab="builds"]');
    if(buildsTab) buildsTab.addEventListener('click', sgRefresh);
  }
