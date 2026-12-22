  // ---- PROFILE MODAL ----
  // Opened from the person-icon button in the topbar. Used to live
  // inside Options -> Account before the closed-beta gate was disabled
  // (see server/index.js) - moved to its own modal, and now has to
  // handle being opened by a logged-out guest too (something that
  // couldn't happen before, when login was forced on the gate screen).

  const SESSION_PROFILE = window.__SESSION__ || { loggedIn: false };

  const profileOverlay = document.getElementById('profile-overlay');
  const profileAccountInfoRow = document.getElementById('account-info-row');
  const profileAccountAvatar = document.getElementById('account-avatar');
  const profileAccountUsername = document.getElementById('account-username');
  const profileLogoutBtn = document.getElementById('logout-btn');
  const profileDiscordLoginBtn = document.getElementById('account-discord-login-btn');
  const profileLoggedOutHint = document.getElementById('profile-logged-out-hint');
  const praiseBalanceRow = document.getElementById('praise-balance-row');
  const praiseBalanceValue = document.getElementById('praise-balance-value');
  const openShopBtnProfile = document.getElementById('open-shop-btn');
  const viewYourBuildsBtn = document.getElementById('view-your-builds-btn');

  // Nickname - editing your own display name, resolved everywhere else
  // in the app (Community Build cards, leaderboard, Builder Profile
  // modal title) as a fallback over the raw Discord username. Moved
  // here from the Builder Profile modal so editing your own info
  // doesn't require opening the leaderboard-style modal - see
  // 13-best-builders.js for where the resolved name is displayed.
  const profileNicknameSection = document.getElementById('profile-nickname-section');
  const profileDiscordUsernameHint = document.getElementById('profile-discord-username-hint');
  const profileNicknameInput = document.getElementById('profile-nickname-input');
  const profileNicknameCounter = document.getElementById('profile-nickname-counter');
  const profileNicknameSave = document.getElementById('profile-nickname-save');

  // Bio - shown read-only to everyone else via the Builder Profile
  // modal (modal-builder-profile.html).
  const profileBioSection = document.getElementById('profile-bio-section');
  const profileBioInput = document.getElementById('profile-bio-input');
  const profileBioCounter = document.getElementById('profile-bio-counter');
  const profileBioSave = document.getElementById('profile-bio-save');

  if(SESSION_PROFILE.loggedIn){
    if(profileAccountInfoRow) profileAccountInfoRow.style.display = '';
    if(profileLogoutBtn) profileLogoutBtn.style.display = '';
    if(profileDiscordLoginBtn) profileDiscordLoginBtn.style.display = 'none';
    if(profileLoggedOutHint) profileLoggedOutHint.style.display = 'none';
    if(praiseBalanceRow) praiseBalanceRow.style.display = '';
    if(openShopBtnProfile) openShopBtnProfile.style.display = '';
    if(viewYourBuildsBtn) viewYourBuildsBtn.style.display = '';
    if(profileNicknameSection) profileNicknameSection.style.display = '';
    if(profileBioSection) profileBioSection.style.display = '';
  } else {
    if(profileAccountInfoRow) profileAccountInfoRow.style.display = 'none';
    if(profileLogoutBtn) profileLogoutBtn.style.display = 'none';
    if(profileDiscordLoginBtn) profileDiscordLoginBtn.style.display = '';
    if(profileLoggedOutHint) profileLoggedOutHint.style.display = '';
    if(praiseBalanceRow) praiseBalanceRow.style.display = 'none';
    if(openShopBtnProfile) openShopBtnProfile.style.display = 'none';
    if(viewYourBuildsBtn) viewYourBuildsBtn.style.display = 'none';
    if(profileNicknameSection) profileNicknameSection.style.display = 'none';
    if(profileBioSection) profileBioSection.style.display = 'none';
  }

  function updateProfileNicknameCounter(){
    if(!profileNicknameCounter || !profileNicknameInput) return;
    profileNicknameCounter.textContent = `${profileNicknameInput.value.length} / 32`;
  }

  function updateProfileBioCounter(){
    if(!profileBioCounter || !profileBioInput) return;
    profileBioCounter.textContent = `${profileBioInput.value.length} / 200`;
  }

  if(SESSION_PROFILE.loggedIn){
    if(profileDiscordUsernameHint){
      profileDiscordUsernameHint.textContent = `Your Discord name: ${SESSION_PROFILE.username || 'Unknown'}`;
    }
    if(profileNicknameInput) profileNicknameInput.value = SESSION_PROFILE.displayName || '';
    updateProfileNicknameCounter();
    if(profileBioInput) profileBioInput.value = SESSION_PROFILE.profileDescription || '';
    updateProfileBioCounter();
  }

  if(profileNicknameInput) profileNicknameInput.addEventListener('input', updateProfileNicknameCounter);
  if(profileBioInput) profileBioInput.addEventListener('input', updateProfileBioCounter);

  if(profileNicknameSave){
    profileNicknameSave.addEventListener('click', async () => {
      if(!profileNicknameInput) return;
      const displayName = profileNicknameInput.value.trim();

      profileNicknameSave.disabled = true;
      const originalLabel = profileNicknameSave.textContent;
      profileNicknameSave.textContent = 'Saving…';

      try{
        const res = await fetch('/api/auth/me', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ displayName })
        });
        if(!res.ok){
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || `Request failed (${res.status})`);
        }
        const body = await res.json();
        profileNicknameInput.value = body.displayName || '';
        updateProfileNicknameCounter();
        if(window.__SESSION__) window.__SESSION__.displayName = body.displayName || '';
        // Account row here reflects the same resolved name; keep it
        // in sync without requiring a page reload.
        if(profileAccountUsername) profileAccountUsername.textContent = body.displayName || SESSION_PROFILE.username || 'Unknown';
        profileNicknameSave.textContent = 'Saved ✓';
        setTimeout(() => { profileNicknameSave.textContent = originalLabel; }, 1500);
      } catch(e){
        alert(e.message || "Couldn't save your nickname - please try again.");
        profileNicknameSave.textContent = originalLabel;
      } finally {
        profileNicknameSave.disabled = false;
      }
    });
  }

  if(profileBioSave){
    profileBioSave.addEventListener('click', async () => {
      if(!profileBioInput) return;
      const profileDescription = profileBioInput.value.trim();

      profileBioSave.disabled = true;
      const originalLabel = profileBioSave.textContent;
      profileBioSave.textContent = 'Saving…';

      try{
        const res = await fetch('/api/auth/me', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ profileDescription })
        });
        if(!res.ok){
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || `Request failed (${res.status})`);
        }
        const body = await res.json();
        profileBioInput.value = body.profileDescription || '';
        updateProfileBioCounter();
        if(window.__SESSION__) window.__SESSION__.profileDescription = body.profileDescription || '';
        profileBioSave.textContent = 'Saved ✓';
        setTimeout(() => { profileBioSave.textContent = originalLabel; }, 1500);
      } catch(e){
        alert(e.message || "Couldn't save your bio - please try again.");
        profileBioSave.textContent = originalLabel;
      } finally {
        profileBioSave.disabled = false;
      }
    });
  }

  // Opens the Builder Profile modal (modal-builder-profile.html) for
  // your own account - used by both the account row and the "View
  // your builds" button. Closes Profile first so only one modal is
  // ever showing at once (they used to stack, Profile still open
  // underneath this one).
  function openOwnBuilderProfile(){
    if(!SESSION_PROFILE.loggedIn || !SESSION_PROFILE.discordId) return;
    if(profileOverlay) profileOverlay.classList.remove('open');
    if(typeof window.openBuilderProfile === 'function'){
      window.openBuilderProfile(SESSION_PROFILE.discordId, SESSION_PROFILE.displayName || SESSION_PROFILE.username);
    }
  }

  if(profileAccountInfoRow){
    profileAccountInfoRow.addEventListener('click', openOwnBuilderProfile);
    profileAccountInfoRow.addEventListener('keydown', (e) => {
      if(e.key === 'Enter' || e.key === ' '){
        e.preventDefault();
        openOwnBuilderProfile();
      }
    });
  }
  if(viewYourBuildsBtn){
    viewYourBuildsBtn.addEventListener('click', openOwnBuilderProfile);
  }

  if(praiseBalanceValue) praiseBalanceValue.textContent = SESSION_PROFILE.praise || 0;

  // Weekly Trophies: the row only exists for players who have won one.
  const trophyBalanceRow = document.getElementById('trophy-balance-row');
  const trophyBalanceValue = document.getElementById('trophy-balance-value');
  const ownTrophies = SESSION_PROFILE.loggedIn ? window.renderTrophyPlaces(trophyBalanceValue, SESSION_PROFILE.trophyPlaces) : 0;
  if(trophyBalanceRow) trophyBalanceRow.style.display = ownTrophies >= 1 ? '' : 'none';

  // Shows the resolved name (nickname if the player set one via the
  // Builder Profile modal - see 13-best-builders.js - else their
  // Discord username), same fallback everywhere else in the app uses.
  if(profileAccountUsername) profileAccountUsername.textContent = SESSION_PROFILE.displayName || SESSION_PROFILE.username || 'Unknown';
  if(profileAccountAvatar && SESSION_PROFILE.avatar){
    profileAccountAvatar.src = SESSION_PROFILE.avatar;
    profileAccountAvatar.style.display = '';
  }

  if(profileLogoutBtn){
    profileLogoutBtn.addEventListener('click', async () => {
      try{ await fetch('/api/auth/logout', { method: 'POST' }); }
      catch(e){ /* best-effort - reload happens regardless */ }
      window.location.reload();
    });
  }

  // ---- MODAL OPEN/CLOSE ----
  const openProfileBtn = document.getElementById('open-profile');
  const profileCloseBtn = document.getElementById('profile-close');

  if(openProfileBtn && profileOverlay){
    openProfileBtn.addEventListener('click', () => profileOverlay.classList.add('open'));
  }
  if(profileCloseBtn && profileOverlay){
    profileCloseBtn.addEventListener('click', () => profileOverlay.classList.remove('open'));
  }
  if(profileOverlay){
    profileOverlay.addEventListener('click', (e) => {
      if(e.target === profileOverlay) profileOverlay.classList.remove('open');
    });
  }
  document.addEventListener('keydown', (e) => {
    if(e.key === 'Escape' && profileOverlay && profileOverlay.classList.contains('open')) profileOverlay.classList.remove('open');
  });
