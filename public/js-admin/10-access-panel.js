  // =========================================================
  // ADMIN PANEL - ACCESS CODES & USERS
  // =========================================================
  // Only ever rendered/wired for admins (the Admin Panel tab itself is
  // hidden for everyone else - see 07-database-page.js), but every
  // fetch here still goes through requireAdmin server-side too, since
  // hiding a tab is not the same as enforcing access.

  // Section nav: every [data-section] button shows #admin-section-<name>.
  const adminSectionBtns = document.querySelectorAll('.admin-section-tabs [data-section]');

  function showAdminSection(section){
    adminSectionBtns.forEach(btn => {
      const on = btn.dataset.section === section;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-current', on ? 'page' : 'false');
      const panel = document.getElementById('admin-section-' + btn.dataset.section);
      if(panel) panel.style.display = on ? '' : 'none';
    });
    // (Overview shows the traffic, the counts of the lists below and the app version)
    if(section === 'codes' || section === 'users' || section === 'overview') refreshAccessPanel();
    if(section === 'overview') refreshSiteVersionPanel();
    if(section === 'codes' || section === 'users') refreshGrantOptionTiers();
    if(section === 'formulas' || section === 'pools') refreshFormulasPanel();
    if(section === 'glossary') refreshAdminGlossaryPanel();
    if(section === 'site'){ refreshSiteVersionPanel(); refreshIntroStatsPanel(); }
    if(section === 'shop'){ refreshShopPricesPanel(); refreshShopCustomItemsPanel(); }
    if(section === 'spins'){ refreshSpinSettingsPanel(); refreshDailyRewardPanel(); }
  }

  adminSectionBtns.forEach(btn => btn.addEventListener('click', () => {
    showAdminSection(btn.dataset.section);
    // phones: keep the chosen section chip visible in the scrolling nav
    if(btn.parentElement && btn.parentElement.scrollWidth > btn.parentElement.clientWidth){
      btn.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
    }
  }));

  // Opening the Admin Panel tab loads whichever section is showing.
  const adminTabBtn = document.getElementById('database-tab-btn');
  if(adminTabBtn) adminTabBtn.addEventListener('click', () => {
    const on = document.querySelector('.admin-section-tabs [data-section].active');
    if(on) showAdminSection(on.dataset.section);
  });

  // Overview tiles: each jumps to its section and repeats a number that
  // section already keeps ([data-mirror] = the id it copies).
  document.querySelectorAll('[data-go-section]').forEach(tile => tile.addEventListener('click', () => {
    const btn = document.getElementById('admin-section-' + tile.dataset.goSection + '-btn');
    if(btn) btn.click();
  }));
  document.querySelectorAll('[data-mirror]').forEach(out => {
    const src = document.getElementById(out.dataset.mirror);
    if(!src) return;
    const copy = () => { out.textContent = (src.textContent || '').trim() || '-'; };
    new MutationObserver(copy).observe(src, { childList: true, characterData: true, subtree: true });
    copy();
  });

  // =========================================================
  // ADMIN PANEL - GLOSSARY TEXT EDITOR
  // =========================================================
  // Edits individual field text on EXISTING Glossary entries
  // (GLOSSARY_DATA in 08-glossary.js) via /api/glossary-overrides
  // never adds/removes entries, so the chapter list and per-chapter
  // entry count here always mirrors GLOSSARY_DATA exactly. Reuses
  // GLOSSARY_DATA / getGlossaryEntryKey / GLOSSARY_ENTRY_ID_FIELD from
  // 08-glossary.js (loads before this file - see views/app.ejs).

  const CHAPTER_DISPLAY_NAMES = {
    stats: '1. Core Stats, Ratings & Masteries',
    statuses: '2. Status Effects',
    legendary: '3. Legendary Effects',
    mythic: '4. Mythic Effects',
    arena: '5. Arena & Ranked',
    constants: '6. Constants'
  };

  const FIELD_DISPLAY_NAMES = {
    desc: 'Description', details: 'Details', item: 'Item Name',
    element: 'Element/Tag', summary: 'Summary', mechanics: 'Mechanics', combat: 'In combat',
    value: 'Value'
  };

  // Which fields are editable per chapter - kept in sync with
  // EDITABLE_FIELDS_BY_CHAPTER in server/routes/glossary.js (the
  // server independently enforces the same list; this one only
  // decides what inputs to draw).
  const GLOSSARY_EDITABLE_FIELDS = {
    stats: ['desc'],
    statuses: ['element', 'desc', 'details'],
    legendary: ['item', 'element', 'summary', 'mechanics', 'combat'],
    mythic: ['item', 'element', 'summary', 'mechanics', 'combat'],
    arena: ['desc'],
    constants: ['value']
  };

  const adminGlossaryListEl = document.getElementById('admin-glossary-list');
  const adminGlossaryHintEl = document.getElementById('admin-glossary-hint');
  const adminGlossaryResetAllBtn = document.getElementById('admin-glossary-reset-all');
  let adminGlossaryLoaded = false;

  function setAdminGlossaryHint(message, isError){
    if(!adminGlossaryHintEl) return;
    adminGlossaryHintEl.textContent = message;
    adminGlossaryHintEl.style.color = isError ? '#ff6b6b' : '';
  }

  async function refreshAdminGlossaryPanel(){
    if(!adminGlossaryListEl) return;
    // GLOSSARY_DATA already has any saved overrides merged onto it by
    // the time this can run (fetchGlossaryOverrides() in 08-glossary.js
    // runs on page load, well before an admin could open this tab)
    // so this list's textarea starting values are always the CURRENT
    // live text, not the original defaults.
    renderAdminGlossaryList();
    adminGlossaryLoaded = true;
  }

  const adminGlossarySearchEl = document.getElementById('admin-glossary-search');
  function applyAdminGlossaryFilter(){
    if(!adminGlossaryListEl) return;
    const q = (adminGlossarySearchEl ? adminGlossarySearchEl.value : '').trim().toLowerCase();
    adminGlossaryListEl.querySelectorAll(':scope > .db-row').forEach(chapterRow => {
      let visible = 0;
      chapterRow.querySelectorAll('.admin-glossary-entry').forEach(box => {
        const text = (box.querySelector('.admin-glossary-entry-heading').textContent + ' ' +
          Array.from(box.querySelectorAll('textarea')).map(t => t.value).join(' ')).toLowerCase();
        const show = !q || text.includes(q);
        box.style.display = show ? '' : 'none';
        if(show) visible++;
      });
      chapterRow.style.display = visible ? '' : 'none';
    });
  }
  if(adminGlossarySearchEl) adminGlossarySearchEl.addEventListener('input', applyAdminGlossaryFilter);

  function renderAdminGlossaryList(){
    adminGlossaryListEl.innerHTML = '';

    Object.keys(GLOSSARY_DATA).forEach(chapter => {
      if(!Array.isArray(GLOSSARY_DATA[chapter])) return; // non-entry data (e.g. tables)
      const chapterRow = document.createElement('div');
      chapterRow.className = 'db-row';

      const chapterHeader = document.createElement('div');
      chapterHeader.className = 'affix-pool-item-type-header';
      chapterHeader.textContent = CHAPTER_DISPLAY_NAMES[chapter] || chapter;
      chapterRow.appendChild(chapterHeader);

      const editableFields = GLOSSARY_EDITABLE_FIELDS[chapter] || [];
      const idField = GLOSSARY_ENTRY_ID_FIELD[chapter];

      GLOSSARY_DATA[chapter].forEach(entry => {
        const entryKey = getGlossaryEntryKey(chapter, entry);

        const entryBox = document.createElement('div');
        entryBox.className = 'admin-glossary-entry';

        const entryHeading = document.createElement('p');
        entryHeading.className = 'admin-glossary-entry-heading';
        entryHeading.textContent = entry[idField];
        entryBox.appendChild(entryHeading);

        const fieldInputs = {};

        editableFields.forEach(field => {
          const fieldLabel = document.createElement('label');
          fieldLabel.className = 'admin-glossary-field-label';
          fieldLabel.textContent = FIELD_DISPLAY_NAMES[field] || field;
          entryBox.appendChild(fieldLabel);

          const textarea = document.createElement('textarea');
          textarea.className = 'craft-effect-textarea admin-glossary-textarea';
          textarea.value = entry[field] || '';
          textarea.rows = (field === 'mechanics' || field === 'combat' || field === 'desc' || field === 'summary') ? 3 : 1;
          entryBox.appendChild(textarea);
          fieldInputs[field] = textarea;
        });

        const saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.className = 'affix-ratio-row-reset admin-glossary-save-btn';
        saveBtn.textContent = 'Save';
        saveBtn.addEventListener('click', () => {
          const fields = {};
          editableFields.forEach(field => { fields[field] = fieldInputs[field].value; });
          saveAdminGlossaryEntry(entryKey, chapter, entry, fields);
        });
        entryBox.appendChild(saveBtn);

        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'affix-ratio-row-reset admin-glossary-reset-btn';
        resetBtn.textContent = 'Reset';
        resetBtn.addEventListener('click', () => resetAdminGlossaryEntry(entryKey));
        entryBox.appendChild(resetBtn);

        chapterRow.appendChild(entryBox);
      });

      adminGlossaryListEl.appendChild(chapterRow);
    });
    applyAdminGlossaryFilter();
  }

  async function saveAdminGlossaryEntry(entryKey, chapter, entry, fields){
    setAdminGlossaryHint('Saving…');
    try{
      const res = await fetch('/api/glossary-overrides', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [entryKey]: fields })
      });
      if(!res.ok){
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || ('Save failed: ' + res.status));
      }
      // Mirror the save straight onto the in-memory GLOSSARY_DATA entry
      // so the Glossary tab shows the new text immediately without a
      // refresh - same object applyGlossaryOverrides() mutates on load.
      Object.keys(fields).forEach(field => { entry[field] = fields[field]; });
      if(typeof renderGlossary === 'function') renderGlossary();
      setAdminGlossaryHint('Saved.');
    } catch(e){
      console.error('Failed to save glossary entry.', e);
      setAdminGlossaryHint('Could not save - ' + e.message, true);
    }
  }

  async function resetAdminGlossaryEntry(entryKey){
    setAdminGlossaryHint('Resetting…');
    try{
      const res = await fetch('/api/glossary-overrides/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entryKey })
      });
      if(!res.ok){
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || ('Reset failed: ' + res.status));
      }
      // The server only forgets the override - it can't hand back the
      // original built-in text (it never stored a copy), so reloading
      // the page is the simplest reliable way to show the true default
      // again everywhere (this admin list AND the live Glossary tab).
      setAdminGlossaryHint('Reset - reloading to show the default text…');
      setTimeout(() => window.location.reload(), 600);
    } catch(e){
      console.error('Failed to reset glossary entry.', e);
      setAdminGlossaryHint('Could not reset - ' + e.message, true);
    }
  }

  if(adminGlossaryResetAllBtn){
    adminGlossaryResetAllBtn.addEventListener('click', async () => {
      if(!confirm('Reset ALL Glossary text back to its built-in defaults? This cannot be undone.')) return;
      setAdminGlossaryHint('Resetting all glossary text…');
      try{
        const res = await fetch('/api/glossary-overrides/reset', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({})
        });
        if(!res.ok){
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || ('Reset failed: ' + res.status));
        }
        setAdminGlossaryHint('Reset - reloading to show the default text…');
        setTimeout(() => window.location.reload(), 600);
      } catch(e){
        console.error('Failed to reset all glossary text.', e);
        setAdminGlossaryHint('Could not reset - ' + e.message, true);
      }
    });
  }

  // =========================================================
  // ADMIN PANEL - SITE SETTINGS (current game version)
  // =========================================================
  // Single field: the current game version, shown as a "Just Loot
  // <version>" tag on every Community Builds card (see
  // 12-community-builds.js). Backed by /api/site-settings.

  const siteVersionInput = document.getElementById('site-version-input');
  const siteVersionSaveBtn = document.getElementById('site-version-save-btn');
  const siteVersionHintDefault = 'Max 40 characters.';
  const siteVersionHintEl = document.getElementById('site-version-hint');
  let siteVersionLoaded = false;

  // Build Tag (e.g. "Season 2"): copied onto each build as it is saved
  // and shown after its PvP/PvE badge (server/lib/build-tag.js).
  // Loaded from the same /api/site-settings response as the version.
  const siteBuildTagInput = document.getElementById('site-build-tag-input');
  const siteBuildTagSaveBtn = document.getElementById('site-build-tag-save-btn');
  const siteBuildTagHintEl = document.getElementById('site-build-tag-hint');
  const siteBuildTagHintDefault = siteBuildTagHintEl ? siteBuildTagHintEl.textContent : '';

  // Two short tags (e.g. "Alpha", "V1.2.1a") shown after "Just Build"
  // in the footer disclaimer on every page (see views/partials/footer.html
  // and public/js/14-footer-banner.js). Loaded from the same
  // /api/site-settings response as the game version above.
  const footerTag1Input = document.getElementById('footer-tag1-input');
  const footerTag2Input = document.getElementById('footer-tag2-input');
  const footerTagsSaveBtn = document.getElementById('footer-tags-save-btn');
  const footerTagsHintDefault = 'Max 20 characters each.';
  const footerTagsHintEl = document.getElementById('footer-tags-hint');

  // Master switch for the closed-beta gate (see views/gate.ejs and
  // server/routes/auth.js). Also loaded from /api/site-settings.
  const requireInviteCodeCheckbox = document.getElementById('require-invite-code-checkbox');
  const requireInviteCodeHintDefault = 'Off (default): every new Discord account gets site access immediately. On: new accounts land on the closed-beta gate and must redeem an invite code, like before. Either way this never changes access someone already has.';
  const requireInviteCodeHintEl = document.getElementById('require-invite-code-hint');

  // Ambient Cyber Glitch burst timing (see scheduleCyberGlitchBursts
  // in 01-ui-core.js) - the random delay range, in ms, between each
  // ambient burst. Also loaded from the same /api/site-settings
  // response above.
  const cyberglitchMinMsInput = document.getElementById('cyberglitch-min-ms-input');
  const cyberglitchMaxMsInput = document.getElementById('cyberglitch-max-ms-input');
  const cyberglitchTimingSaveBtn = document.getElementById('cyberglitch-timing-save-btn');
  const cyberglitchTimingHintDefault = 'How often ambient background/panel glitches fire for players using the Cyber Glitch theme - a random delay between Min and Max (in milliseconds) after each one before the next. Defaults: 9000 / 23000. Only affects the ambient timer; clicking a panel always glitches it instantly. Min must be less than Max.';
  const cyberglitchTimingHintEl = document.getElementById('cyberglitch-timing-hint');

  // ---- App updates (PWA), server/lib/app-version.js ----
  const appVersionValueEl = document.getElementById('app-version-value');
  const appForceUpdateBtn = document.getElementById('app-force-update-btn');
  const appForceUpdateHint = document.getElementById('app-force-update-hint');
  function setAppForceHint(text, color){
    if(!appForceUpdateHint) return;
    appForceUpdateHint.textContent = text;
    appForceUpdateHint.style.color = color || '';
  }
  async function refreshAppVersion(){
    if(!appVersionValueEl) return;
    try{
      const res = await fetch('/api/site-settings/app-version');
      const data = await res.json().catch(() => ({}));
      if(res.ok) appVersionValueEl.textContent = data.version || '-';
    } catch(e){ /* stays as it was */ }
  }
  if(appForceUpdateBtn){
    appForceUpdateBtn.addEventListener('click', async () => {
      let proceed = true;
      try{ proceed = confirm('Force every installed app and open tab to reload into a new version?'); } catch(e){ proceed = true; }
      if(!proceed) return;
      appForceUpdateBtn.disabled = true;
      try{
        const res = await fetch('/api/site-settings/app-version/force', { method: 'POST' });
        const data = await res.json().catch(() => ({}));
        if(!res.ok) throw new Error(data.error || 'Request failed (' + res.status + ')');
        if(appVersionValueEl) appVersionValueEl.textContent = data.version;
        setAppForceHint('New version ' + data.version + '. Apps pick it up on their next start or return to the foreground (within 30 min when left open).', '#3ddc6f');
      } catch(e){
        setAppForceHint("Couldn't force an update - " + (e.message || 'unknown error'), '#ff6b6b');
      } finally {
        appForceUpdateBtn.disabled = false;
      }
    });
  }

  async function refreshSiteVersionPanel(){
    refreshAppVersion();
    if(siteVersionLoaded) return; // loaded once per page visit is enough - Save keeps it in sync after that
    try{
      const res = await fetch('/api/site-settings');
      if(!res.ok) throw new Error('Request failed (' + res.status + ')');
      const data = await res.json();
      siteVersionInput.value = data.version || '';
      if(siteBuildTagInput) siteBuildTagInput.value = data.buildTag || '';
      if(siteHuntNumberInput) siteHuntNumberInput.value = Number.isInteger(data.huntNumber) ? data.huntNumber : '';
      if(footerTag1Input) footerTag1Input.value = data.footerTag1 || '';
      if(footerTag2Input) footerTag2Input.value = data.footerTag2 || '';
      if(requireInviteCodeCheckbox) requireInviteCodeCheckbox.checked = !!data.requireInviteCode;
      if(cyberglitchMinMsInput) cyberglitchMinMsInput.value = Number.isFinite(data.cyberGlitchMinMs) ? data.cyberGlitchMinMs : 9000;
      if(cyberglitchMaxMsInput) cyberglitchMaxMsInput.value = Number.isFinite(data.cyberGlitchMaxMs) ? data.cyberGlitchMaxMs : 23000;
      siteVersionLoaded = true;
    } catch(e){
      if(siteVersionHintEl){
        siteVersionHintEl.textContent = "Couldn't load the current version - " + (e.message || 'unknown error');
        siteVersionHintEl.style.color = '#ff6b6b';
      }
    }
  }

  // Hunt number (a new Hunt every week): what a build saved with the
  // HUNT tag is numbered with. "Next Hunt" is +1 and save in one click.
  const siteHuntNumberInput = document.getElementById('site-hunt-number-input');
  const siteHuntNumberSaveBtn = document.getElementById('site-hunt-number-save-btn');
  const siteHuntNextBtn = document.getElementById('site-hunt-next-btn');
  const siteHuntNumberHintEl = document.getElementById('site-hunt-number-hint');
  const siteHuntNumberHintDefault = siteHuntNumberHintEl ? siteHuntNumberHintEl.textContent : '';
  async function saveHuntNumber(huntNumber){
    [siteHuntNumberSaveBtn, siteHuntNextBtn].forEach(b => { if(b) b.disabled = true; });
    try{
      const res = await fetch('/api/site-settings/hunt-number', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ huntNumber })
      });
      const body = await res.json().catch(() => ({}));
      if(!res.ok) throw new Error(body.error || ('Request failed (' + res.status + ')'));
      siteHuntNumberInput.value = body.huntNumber;
      siteHuntNumberHintEl.textContent = `Saved - new HUNT builds are HUNT ${body.huntNumber}.`;
      siteHuntNumberHintEl.style.color = '#3ddc6f';
    } catch(e){
      siteHuntNumberHintEl.textContent = "Couldn't save - " + (e.message || 'unknown error');
      siteHuntNumberHintEl.style.color = '#ff6b6b';
    } finally {
      [siteHuntNumberSaveBtn, siteHuntNextBtn].forEach(b => { if(b) b.disabled = false; });
      setTimeout(() => {
        siteHuntNumberHintEl.textContent = siteHuntNumberHintDefault;
        siteHuntNumberHintEl.style.color = '';
      }, 4000);
    }
  }
  if(siteHuntNumberSaveBtn && siteHuntNumberInput && siteHuntNumberHintEl){
    siteHuntNumberSaveBtn.addEventListener('click', () => saveHuntNumber(Number(siteHuntNumberInput.value)));
    if(siteHuntNextBtn) siteHuntNextBtn.addEventListener('click', () => saveHuntNumber((Number(siteHuntNumberInput.value) || 0) + 1));
  }

  if(siteBuildTagSaveBtn){
    siteBuildTagSaveBtn.addEventListener('click', async () => {
      const buildTag = (siteBuildTagInput.value || '').trim();
      siteBuildTagSaveBtn.disabled = true;
      try{
        const res = await fetch('/api/site-settings/build-tag', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ buildTag })
        });
        const body = await res.json().catch(() => ({}));
        if(!res.ok) throw new Error(body.error || ('Request failed (' + res.status + ')'));
        siteBuildTagInput.value = body.buildTag || '';
        if(siteBuildTagHintEl){
          siteBuildTagHintEl.textContent = 'Saved.';
          siteBuildTagHintEl.style.color = '#3ddc6f';
        }
      } catch(e){
        if(siteBuildTagHintEl){
          siteBuildTagHintEl.textContent = "Couldn't save - " + (e.message || 'unknown error');
          siteBuildTagHintEl.style.color = '#ff6b6b';
        }
      } finally {
        siteBuildTagSaveBtn.disabled = false;
        setTimeout(() => {
          if(siteBuildTagHintEl){
            siteBuildTagHintEl.textContent = siteBuildTagHintDefault;
            siteBuildTagHintEl.style.color = '';
          }
        }, 2500);
      }
    });
  }

  if(siteVersionSaveBtn){
    siteVersionSaveBtn.addEventListener('click', async () => {
      const version = (siteVersionInput.value || '').trim();
      siteVersionSaveBtn.disabled = true;
      siteVersionSaveBtn.textContent = 'Saving…';
      try{
        const res = await fetch('/api/site-settings/version', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ version })
        });
        if(!res.ok){
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || ('Request failed (' + res.status + ')'));
        }
        if(siteVersionHintEl){
          siteVersionHintEl.textContent = 'Saved.';
          siteVersionHintEl.style.color = '#3ddc6f';
        }
      } catch(e){
        if(siteVersionHintEl){
          siteVersionHintEl.textContent = "Couldn't save - " + (e.message || 'unknown error');
          siteVersionHintEl.style.color = '#ff6b6b';
        }
      } finally {
        siteVersionSaveBtn.disabled = false;
        siteVersionSaveBtn.textContent = 'Save Version';
        setTimeout(() => {
          if(siteVersionHintEl){
            siteVersionHintEl.textContent = siteVersionHintDefault;
            siteVersionHintEl.style.color = '';
          }
        }, 2500);
      }
    });
  }

  if(footerTagsSaveBtn){
    footerTagsSaveBtn.addEventListener('click', async () => {
      const footerTag1 = (footerTag1Input.value || '').trim();
      const footerTag2 = (footerTag2Input.value || '').trim();
      footerTagsSaveBtn.disabled = true;
      footerTagsSaveBtn.textContent = 'Saving…';
      try{
        const res = await fetch('/api/site-settings/footer-tags', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ footerTag1, footerTag2 })
        });
        if(!res.ok){
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || ('Request failed (' + res.status + ')'));
        }
        if(footerTagsHintEl){
          footerTagsHintEl.textContent = 'Saved.';
          footerTagsHintEl.style.color = '#3ddc6f';
        }
      } catch(e){
        if(footerTagsHintEl){
          footerTagsHintEl.textContent = "Couldn't save - " + (e.message || 'unknown error');
          footerTagsHintEl.style.color = '#ff6b6b';
        }
      } finally {
        footerTagsSaveBtn.disabled = false;
        footerTagsSaveBtn.textContent = 'Save Tags';
        setTimeout(() => {
          if(footerTagsHintEl){
            footerTagsHintEl.textContent = footerTagsHintDefault;
            footerTagsHintEl.style.color = '';
          }
        }, 2500);
      }
    });
  }

  if(cyberglitchTimingSaveBtn){
    cyberglitchTimingSaveBtn.addEventListener('click', async () => {
      const minMs = Number((cyberglitchMinMsInput.value || '').trim());
      const maxMs = Number((cyberglitchMaxMsInput.value || '').trim());

      if(!Number.isFinite(minMs) || !Number.isFinite(maxMs)){
        if(cyberglitchTimingHintEl){
          cyberglitchTimingHintEl.textContent = 'Min and Max must both be numbers.';
          cyberglitchTimingHintEl.style.color = '#ff6b6b';
        }
        return;
      }
      if(minMs >= maxMs){
        if(cyberglitchTimingHintEl){
          cyberglitchTimingHintEl.textContent = 'Min must be less than Max.';
          cyberglitchTimingHintEl.style.color = '#ff6b6b';
        }
        return;
      }

      cyberglitchTimingSaveBtn.disabled = true;
      cyberglitchTimingSaveBtn.textContent = 'Saving…';
      try{
        const res = await fetch('/api/site-settings/cyberglitch-timing', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ minMs, maxMs })
        });
        if(!res.ok){
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || ('Request failed (' + res.status + ')'));
        }
        if(cyberglitchTimingHintEl){
          cyberglitchTimingHintEl.textContent = 'Saved.';
          cyberglitchTimingHintEl.style.color = '#3ddc6f';
        }
      } catch(e){
        if(cyberglitchTimingHintEl){
          cyberglitchTimingHintEl.textContent = "Couldn't save - " + (e.message || 'unknown error');
          cyberglitchTimingHintEl.style.color = '#ff6b6b';
        }
      } finally {
        cyberglitchTimingSaveBtn.disabled = false;
        cyberglitchTimingSaveBtn.textContent = 'Save Timing';
        setTimeout(() => {
          if(cyberglitchTimingHintEl){
            cyberglitchTimingHintEl.textContent = cyberglitchTimingHintDefault;
            cyberglitchTimingHintEl.style.color = '';
          }
        }, 3500);
      }
    });
  }

  // ---- Praise Shop prices (server/routes/shop.js) ----
  // Kept in this same file/section since it's just another Site-tab
  // sub-panel, wired the same way (load once when the Site section is
  // first shown, Save button PUTs the whole set back). Labels/keys
  // hardcoded here to match server/lib/cosmetics.js's COSMETICS
  // registry - small, stable, fine to duplicate rather than ship a
  // shared-constants file for one array.
  const SHOP_COSMETICS = [
    { key: 'matrixcore',    label: 'Matrix Core' },
    { key: 'neonsakura',    label: 'Neon Sakura' },
    { key: 'interstellar',  label: 'Interstellar' },
    { key: 'bloodknight',   label: 'Blood Knight' },
    { key: 'arcanecosmos',  label: 'Arcane Cosmos' },
    { key: 'ancientwilds',  label: 'Ancient Wilds' },
    { key: 'cyberglitch',   label: 'Cyber Glitch' },
    { key: 'blazingembers', label: 'Blazing Embers' },
    { key: 'etchedrunes',   label: 'Etched Runes' },
    { key: 'stormcaller',   label: 'Stormcaller' },
    { key: 'midashoard',    label: 'Midas Hoard' },
    { key: 'holofoil',      label: 'Holo Foil' },
    { key: 'glacialshatter', label: 'Glacial Shatter' },
    { key: 'abyssaltide', label: 'Abyssal Tide' },
    { key: 'solareclipse', label: 'Solar Eclipse' },
    { key: 'phantomveil', label: 'Phantom Veil' },
    { key: 'clockwork', label: 'Clockwork' },
    { key: 'toxichazard', label: 'Toxic Hazard' },
    { key: 'sourcecode', label: 'Source Code' },
    { key: 'inkbrush', label: 'Ink and Brush' },
    { key: 'ironsentinel', label: 'Iron Sentinel' },
    { key: 'borealis', label: 'Aurora Borealis' },
    { key: 'lanternfest', label: 'Lantern Festival' },
    { key: 'openingnight', label: 'Opening Night' },
    { key: 'origami', label: 'Origami' },
    { key: 'sugarrush', label: 'Sugar Rush' },
    { key: 'vinyllounge', label: 'Vinyl Lounge' },
    { key: 'chalkboard', label: 'Chalkboard' },
    { key: 'blueprint', label: 'Blueprint' },
    { key: 'dune', label: 'Dune' },
    { key: 'seraphim', label: 'Seraphim' },
    { key: 'zodiac', label: 'Zodiac' },
    { key: 'eventhorizon', label: 'Event Horizon' },
    { key: 'tsukuyomi', label: 'Tsukuyomi' },
    { key: 'terrazzo', label: 'Terrazzo' },
    { key: 'outrun', label: 'Outrun' },
    { key: 'pharaoh', label: 'Pharaoh' },
    { key: 'overseer', label: 'Overseer' },
    { key: 'prismaticvoid', label: 'Prismatic Void' },
    { key: 'koipond', label: 'Koi Pond' },
    { key: 'fireflymeadow', label: 'Firefly Meadow' },
    { key: 'butterflygarden', label: 'Butterfly Garden' },
    { key: 'forestspirits', label: 'Forest Spirits' },
    { key: 'cozycats', label: 'Cozy Cats' },
    { key: 'winterbirds', label: 'Winter Birds' },
    { key: 'murmuration', label: 'Starling Murmuration' },
    { key: 'glowingtide', label: 'Glowing Tide' }
  ];
  const shopPriceAdminGrid = document.getElementById('shop-price-admin-grid');
  const shopPricesSaveBtn = document.getElementById('shop-prices-save-btn');
  const shopPricesHintEl = document.getElementById('shop-prices-hint');
  let shopPricesLoaded = false;

  function shopPriceInputId(key){ return `shop-price-input-${key}`; }

  // One input row per pack, built once and moved between tier groups,
  // so a regroup (after Spins -> Save) keeps what was typed.
  const shopPriceRows = new Map();
  function shopPriceRow(c){
    if(!shopPriceRows.has(c.key)){
      const row = document.createElement('div');
      row.className = 'shop-price-admin-row';
      row.innerHTML = `
        <label for="${shopPriceInputId(c.key)}">${c.label}</label>
        <input type="number" min="1" max="100000" step="1" class="login-input" id="${shopPriceInputId(c.key)}" placeholder="Not for sale">`;
      shopPriceRows.set(c.key, row);
    }
    return shopPriceRows.get(c.key);
  }

  // Groups the price inputs by spin tier (Admin -> Site -> Spins), the
  // same way the Shop lists them. Without tiers: one flat grid. A pack
  // in the code-only tier is never for sale, so its price is locked.
  function renderShopPriceGroups(tiers, packTiers){
    if(!shopPriceAdminGrid) return;
    const groups = (tiers || []).map(t => ({ tier: t, packs: SHOP_COSMETICS.filter(c => packTiers[c.key] === t.key) }));
    const placed = new Set(groups.flatMap(g => g.packs.map(c => c.key)));
    const rest = SHOP_COSMETICS.filter(c => !placed.has(c.key));
    if(rest.length) groups.push({ tier: { key: '', label: groups.length ? 'No tier' : '', color: 'var(--text-dim)' }, packs: rest });
    shopPriceAdminGrid.className = 'shop-price-tier-groups';
    shopPriceAdminGrid.replaceChildren(...groups.filter(g => g.packs.length).map(g => {
      const section = document.createElement('section');
      section.className = 'shop-price-tier' + (g.tier.codeOnly ? ' shop-price-tier-code' : '');
      section.style.setProperty('--tier-color', g.tier.color || 'var(--text-dim)');
      if(g.tier.label){
        section.innerHTML = `<header class="shop-price-tier-head">
          <span class="spin-tier-name">${escapeHtml(g.tier.label)}</span>
          <span class="shop-price-tier-count">${g.packs.length}</span>
          ${g.tier.codeOnly ? '<span class="spin-tier-code-tag">Code only - not for sale</span>' : ''}
        </header>`;
      }
      const grid = document.createElement('div');
      grid.className = 'shop-price-admin-grid';
      g.packs.forEach(c => {
        const row = shopPriceRow(c);
        const input = row.querySelector('input');
        input.disabled = !!g.tier.codeOnly;
        input.placeholder = g.tier.codeOnly ? 'Code only' : 'Not for sale';
        grid.appendChild(row);
      });
      section.appendChild(grid);
      return section;
    }));
  }

  async function regroupShopPrices(){
    try{
      const res = await fetch('/api/spins/settings');
      if(!res.ok) throw new Error('Request failed (' + res.status + ')');
      const data = await res.json();
      renderShopPriceGroups(Array.isArray(data.tiers) ? data.tiers : [], data.packTiers || {});
    } catch(e){
      renderShopPriceGroups([], {});
    }
  }

  async function refreshShopPricesPanel(){
    if(shopPricesLoaded || !shopPriceAdminGrid) return;
    renderShopPriceGroups([], {});
    regroupShopPrices();

    try{
      const res = await fetch('/api/shop/prices');
      if(!res.ok) throw new Error('Request failed (' + res.status + ')');
      const data = await res.json();
      const prices = data.prices || {};
      SHOP_COSMETICS.forEach(c => {
        const input = document.getElementById(shopPriceInputId(c.key));
        if(input && Number.isInteger(prices[c.key])) input.value = prices[c.key];
      });
      shopPricesLoaded = true;
    } catch(e){
      if(shopPricesHintEl){
        shopPricesHintEl.textContent = "Couldn't load current prices - " + (e.message || 'unknown error');
        shopPricesHintEl.style.color = '#ff6b6b';
      }
    }
  }

  if(shopPricesSaveBtn){
    shopPricesSaveBtn.addEventListener('click', async () => {
      const prices = {};
      SHOP_COSMETICS.forEach(c => {
        const input = document.getElementById(shopPriceInputId(c.key));
        const raw = input ? input.value.trim() : '';
        prices[c.key] = raw === '' ? null : Number(raw);
      });

      shopPricesSaveBtn.disabled = true;
      shopPricesSaveBtn.textContent = 'Saving…';
      try{
        const res = await fetch('/api/shop/prices', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prices })
        });
        const body = await res.json().catch(() => ({}));
        if(!res.ok) throw new Error(body.error || ('Request failed (' + res.status + ')'));
        if(shopPricesHintEl){
          shopPricesHintEl.textContent = 'Saved.';
          shopPricesHintEl.style.color = '#3ddc6f';
        }
      } catch(e){
        if(shopPricesHintEl){
          shopPricesHintEl.textContent = "Couldn't save - " + (e.message || 'unknown error');
          shopPricesHintEl.style.color = '#ff6b6b';
        }
      } finally {
        shopPricesSaveBtn.disabled = false;
        shopPricesSaveBtn.textContent = 'Save Prices';
        setTimeout(() => {
          if(shopPricesHintEl){
            shopPricesHintEl.textContent = '';
            shopPricesHintEl.style.color = '';
          }
        }, 2500);
      }
    });
  }

  // ---- Praise Shop - custom (admin-defined) items ----
  const shopCustomItemsAdminList = document.getElementById('shop-custom-items-admin-list');
  const shopItemNewNameInput = document.getElementById('shop-item-new-name');
  const shopItemNewDescriptionInput = document.getElementById('shop-item-new-description');
  const shopItemNewPriceInput = document.getElementById('shop-item-new-price');
  const shopItemAddBtn = document.getElementById('shop-item-add-btn');
  const shopItemAddHintEl = document.getElementById('shop-item-add-hint');
  let shopCustomItemsLoaded = false;

  // See escapeHtmlShop in 22-shop.js: a thin alias over the shared one.
  function escapeHtmlAdminShop(s){ return escapeHtml(s); }

  function setShopItemAddHint(message, ok){
    if(!shopItemAddHintEl) return;
    shopItemAddHintEl.textContent = message || '';
    shopItemAddHintEl.style.color = ok ? '#3ddc6f' : '#ff6b6b';
  }

  function renderShopCustomItemsAdmin(items){
    if(!shopCustomItemsAdminList) return;
    if(!items.length){
      shopCustomItemsAdminList.innerHTML = '<p class="db-hint">No custom items yet.</p>';
      return;
    }
    shopCustomItemsAdminList.innerHTML = items.map(item => {
      const name = escapeHtmlAdminShop(item.name);
      const meta = item.description
        ? `${escapeHtmlAdminShop(item.description)} - ${item.price} Praise`
        : `${item.price} Praise`;
      return `<div class="shop-custom-item-admin-row" data-item-id="${item.id}">
        <div class="shop-custom-item-admin-info">
          <span class="shop-custom-item-admin-name">${name}</span>
          <span class="shop-custom-item-admin-meta">${meta}</span>
        </div>
        <label class="shop-custom-item-limit" title="How many one player can buy. Blank = no limit.">Limit
          <input type="number" class="login-input" min="1" max="1000" step="1" placeholder="None" data-item-limit="${item.id}" value="${Number.isInteger(item.limit) ? item.limit : ''}">
        </label>
        <label><input type="checkbox" data-item-active="${item.id}" ${item.active ? 'checked' : ''}> Active</label>
        <button type="button" class="shop-custom-item-delete-btn" data-item-delete="${item.id}">Delete</button>
      </div>`;
    }).join('');
  }

  async function refreshShopCustomItemsPanel(force){
    if(shopCustomItemsLoaded && !force) return;
    try{
      const res = await fetch('/api/shop/items');
      if(!res.ok) throw new Error('Request failed (' + res.status + ')');
      const data = await res.json();
      renderShopCustomItemsAdmin(data.items || []);
      shopCustomItemsLoaded = true;
    } catch(e){
      if(shopCustomItemsAdminList){
        shopCustomItemsAdminList.innerHTML = `<p class="db-hint" style="color:#ff6b6b;">Couldn't load items - ${escapeHtmlAdminShop(e.message || 'unknown error')}</p>`;
      }
    }
  }

  if(shopItemAddBtn){
    shopItemAddBtn.addEventListener('click', async () => {
      const name = (shopItemNewNameInput && shopItemNewNameInput.value || '').trim();
      const description = (shopItemNewDescriptionInput && shopItemNewDescriptionInput.value || '').trim();
      const price = Number(shopItemNewPriceInput && shopItemNewPriceInput.value);
      const limitInput = document.getElementById('shop-item-new-limit');
      const limitRaw = limitInput ? limitInput.value.trim() : '';
      const limit = limitRaw === '' ? null : Number(limitRaw);
      if(limit !== null && (!Number.isInteger(limit) || limit < 1)){ setShopItemAddHint('Limit: a whole number from 1, or blank.', false); return; }
      if(!name){ setShopItemAddHint('Item name is required.', false); return; }
      if(!Number.isInteger(price) || price <= 0){ setShopItemAddHint('Enter a valid price.', false); return; }

      shopItemAddBtn.disabled = true;
      try{
        const res = await fetch('/api/shop/items', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, description, price, limit })
        });
        const body = await res.json().catch(() => ({}));
        if(!res.ok) throw new Error(body.error || ('Request failed (' + res.status + ')'));
        if(shopItemNewNameInput) shopItemNewNameInput.value = '';
        if(shopItemNewDescriptionInput) shopItemNewDescriptionInput.value = '';
        if(shopItemNewPriceInput) shopItemNewPriceInput.value = '';
        if(limitInput) limitInput.value = '';
        setShopItemAddHint('Added.', true);
        refreshShopCustomItemsPanel(true);
      } catch(e){
        setShopItemAddHint(e.message || 'Could not add the item.', false);
      } finally {
        shopItemAddBtn.disabled = false;
      }
    });
  }

  if(shopCustomItemsAdminList){
    shopCustomItemsAdminList.addEventListener('change', async (e) => {
      const limitEl = e.target.closest('[data-item-limit]');
      if(limitEl){
        const raw = limitEl.value.trim();
        limitEl.disabled = true;
        try{
          const res = await fetch(`/api/shop/items/${limitEl.getAttribute('data-item-limit')}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ limit: raw === '' ? null : Number(raw) })
          });
          const body = await res.json().catch(() => ({}));
          if(!res.ok) throw new Error(body.error || ('Request failed (' + res.status + ')'));
          limitEl.value = Number.isInteger(body.item && body.item.limit) ? body.item.limit : '';
          setShopItemAddHint('Limit saved.', true);
        } catch(err){
          setShopItemAddHint(err.message || 'Could not update the item.', false);
          refreshShopCustomItemsPanel(true);
        } finally {
          limitEl.disabled = false;
        }
        return;
      }
      const checkbox = e.target.closest('[data-item-active]');
      if(!checkbox) return;
      const itemId = checkbox.getAttribute('data-item-active');
      checkbox.disabled = true;
      try{
        const res = await fetch(`/api/shop/items/${itemId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ active: checkbox.checked })
        });
        if(!res.ok){
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || ('Request failed (' + res.status + ')'));
        }
      } catch(e){
        checkbox.checked = !checkbox.checked; // revert on failure
        setShopItemAddHint(e.message || 'Could not update the item.', false);
      } finally {
        checkbox.disabled = false;
      }
    });

    shopCustomItemsAdminList.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-item-delete]');
      if(!btn) return;
      if(!window.confirm('Delete this item?')) return;
      const itemId = btn.getAttribute('data-item-delete');
      btn.disabled = true;
      try{
        const res = await fetch(`/api/shop/items/${itemId}`, { method: 'DELETE' });
        if(!res.ok){
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || ('Request failed (' + res.status + ')'));
        }
        refreshShopCustomItemsPanel(true);
      } catch(e){
        btn.disabled = false;
        setShopItemAddHint(e.message || 'Could not delete the item.', false);
      }
    });
  }

  // ---- Buy me a coffee (server/lib/bmc.js) ----
  // On/off and the page name; the API token stays in BMC_ACCESS_TOKEN.
  const bmcCheckbox = document.getElementById('bmc-checkbox');
  const bmcUserInput = document.getElementById('bmc-username-input');
  const bmcSaveBtn = document.getElementById('bmc-save-btn');
  const bmcGoalInput = document.getElementById('bmc-goal-input');
  const bmcBaseInput = document.getElementById('bmc-base-input');
  const bmcMonthlyCheckbox = document.getElementById('bmc-monthly-checkbox');
  const bmcNoteInput = document.getElementById('bmc-note-input');
  const bmcHintEl = document.getElementById('bmc-hint');
  function bmcStatus(d){
    if(!bmcHintEl || !d) return;
    const parts = [];
    if(d.error) parts.push('Total: ' + d.error);
    else if(d.amount != null) parts.push(`Total${d.monthly && d.month ? ' for ' + d.month : ''} ${d.amount} ${d.currency || 'USD'} (${d.payments || 0} payments, ${d.supporters || 0} supporters${d.source === 'api' ? ', from the API' : ''}).`);
    if(!d.tokenSet){
      parts.push(d.webhookSecretSet ? 'Webhook: ready at /api/bmc/webhook.' : 'Webhook: set BMC_WEBHOOK_SECRET on the server first - payments are not counted without it.');
      const w = d.lastWebhook;
      parts.push(w ? `Last webhook: ${w.type} at ${new Date(w.at).toLocaleString()}${w.counted ? (w.refund ? ' (refund)' : ` (+${w.amount} ${w.currency || ''})`) : ' (not a payment, ignored)'}.` : 'No webhook received since the server started.');
    }
    bmcHintEl.textContent = parts.join(' ');
    bmcHintEl.style.color = d.error ? '#ff6b6b' : '';
  }
  async function saveBmc(){
    const enabled = bmcCheckbox.checked;
    bmcCheckbox.disabled = true;
    if(bmcSaveBtn) bmcSaveBtn.disabled = true;
    try{
      const res = await fetch('/api/site-settings/bmc', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled, username: bmcUserInput.value.trim(), goal: bmcGoalInput && bmcGoalInput.value !== '' ? Number(bmcGoalInput.value) : null, baseAmount: bmcBaseInput && bmcBaseInput.value !== '' ? Number(bmcBaseInput.value) : null, monthly: !!(bmcMonthlyCheckbox && bmcMonthlyCheckbox.checked), note: bmcNoteInput ? bmcNoteInput.value.trim() : '' })
      });
      const body = await res.json().catch(() => ({}));
      if(!res.ok) throw new Error(body.error || ('Request failed (' + res.status + ')'));
      bmcUserInput.value = body.username || '';
      if(bmcGoalInput) bmcGoalInput.value = body.goal || '';
      if(bmcBaseInput) bmcBaseInput.value = body.baseAmount || '';
      if(bmcMonthlyCheckbox) bmcMonthlyCheckbox.checked = !!body.monthly;
      if(bmcNoteInput) bmcNoteInput.value = body.note || '';
      bmcStatus(body);
      if(window.__refreshBmc) window.__refreshBmc();
    } catch(e){
      bmcCheckbox.checked = bmcCheckbox.dataset.saved === 'true';
      if(bmcHintEl){
        bmcHintEl.textContent = "Couldn't save - " + (e.message || 'unknown error');
        bmcHintEl.style.color = '#ff6b6b';
      }
      return;
    } finally {
      bmcCheckbox.disabled = false;
      if(bmcSaveBtn) bmcSaveBtn.disabled = false;
    }
    bmcCheckbox.dataset.saved = String(enabled);
  }
  if(bmcCheckbox && bmcUserInput){
    fetch('/api/site-settings/bmc').then(r => r.ok ? r.json() : null).then(d => {
      if(!d) return;
      bmcCheckbox.checked = !!d.enabled;
      bmcCheckbox.dataset.saved = String(!!d.enabled);
      bmcUserInput.value = d.username || '';
      if(bmcGoalInput) bmcGoalInput.value = d.goal || '';
      if(bmcBaseInput) bmcBaseInput.value = d.baseAmount || '';
      if(bmcMonthlyCheckbox) bmcMonthlyCheckbox.checked = !!d.monthly;
      if(bmcNoteInput) bmcNoteInput.value = d.note || '';
      bmcStatus(d);
    }).catch(() => {});
    bmcCheckbox.addEventListener('change', saveBmc);
    if(bmcMonthlyCheckbox) bmcMonthlyCheckbox.addEventListener('change', saveBmc);
    if(bmcSaveBtn) bmcSaveBtn.addEventListener('click', saveBmc);
  }

  // ---- Maintenance mode (server/lib/maintenance.js) ----
  const maintenanceCheckbox = document.getElementById('maintenance-checkbox');
  const maintenanceHintEl = document.getElementById('maintenance-hint');
  const maintenanceHintDefault = maintenanceHintEl ? maintenanceHintEl.textContent : '';
  if(maintenanceCheckbox){
    fetch('/api/site-settings/maintenance').then(r => r.ok ? r.json() : null)
      .then(d => { if(d) maintenanceCheckbox.checked = !!d.maintenance; }).catch(() => {});
    maintenanceCheckbox.addEventListener('change', async () => {
      const on = maintenanceCheckbox.checked;
      if(on && !confirm('Turn maintenance mode ON? Everyone except admins will see "Just Build is currently Offline".')){
        maintenanceCheckbox.checked = false;
        return;
      }
      maintenanceCheckbox.disabled = true;
      try{
        const res = await fetch('/api/site-settings/maintenance', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ maintenance: on })
        });
        if(!res.ok){
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || ('Request failed (' + res.status + ')'));
        }
        if(maintenanceHintEl){
          maintenanceHintEl.textContent = on ? 'Maintenance is ON - only admins can use the site.' : 'Maintenance is OFF - the site is open again.';
          maintenanceHintEl.style.color = on ? '#ff9a3c' : '#3ddc6f';
        }
      } catch(e){
        maintenanceCheckbox.checked = !on;
        if(maintenanceHintEl){
          maintenanceHintEl.textContent = "Couldn't save - " + (e.message || 'unknown error');
          maintenanceHintEl.style.color = '#ff6b6b';
        }
      } finally {
        maintenanceCheckbox.disabled = false;
        setTimeout(() => {
          if(maintenanceHintEl){ maintenanceHintEl.textContent = maintenanceHintDefault; maintenanceHintEl.style.color = ''; }
        }, 3500);
      }
    });
  }

  if(requireInviteCodeCheckbox){
    requireInviteCodeCheckbox.addEventListener('change', async () => {
      const requireInviteCode = requireInviteCodeCheckbox.checked;
      requireInviteCodeCheckbox.disabled = true;
      try{
        const res = await fetch('/api/site-settings/require-invite-code', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ requireInviteCode })
        });
        if(!res.ok){
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || ('Request failed (' + res.status + ')'));
        }
        if(requireInviteCodeHintEl){
          requireInviteCodeHintEl.textContent = 'Saved.';
          requireInviteCodeHintEl.style.color = '#3ddc6f';
        }
      } catch(e){
        // Roll the checkbox back to its previous state on failure so
        // the UI doesn't claim a setting that didn't actually save.
        requireInviteCodeCheckbox.checked = !requireInviteCode;
        if(requireInviteCodeHintEl){
          requireInviteCodeHintEl.textContent = "Couldn't save - " + (e.message || 'unknown error');
          requireInviteCodeHintEl.style.color = '#ff6b6b';
        }
      } finally {
        requireInviteCodeCheckbox.disabled = false;
        setTimeout(() => {
          if(requireInviteCodeHintEl){
            requireInviteCodeHintEl.textContent = requireInviteCodeHintDefault;
            requireInviteCodeHintEl.style.color = '';
          }
        }, 2500);
      }
    });
  }

  // =========================================================
  // ADMIN PANEL - SITE SETTINGS (bulk access actions)
  // =========================================================
  // Panic-button pair: flip has_access for every known user at once.
  // Both confirm() first since there's no undo - the only way back is
  // running the other button (or fixing individual users one by one
  // in the Access tab).

  const revokeAllBtn = document.getElementById('revoke-all-access-btn');
  const grantAllBtn = document.getElementById('grant-all-access-btn');
  const bulkAccessHintDefault = 'Instantly flips site access for every known account at once - a panic button for shutting the site down (or reopening it) without touching individual users or codes.';
  const bulkAccessHintEl = document.getElementById('bulk-access-hint');

  function showBulkAccessResult(message, isError){
    if(!bulkAccessHintEl) return;
    bulkAccessHintEl.textContent = message;
    bulkAccessHintEl.style.color = isError ? '#ff6b6b' : '#3ddc6f';
    setTimeout(() => {
      bulkAccessHintEl.textContent = bulkAccessHintDefault;
      bulkAccessHintEl.style.color = '';
    }, 3000);
  }

  if(revokeAllBtn){
    revokeAllBtn.addEventListener('click', async () => {
      if(!confirm('Revoke site access for every account?')) return;
      revokeAllBtn.disabled = true;
      try{
        const res = await fetch('/api/access/revoke-all', { method: 'POST' });
        if(!res.ok){
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || ('Request failed (' + res.status + ')'));
        }
        const data = await res.json();
        showBulkAccessResult(`Revoked access for ${data.affected} account(s).`, false);
        // The Access tab's user list may be showing stale has_access
        // values now - force a reload next time it's opened.
      } catch(e){
        showBulkAccessResult("Couldn't revoke all access - " + (e.message || 'unknown error'), true);
      } finally {
        revokeAllBtn.disabled = false;
      }
    });
  }

  if(grantAllBtn){
    grantAllBtn.addEventListener('click', async () => {
      if(!confirm('Grant site access to every account?')) return;
      grantAllBtn.disabled = true;
      try{
        const res = await fetch('/api/access/grant-all', { method: 'POST' });
        if(!res.ok){
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || ('Request failed (' + res.status + ')'));
        }
        const data = await res.json();
        showBulkAccessResult(`Granted access to ${data.affected} account(s).`, false);
      } catch(e){
        showBulkAccessResult("Couldn't grant all access - " + (e.message || 'unknown error'), true);
      } finally {
        grantAllBtn.disabled = false;
      }
    });
  }

  // =========================================================
  // ADMIN PANEL - STAT FORMULAS (Equipment tab)
  // =========================================================
  // Editable version of every numeric constant that used to be
  // hardcoded in 04-equipment-slots.js (see STAT_FORMULAS /
  // DEFAULT_STAT_FORMULAS there, and server/default-formulas.js on the
  // backend). Each group below is just a display grouping for this
  // page - the actual keys/params come from STAT_FORMULAS itself so
  // this never drifts out of sync with what the Equipment tab computes.

  const FORMULA_GROUPS = [
    {
      title: 'Core Stats',
      formulas: [
        { key: 'health', name: 'Health', desc: 'Health = base + (sum of Health affixes) × healthMultiplier', fields: [
          { param: 'base', label: 'Base Health' },
          { param: 'healthMultiplier', label: 'Affix Multiplier' }
        ]},
        { key: 'defense', name: 'Defense', desc: 'Defense = (sum of Defense affixes) × multiplier', fields: [
          { param: 'multiplier', label: 'Affix Multiplier' }
        ]},
        { key: 'attack', name: 'Attack', desc: 'Attack = base + Attack Power + Spell Power × spellPowerMultiplier', fields: [
          { param: 'base', label: 'Base Attack' },
          { param: 'spellPowerMultiplier', label: 'Spell Power Mult.' }
        ]}
      ]
    },
    {
      title: 'Gear Level & Depth',
      formulas: [
        { key: 'depthMult', name: 'Depth Multiplier', desc: 'depthMult = max(1, Gear Level ÷ divisor) - feeds every rating/mastery formula below', fields: [
          { param: 'divisor', label: 'Gear Level Divisor' }
        ]}
      ]
    },
    {
      title: 'Combat Chances',
      formulas: [
        { key: 'critChance', name: 'Crit Chance', desc: 'min(cap, base + (Rating / (Rating + scale × depthMult)) × 95)', fields: [
          { param: 'base', label: 'Base %' },
          { param: 'scale', label: 'Rating Scale' },
          { param: 'cap', label: 'Cap %' }
        ]},
        { key: 'critDamage', name: 'Crit Damage', desc: 'min(cap, base + gear bonus)', fields: [
          { param: 'base', label: 'Base %' },
          { param: 'cap', label: 'Cap %' }
        ]},
        { key: 'dodgeChance', name: 'Dodge Chance', desc: '(Rating / (Rating + scale × depthMult)) × 95, capped', fields: [
          { param: 'scale', label: 'Rating Scale' },
          { param: 'cap', label: 'Cap %' }
        ]},
        { key: 'blockChance', name: 'Block Chance', desc: '(Rating / (Rating + scale × depthMult)) × 95, capped', fields: [
          { param: 'scale', label: 'Rating Scale' },
          { param: 'cap', label: 'Cap %' }
        ]},
        { key: 'lifeSteal', name: 'Life Steal', desc: '(Rating / (Rating + scale × depthMult)) × 95, capped', fields: [
          { param: 'scale', label: 'Rating Scale' },
          { param: 'cap', label: 'Cap %' }
        ]},
        { key: 'attackSpeed', name: 'Attack Speed', desc: '(Rating / (Rating + scale × depthMult)) × 95, capped', fields: [
          { param: 'scale', label: 'Rating Scale' },
          { param: 'cap', label: 'Cap %' }
        ]},
        { key: 'resist', name: 'Resist', desc: '(1 − e^(−Rating / (scale × depthMult))) × 95, capped', fields: [
          { param: 'scale', label: 'Rating Scale' },
          { param: 'cap', label: 'Cap %' }
        ]}
      ]
    },
    {
      title: 'Elemental Masteries',
      formulas: [
        { key: 'frostMastery', name: 'Frost Mastery', desc: 'min(1, Points / (divisor × depthMult)) × cap', fields: [
          { param: 'divisor', label: 'Points Divisor' },
          { param: 'cap', label: 'Cap %' }
        ]},
        { key: 'shadowMastery', name: 'Shadow Mastery', desc: 'min(1, Points / (divisor × depthMult)) × cap', fields: [
          { param: 'divisor', label: 'Points Divisor' },
          { param: 'cap', label: 'Cap %' }
        ]},
        { key: 'fireMastery', name: 'Fire Mastery', desc: 'min(1, Points / (divisor × depthMult)) × cap', fields: [
          { param: 'divisor', label: 'Points Divisor' },
          { param: 'cap', label: 'Cap %' }
        ]},
        { key: 'poisonMastery', name: 'Poison Mastery', desc: 'min(1, Points / (divisor × depthMult)) × cap', fields: [
          { param: 'divisor', label: 'Points Divisor' },
          { param: 'cap', label: 'Cap %' }
        ]},
        { key: 'lightningMastery', name: 'Lightning Mastery', desc: 'min(1, Points / (divisor × depthMult)) × cap', fields: [
          { param: 'divisor', label: 'Points Divisor' },
          { param: 'cap', label: 'Cap %' }
        ]},
        { key: 'bleedMastery', name: 'Bleed Mastery', desc: 'min(1, Points / (divisor × depthMult)) × cap', fields: [
          { param: 'divisor', label: 'Points Divisor' },
          { param: 'cap', label: 'Cap %' }
        ]}
      ]
    },
    {
      title: 'Special Masteries',
      formulas: [
        { key: 'executeMastery', name: 'Execute Mastery', desc: 'min(cap, max(minResult, round(Points × multiplier))) - no depthMult', fields: [
          { param: 'multiplier', label: 'Points Multiplier' },
          { param: 'minResult', label: 'Min Result %' },
          { param: 'cap', label: 'Cap %' }
        ]},
        { key: 'holyMastery', name: 'Holy Mastery', desc: 'min(cap, (Points / divisor) × 100) - no depthMult', fields: [
          { param: 'divisor', label: 'Points Divisor' },
          { param: 'cap', label: 'Cap %' }
        ]},
        { key: 'vampireMastery', name: 'Vampire Mastery', desc: 'commitment = min(1, Points / (divisor × depthMult)); Sanguine autos + commitment × Sanguine %, Frenzy AS + commitment × cap, Siphon commitment × % max HP; always-on amp min(cap, Points / scale × 100)', fields: [
          { param: 'divisor', label: 'Points Divisor' },
          { param: 'sanguineAutoPct', label: 'Sanguine Auto %' },
          { param: 'frenzyAsCap', label: 'Frenzy AS Cap %' },
          { param: 'siphonMaxHpPct', label: 'Siphon % Max HP' },
          { param: 'autoAmpScale', label: 'Auto Amp Scale' },
          { param: 'autoAmpCapPct', label: 'Auto Amp Cap %' }
        ]},
        { key: 'thornsMastery', name: 'Thorns Mastery', desc: 'Reflect = max(1, round(base × (1 + AP / 100) × (1 + Points / 100))) - THORNS effect only; damage taken × max(0.5, 1 − min(1, Points / (divisor × depthMult)) × DR cap)', fields: [
          { param: 'reflectBase', label: 'Base Reflect' },
          { param: 'divisor', label: 'Points Divisor' },
          { param: 'drCap', label: 'DR Cap %' }
        ]}
      ]
    }
  ];

  const formulasListEl = document.getElementById('formulas-list');
  const formulasHintEl = document.getElementById('formulas-hint');
  const formulasResetAllBtn = document.getElementById('formulas-reset-all');

  let formulasLoaded = false;

  function setFormulasHint(message, isError){
    if(!formulasHintEl) return;
    formulasHintEl.textContent = message;
    formulasHintEl.style.color = isError ? '#ff6b6b' : '';
  }

  function renderFormulasList(){
    if(!formulasListEl) return;
    formulasListEl.innerHTML = '';

    FORMULA_GROUPS.forEach(group => {
      const groupTitle = document.createElement('div');
      groupTitle.className = 'formula-group-title';
      groupTitle.textContent = group.title;
      formulasListEl.appendChild(groupTitle);

      group.formulas.forEach(formula => {
        const values = STAT_FORMULAS[formula.key] || {};

        const row = document.createElement('div');
        row.className = 'db-row';
        row.dataset.formulaKey = formula.key;

        row.innerHTML = `
          <div class="formula-row-header">
            <div>
              <div class="formula-row-title">${formula.name}</div>
              <div class="formula-row-desc">${formula.desc}</div>
            </div>
            <button type="button" class="formula-reset-btn" title="Reset this formula to its default values">Reset</button>
          </div>
          <div class="formula-fields"></div>
        `;
        formulasListEl.appendChild(row);

        const fieldsEl = row.querySelector('.formula-fields');
        formula.fields.forEach(field => {
          const wrap = document.createElement('div');
          wrap.className = 'formula-field';
          wrap.innerHTML = `
            <label class="formula-field-label">${field.label}</label>
            <input type="number" step="any" class="db-input formula-field-input" data-param="${field.param}">
          `;
          const input = wrap.querySelector('input');
          const current = values[field.param];
          input.value = (current === undefined || current === null) ? '' : current;
          input.addEventListener('change', () => onFormulaFieldChange(formula.key, field.param, input));
          fieldsEl.appendChild(wrap);
        });

        row.querySelector('.formula-reset-btn').addEventListener('click', () => resetFormula(formula.key));
      });
    });
  }

  async function onFormulaFieldChange(formulaKey, param, input){
    const num = parseFloat(input.value);
    if(input.value.trim() === '' || isNaN(num)){
      setFormulasHint(`"${param}" needs a number.`, true);
      // Revert to the last known-good value rather than leaving a blank field.
      const current = (STAT_FORMULAS[formulaKey] || {})[param];
      input.value = (current === undefined || current === null) ? '' : current;
      return;
    }

    setFormulasHint('Saving…');
    try{
      const res = await fetch('/api/formulas', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [formulaKey]: { [param]: num } })
      });
      if(!res.ok){
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || ('Save failed: ' + res.status));
      }
      // Update the shared in-memory formulas (used live by the
      // Equipment tab) and recompute the stats panel immediately.
      if(!STAT_FORMULAS[formulaKey]) STAT_FORMULAS[formulaKey] = {};
      STAT_FORMULAS[formulaKey][param] = num;
      if(typeof computeEquippedStats === 'function') computeEquippedStats();
      setFormulasHint('Saved.');
    } catch(e){
      console.error('Failed to save formula param.', e);
      setFormulasHint('Could not save - ' + e.message, true);
    }
  }

  async function resetFormula(formulaKey){
    setFormulasHint('Resetting…');
    try{
      const res = await fetch('/api/formulas/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: formulaKey })
      });
      if(!res.ok){
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || ('Reset failed: ' + res.status));
      }
      STAT_FORMULAS[formulaKey] = Object.assign({}, DEFAULT_STAT_FORMULAS[formulaKey]);
      renderFormulasList();
      if(typeof computeEquippedStats === 'function') computeEquippedStats();
      setFormulasHint('Reset to defaults.');
    } catch(e){
      console.error('Failed to reset formula.', e);
      setFormulasHint('Could not reset - ' + e.message, true);
    }
  }

  if(formulasResetAllBtn){
    formulasResetAllBtn.addEventListener('click', async () => {
      if(!confirm('Reset every stat formula back to its default values? This cannot be undone.')) return;
      setFormulasHint('Resetting all formulas…');
      try{
        const res = await fetch('/api/formulas/reset', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({})
        });
        if(!res.ok){
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || ('Reset failed: ' + res.status));
        }
        STAT_FORMULAS = JSON.parse(JSON.stringify(DEFAULT_STAT_FORMULAS));
        renderFormulasList();
        if(typeof computeEquippedStats === 'function') computeEquippedStats();
        setFormulasHint('All formulas reset to defaults.');
      } catch(e){
        console.error('Failed to reset all formulas.', e);
        setFormulasHint('Could not reset - ' + e.message, true);
      }
    });
  }

  // =========================================================
  // ADMIN PANEL - AFFIX POOLS BY ITEM TYPE
  // =========================================================
  // Which affixes are selectable per item type on the Craft form
  // (AFFIX_POOL[type].pool in 02-craft-form.js), backed by
  // /api/affix-pools - a separate endpoint from /api/formulas since
  // this is name arrays per item type, not numeric params per formula.
  // Local cache, mirrors the shape returned by GET /api/affix-pools:
  // { [itemType]: string[] }. Starts empty and is populated by
  // fetchAffixPoolsForAdmin() below, called once the Formulas section
  // is first shown (see admin-section-formulas-btn wiring near the
  // bottom of this file).
  let ADMIN_AFFIX_POOLS = {};
  let ADMIN_ALL_AFFIXES = [];

  const affixPoolsListEl = document.getElementById('affix-pools-list');
  const affixPoolsHintEl = document.getElementById('affix-pools-hint');
  const affixPoolsResetAllBtn = document.getElementById('affix-pools-reset-all');

  function setAffixPoolsHint(message, isError){
    if(!affixPoolsHintEl) return;
    affixPoolsHintEl.textContent = message;
    affixPoolsHintEl.style.color = isError ? '#ff6b6b' : '';
  }

  async function fetchAffixPoolsForAdmin(){
    if(!affixPoolsListEl) return;
    try{
      const res = await fetch('/api/affix-pools');
      if(!res.ok) throw new Error('Bad response: ' + res.status);
      const parsed = await res.json();
      ADMIN_AFFIX_POOLS = (parsed && parsed.pools) || {};
      ADMIN_ALL_AFFIXES = (parsed && parsed.allAffixes) || [];
      renderAffixPoolsList();
    } catch(e){
      console.error('Failed to load affix pools for admin panel.', e);
      setAffixPoolsHint('Could not load affix pools - ' + e.message, true);
    }
  }

  // getAffixPoolInfo comes from 02-craft-form.js - same source the
  // Craft form itself reads fixedHealth/hasDefense from, so the admin
  // list always reflects the real, current per-item-type structure.
  function renderAffixPoolsList(){
    if(!affixPoolsListEl) return;
    affixPoolsListEl.innerHTML = '';

    Object.keys(ADMIN_AFFIX_POOLS).forEach(itemType => {
      const poolInfo = (typeof getAffixPoolInfo === 'function') ? getAffixPoolInfo(itemType) : { fixedHealth: false, hasDefense: false };
      const selected = new Set(ADMIN_AFFIX_POOLS[itemType] || []);

      const row = document.createElement('div');
      row.className = 'db-row';

      const header = document.createElement('div');
      header.className = 'affix-pool-item-type-header';
      header.textContent = itemType;
      row.appendChild(header);

      if(poolInfo.fixedHealth || poolInfo.hasDefense){
        const note = document.createElement('p');
        note.className = 'affix-pool-fixed-note';
        const fixedBits = [];
        if(poolInfo.fixedHealth) fixedBits.push('Health (locked first slot)');
        if(poolInfo.hasDefense) fixedBits.push('Defense (locked extra slot)');
        note.textContent = `Always has: ${fixedBits.join(' + ')}`;
        row.appendChild(note);
      }

      const grid = document.createElement('div');
      grid.className = 'affix-pool-checkbox-grid';

      ADMIN_ALL_AFFIXES.forEach(affixName => {
        const label = document.createElement('label');
        label.className = 'affix-pool-checkbox-label';

        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.checked = selected.has(affixName);
        checkbox.addEventListener('change', () => onAffixPoolCheckboxChange(itemType, affixName, checkbox.checked));

        label.appendChild(checkbox);
        label.appendChild(document.createTextNode(' ' + affixName));
        grid.appendChild(label);
      });

      row.appendChild(grid);

      const resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'affix-ratio-row-reset';
      resetBtn.style.marginTop = '10px';
      resetBtn.textContent = 'Reset this item type';
      resetBtn.addEventListener('click', () => resetAffixPoolItemType(itemType));
      row.appendChild(resetBtn);

      affixPoolsListEl.appendChild(row);
    });
  }

  async function onAffixPoolCheckboxChange(itemType, affixName, isChecked){
    const currentSet = new Set(ADMIN_AFFIX_POOLS[itemType] || []);
    if(isChecked) currentSet.add(affixName);
    else currentSet.delete(affixName);
    const newList = Array.from(currentSet);

    setAffixPoolsHint('Saving…');
    try{
      const res = await fetch('/api/affix-pools', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [itemType]: newList })
      });
      if(!res.ok){
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || ('Save failed: ' + res.status));
      }
      ADMIN_AFFIX_POOLS[itemType] = newList;
      // AFFIX_POOL lives in 02-craft-form.js and is what the Craft
      // form's dropdowns actually read from - keep it in sync
      // immediately rather than waiting for a page refresh.
      if(typeof AFFIX_POOL !== 'undefined' && AFFIX_POOL[itemType]) AFFIX_POOL[itemType].pool = newList;
      setAffixPoolsHint('Saved.');
    } catch(e){
      console.error('Failed to save affix pool.', e);
      setAffixPoolsHint('Could not save - ' + e.message, true);
      // Revert the checkbox's visual state since the save failed.
      renderAffixPoolsList();
    }
  }

  async function resetAffixPoolItemType(itemType){
    setAffixPoolsHint('Resetting…');
    try{
      const res = await fetch('/api/affix-pools/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ itemType })
      });
      if(!res.ok){
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || ('Reset failed: ' + res.status));
      }
      await fetchAffixPoolsForAdmin();
      if(typeof AFFIX_POOL !== 'undefined' && AFFIX_POOL[itemType] && ADMIN_AFFIX_POOLS[itemType]){
        AFFIX_POOL[itemType].pool = ADMIN_AFFIX_POOLS[itemType];
      }
      setAffixPoolsHint(`${itemType} reset to default pool.`);
    } catch(e){
      console.error('Failed to reset affix pool.', e);
      setAffixPoolsHint('Could not reset - ' + e.message, true);
    }
  }

  if(affixPoolsResetAllBtn){
    affixPoolsResetAllBtn.addEventListener('click', async () => {
      if(!confirm('Reset every item type\'s affix pool back to its default list? This cannot be undone.')) return;
      setAffixPoolsHint('Resetting all affix pools…');
      try{
        const res = await fetch('/api/affix-pools/reset', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({})
        });
        if(!res.ok){
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || ('Reset failed: ' + res.status));
        }
        await fetchAffixPoolsForAdmin();
        if(typeof AFFIX_POOL !== 'undefined'){
          Object.keys(ADMIN_AFFIX_POOLS).forEach(itemType => {
            if(AFFIX_POOL[itemType]) AFFIX_POOL[itemType].pool = ADMIN_AFFIX_POOLS[itemType];
          });
        }
        setAffixPoolsHint('All affix pools reset to defaults.');
      } catch(e){
        console.error('Failed to reset all affix pools.', e);
        setAffixPoolsHint('Could not reset - ' + e.message, true);
      }
    });
  }

  async function refreshFormulasPanel(){
    // STAT_FORMULAS is fetched once already (09-app-init.js), but
    // re-fetch here too so the panel reflects any change made from
    // another tab/admin since page load, rather than a stale copy.
    try{
      await fetchFormulasFromServer();
    } catch(e){
      console.error('Failed to refresh formulas.', e);
    }
    formulasLoaded = true;
    renderFormulasList();
    fetchAffixPoolsForAdmin();
  }

  const accessCodeGrantsInput = document.getElementById('access-code-grants');
  const accessCodeExpiryInput = document.getElementById('access-code-expiry');
  const accessCodeCountInput = document.getElementById('access-code-count');
  const accessExportRow = document.getElementById('access-export-row');
  const accessGeneratedSummary = document.getElementById('access-generated-summary');
  const accessExportBtn = document.getElementById('access-export-btn');
  const accessGenerateBtn = document.getElementById('access-generate-btn');
  const accessGenerateHint = document.getElementById('access-generate-hint');
  const accessCodesList = document.getElementById('access-codes-list');
  const accessUsedCodesList = document.getElementById('access-used-codes-list');
  const accessUsersList = document.getElementById('access-users-list');
  const accessCodesSearchInput = document.getElementById('access-codes-search');
  const accessUsedCodesSearchInput = document.getElementById('access-used-codes-search');
  const accessUsersSearchInput = document.getElementById('access-users-search');
  const accessCodesCountEl = document.getElementById('access-codes-count');
  const accessUsedCodesCountEl = document.getElementById('access-used-codes-count');
  const accessUsersCountEl = document.getElementById('access-users-count');

  // Full unfiltered data from the last fetch - kept so the search box can
  // re-filter instantly without re-hitting the server on every keystroke.
  let allAccessCodes = [];
  let allAccessUsers = [];

  function fmtDate(iso){
    if(!iso) return '-';
    const d = new Date(iso);
    return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  }

  // =========================================================
  // COLLAPSIBLE SECTIONS (Codes / Users)
  // =========================================================
  const ACCESS_COLLAPSE_STORAGE_KEY = 'justbuild_admin_access_collapsed';

  function loadCollapseState(){
    try{
      const raw = localStorage.getItem(ACCESS_COLLAPSE_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      return (parsed && typeof parsed === 'object') ? parsed : {};
    } catch(e){ return {}; }
  }

  function saveCollapseState(state){
    try{ localStorage.setItem(ACCESS_COLLAPSE_STORAGE_KEY, JSON.stringify(state)); }
    catch(e){ /* ignore - collapse state just won't persist */ }
  }

  function wireCollapsible(toggleBtn, sectionKey){
    if(!toggleBtn) return;
    const state = loadCollapseState();
    const collapsed = !!state[sectionKey];
    toggleBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');

    toggleBtn.addEventListener('click', () => {
      const nowExpanded = toggleBtn.getAttribute('aria-expanded') !== 'true';
      toggleBtn.setAttribute('aria-expanded', nowExpanded ? 'true' : 'false');
      const s = loadCollapseState();
      s[sectionKey] = !nowExpanded;
      saveCollapseState(s);
    });
  }

  wireCollapsible(document.getElementById('access-codes-toggle'), 'codes');
  wireCollapsible(document.getElementById('access-used-codes-toggle'), 'usedCodes');
  wireCollapsible(document.getElementById('access-users-toggle'), 'users');

  // =========================================================
  // SEARCH - supports plain substring matching PLUS recognized status
  // keywords/phrases (e.g. "redeemed", "expired", "no access", "bloodweb").
  // Rules are checked most-specific-phrase-first so e.g. "not redeemed"
  // is consumed whole before the bare "redeemed" rule can also fire, and
  // whole-word boundaries keep "used" from matching inside "unused".
  // Whatever text is left after stripping matched phrases is used as a
  // plain substring search against the row's text fields.
  // =========================================================
  function applySearchRules(query, ruleDefs){
    let remaining = ' ' + (query || '').toLowerCase().trim() + ' ';
    const activeTests = [];
    ruleDefs.forEach(rule => {
      const re = new RegExp('\\b' + rule.phrase.replace(/ /g, '\\s+') + '\\b', 'i');
      if(re.test(remaining)){
        activeTests.push(rule.test);
        remaining = remaining.replace(re, ' ');
      }
    });
    return { tests: activeTests, freeText: remaining.trim() };
  }

  const CODE_SEARCH_RULES = [
    { phrase: 'not redeemed', test: c => !c._isUsed },
    { phrase: 'unredeemed',   test: c => !c._isUsed },
    { phrase: 'not used',     test: c => !c._isUsed },
    { phrase: 'redeemed',     test: c => c._isUsed },
    { phrase: 'used',         test: c => c._isUsed },
    { phrase: 'not expired',  test: c => !c._isExpired },
    { phrase: 'expired',      test: c => c._isExpired },
    { phrase: 'unused',       test: c => !c._isUsed && !c._isExpired },
    { phrase: 'available',    test: c => !c._isUsed && !c._isExpired },
    { phrase: 'active',       test: c => !c._isUsed && !c._isExpired },
    { phrase: 'valid',        test: c => !c._isUsed && !c._isExpired },
    { phrase: 'bloodweb',     test: c => c.grants === 'bloodweb' },
    { phrase: 'battlesims',   test: c => c.grants === 'battlesims' },
    { phrase: 'battle sims',  test: c => c.grants === 'battlesims' },
    { phrase: 'plus',         test: c => c.grants === 'battlesims' },
    { phrase: 'matrix core',  test: c => c.grants === 'cosmetic:matrixcore' },
    { phrase: 'matrixcore',   test: c => c.grants === 'cosmetic:matrixcore' },
    { phrase: 'neon sakura',  test: c => c.grants === 'cosmetic:neonsakura' },
    { phrase: 'neonsakura',   test: c => c.grants === 'cosmetic:neonsakura' },
    { phrase: 'interstellar', test: c => c.grants === 'cosmetic:interstellar' },
    { phrase: 'blood knight',   test: c => c.grants === 'cosmetic:bloodknight' },
    { phrase: 'bloodknight',    test: c => c.grants === 'cosmetic:bloodknight' },
    { phrase: 'arcane cosmos',  test: c => c.grants === 'cosmetic:arcanecosmos' },
    { phrase: 'arcanecosmos',   test: c => c.grants === 'cosmetic:arcanecosmos' },
    { phrase: 'ancient wilds',  test: c => c.grants === 'cosmetic:ancientwilds' },
    { phrase: 'ancientwilds',   test: c => c.grants === 'cosmetic:ancientwilds' },
    { phrase: 'cyber glitch',   test: c => c.grants === 'cosmetic:cyberglitch' },
    { phrase: 'cyberglitch',    test: c => c.grants === 'cosmetic:cyberglitch' },
    { phrase: 'blazing embers', test: c => c.grants === 'cosmetic:blazingembers' },
    { phrase: 'blazingembers',  test: c => c.grants === 'cosmetic:blazingembers' },
    { phrase: 'etched runes',   test: c => c.grants === 'cosmetic:etchedrunes' },
    { phrase: 'etchedrunes',    test: c => c.grants === 'cosmetic:etchedrunes' },
    { phrase: 'stormcaller',    test: c => c.grants === 'cosmetic:stormcaller' },
    { phrase: 'midas hoard',    test: c => c.grants === 'cosmetic:midashoard' },
    { phrase: 'midashoard',     test: c => c.grants === 'cosmetic:midashoard' },
    { phrase: 'holo foil',      test: c => c.grants === 'cosmetic:holofoil' },
    { phrase: 'holofoil',       test: c => c.grants === 'cosmetic:holofoil' },
    { phrase: 'glacial shatter', test: c => c.grants === 'cosmetic:glacialshatter' },
    { phrase: 'glacialshatter', test: c => c.grants === 'cosmetic:glacialshatter' },
    { phrase: 'abyssal tide', test: c => c.grants === 'cosmetic:abyssaltide' },
    { phrase: 'abyssaltide', test: c => c.grants === 'cosmetic:abyssaltide' },
    { phrase: 'solar eclipse', test: c => c.grants === 'cosmetic:solareclipse' },
    { phrase: 'solareclipse', test: c => c.grants === 'cosmetic:solareclipse' },
    { phrase: 'phantom veil', test: c => c.grants === 'cosmetic:phantomveil' },
    { phrase: 'phantomveil', test: c => c.grants === 'cosmetic:phantomveil' },
    { phrase: 'clockwork', test: c => c.grants === 'cosmetic:clockwork' },
    { phrase: 'toxic hazard', test: c => c.grants === 'cosmetic:toxichazard' },
    { phrase: 'toxichazard', test: c => c.grants === 'cosmetic:toxichazard' },
    { phrase: 'source code', test: c => c.grants === 'cosmetic:sourcecode' },
    { phrase: 'ink and brush', test: c => c.grants === 'cosmetic:inkbrush' },
    { phrase: 'inkbrush', test: c => c.grants === 'cosmetic:inkbrush' },
    { phrase: 'iron sentinel', test: c => c.grants === 'cosmetic:ironsentinel' },
    { phrase: 'aurora borealis', test: c => c.grants === 'cosmetic:borealis' },
    { phrase: 'borealis', test: c => c.grants === 'cosmetic:borealis' },
    { phrase: 'lantern festival', test: c => c.grants === 'cosmetic:lanternfest' },
    { phrase: 'lanternfest', test: c => c.grants === 'cosmetic:lanternfest' },
    { phrase: 'opening night', test: c => c.grants === 'cosmetic:openingnight' },
    { phrase: 'origami', test: c => c.grants === 'cosmetic:origami' },
    { phrase: 'sugar rush', test: c => c.grants === 'cosmetic:sugarrush' },
    { phrase: 'vinyl lounge', test: c => c.grants === 'cosmetic:vinyllounge' },
    { phrase: 'chalkboard', test: c => c.grants === 'cosmetic:chalkboard' },
    { phrase: 'blueprint', test: c => c.grants === 'cosmetic:blueprint' },
    { phrase: 'dune', test: c => c.grants === 'cosmetic:dune' },
    { phrase: 'seraphim', test: c => c.grants === 'cosmetic:seraphim' },
    { phrase: 'zodiac', test: c => c.grants === 'cosmetic:zodiac' },
    { phrase: 'event horizon', test: c => c.grants === 'cosmetic:eventhorizon' },
    { phrase: 'eventhorizon', test: c => c.grants === 'cosmetic:eventhorizon' },
    { phrase: 'tsukuyomi', test: c => c.grants === 'cosmetic:tsukuyomi' },
    { phrase: 'terrazzo', test: c => c.grants === 'cosmetic:terrazzo' },
    { phrase: 'outrun', test: c => c.grants === 'cosmetic:outrun' },
    { phrase: 'pharaoh', test: c => c.grants === 'cosmetic:pharaoh' },
    { phrase: 'overseer', test: c => c.grants === 'cosmetic:overseer' },
    { phrase: 'prismatic void', test: c => c.grants === 'cosmetic:prismaticvoid' },
    { phrase: 'prismaticvoid', test: c => c.grants === 'cosmetic:prismaticvoid' },
    { phrase: 'koi pond', test: c => c.grants === 'cosmetic:koipond' },
    { phrase: 'koipond', test: c => c.grants === 'cosmetic:koipond' },
    { phrase: 'supporter', test: c => c.grants === 'bundle:supporter' },
    { phrase: 'firefly meadow', test: c => c.grants === 'cosmetic:fireflymeadow' },
    { phrase: 'fireflymeadow', test: c => c.grants === 'cosmetic:fireflymeadow' },
    { phrase: 'butterfly garden', test: c => c.grants === 'cosmetic:butterflygarden' },
    { phrase: 'butterflygarden', test: c => c.grants === 'cosmetic:butterflygarden' },
    { phrase: 'forest spirits', test: c => c.grants === 'cosmetic:forestspirits' },
    { phrase: 'forestspirits', test: c => c.grants === 'cosmetic:forestspirits' },
    { phrase: 'cozy cats', test: c => c.grants === 'cosmetic:cozycats' },
    { phrase: 'cozycats', test: c => c.grants === 'cosmetic:cozycats' },
    { phrase: 'winter birds', test: c => c.grants === 'cosmetic:winterbirds' },
    { phrase: 'winterbirds', test: c => c.grants === 'cosmetic:winterbirds' },
    { phrase: 'starling murmuration', test: c => c.grants === 'cosmetic:murmuration' },
    { phrase: 'murmuration', test: c => c.grants === 'cosmetic:murmuration' },
    { phrase: 'glowing tide', test: c => c.grants === 'cosmetic:glowingtide' },
    { phrase: 'glowingtide', test: c => c.grants === 'cosmetic:glowingtide' },
    { phrase: 'access',       test: c => c.grants === 'access' }
  ];

  const USER_SEARCH_RULES = [
    { phrase: 'no access',     test: u => !u.has_access },
    { phrase: 'not have access', test: u => !u.has_access },
    { phrase: 'has access',    test: u => u.has_access },
    { phrase: 'access',        test: u => u.has_access },
    { phrase: 'no bloodweb',   test: u => !u.has_bloodweb },
    { phrase: 'not bloodweb',  test: u => !u.has_bloodweb },
    { phrase: 'has bloodweb',  test: u => u.has_bloodweb },
    { phrase: 'bloodweb',      test: u => u.has_bloodweb },
    { phrase: 'no battlesims',  test: u => !u.has_battle_sims },
    { phrase: 'not battlesims', test: u => !u.has_battle_sims },
    { phrase: 'has battlesims', test: u => u.has_battle_sims },
    { phrase: 'battlesims',     test: u => u.has_battle_sims },
    { phrase: 'battle sims',    test: u => u.has_battle_sims },
    { phrase: 'no plus',        test: u => !u.has_battle_sims },
    { phrase: 'has plus',       test: u => u.has_battle_sims },
    { phrase: 'matrix core',   test: u => Array.isArray(u.cosmetics) && u.cosmetics.includes('matrixcore') },
    { phrase: 'matrixcore',    test: u => Array.isArray(u.cosmetics) && u.cosmetics.includes('matrixcore') },
    { phrase: 'neon sakura',   test: u => Array.isArray(u.cosmetics) && u.cosmetics.includes('neonsakura') },
    { phrase: 'neonsakura',    test: u => Array.isArray(u.cosmetics) && u.cosmetics.includes('neonsakura') },
    { phrase: 'interstellar',  test: u => Array.isArray(u.cosmetics) && u.cosmetics.includes('interstellar') },
    { phrase: 'blood knight',  test: u => Array.isArray(u.cosmetics) && u.cosmetics.includes('bloodknight') },
    { phrase: 'bloodknight',   test: u => Array.isArray(u.cosmetics) && u.cosmetics.includes('bloodknight') },
    { phrase: 'arcane cosmos', test: u => Array.isArray(u.cosmetics) && u.cosmetics.includes('arcanecosmos') },
    { phrase: 'arcanecosmos',  test: u => Array.isArray(u.cosmetics) && u.cosmetics.includes('arcanecosmos') },
    { phrase: 'ancient wilds', test: u => Array.isArray(u.cosmetics) && u.cosmetics.includes('ancientwilds') },
    { phrase: 'ancientwilds',  test: u => Array.isArray(u.cosmetics) && u.cosmetics.includes('ancientwilds') },
    { phrase: 'cyber glitch',  test: u => Array.isArray(u.cosmetics) && u.cosmetics.includes('cyberglitch') },
    { phrase: 'cyberglitch',   test: u => Array.isArray(u.cosmetics) && u.cosmetics.includes('cyberglitch') }
  ];

  function filterCodes(codes, query){
    if(!query || !query.trim()) return codes;
    const { tests, freeText } = applySearchRules(query, CODE_SEARCH_RULES);
    return codes.filter(c => {
      if(!tests.every(t => t(c))) return false;
      if(!freeText) return true;
      const haystack = [c.code, c.type, c.redeemed_by_username, c.redeemed_by, c.generated_by_username, c.generated_by]
        .filter(Boolean).join(' ').toLowerCase();
      return haystack.includes(freeText);
    });
  }

  function filterUsers(users, query){
    if(!query || !query.trim()) return users;
    const { tests, freeText } = applySearchRules(query, USER_SEARCH_RULES);
    return users.filter(u => {
      if(!tests.every(t => t(u))) return false;
      if(!freeText) return true;
      const haystack = [u.username, u.display_name, u.discord_id, u.banned ? 'banned' : ''].filter(Boolean).join(' ').toLowerCase();
      return haystack.includes(freeText);
    });
  }

  // Codes from the most recent generation - kept around so the "Export
  // as .txt" button can download them after the fact without a re-fetch.
  let lastGeneratedCodes = [];

  function downloadCodesAsTxt(codes){
    const blob = new Blob([codes.join('\n') + '\n'], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    a.href = url;
    a.download = `access-codes-${stamp}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  accessExportBtn.addEventListener('click', () => {
    if(!lastGeneratedCodes.length) return;
    downloadCodesAsTxt(lastGeneratedCodes);
  });

  // "Spins per use" only matters for Spins codes.
  function syncSpinsField(){
    const f = document.getElementById('access-code-spins-field');
    if(f && accessCodeGrantsInput) f.hidden = accessCodeGrantsInput.value !== 'spins';
  }
  if(accessCodeGrantsInput){
    accessCodeGrantsInput.addEventListener('change', syncSpinsField);
    syncSpinsField();
  }

  async function generateAccessCode(){
    accessGenerateHint.textContent = '';
    accessGenerateHint.style.color = '';
    accessExportRow.style.display = 'none';

    // The dropdown's value is already the exact `grants` string the API
    // expects: 'access', 'bloodweb', or 'cosmetic:<key>'. No mapping
    // needed here - just guard against an unexpected/empty value.
    const grants = accessCodeGrantsInput.value || 'access';
    const expiryRaw = accessCodeExpiryInput.value; // "" or "YYYY-MM-DD"
    const expiresAt = expiryRaw ? new Date(expiryRaw + 'T23:59:59').toISOString() : null;

    let count = parseInt(accessCodeCountInput.value, 10);
    if(!Number.isInteger(count) || count < 1) count = 1;
    if(count > 100) count = 100;
    accessCodeCountInput.value = String(count);

    // Spins codes: how many Spins each use adds.
    const spinsInput = document.getElementById('access-code-spins');
    let spins = spinsInput ? parseInt(spinsInput.value, 10) : 1;
    if(!Number.isInteger(spins) || spins < 1) spins = 1;
    if(spins > 1000) spins = 1000;
    if(spinsInput) spinsInput.value = String(spins);

    // Uses per code: how many players can redeem it (each only once).
    const usesInput = document.getElementById('access-code-uses');
    let uses = usesInput ? parseInt(usesInput.value, 10) : 1;
    if(!Number.isInteger(uses) || uses < 1) uses = 1;
    if(uses > 10000) uses = 10000;
    if(usesInput) usesInput.value = String(uses);

    try{
      const res = await fetch('/api/access/codes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expiresAt, grants, count, uses, spins })
      });
      const body = await res.json().catch(() => ({}));
      if(!res.ok){
        accessGenerateHint.textContent = body.error || 'Failed to generate code.';
        accessGenerateHint.style.color = '#ff6b6b';
        return;
      }

      const codes = Array.isArray(body.codes) && body.codes.length ? body.codes : [body.code].filter(Boolean);
      lastGeneratedCodes = codes;

      if(codes.length === 1){
        // Copy to clipboard as a convenience - best-effort, ignore failures
        // (clipboard access can be blocked in some contexts).
        try{ await navigator.clipboard.writeText(codes[0]); } catch(e){ /* ignore */ }
        accessGenerateHint.textContent = `Generated ${codes[0]}${uses > 1 ? ` (${uses} uses)` : ''} (copied to clipboard).`;
      } else {
        accessGenerateHint.textContent = `Generated ${codes.length} codes${uses > 1 ? `, ${uses} uses each` : ''}.`;
      }
      accessGenerateHint.style.color = '#79f28c';

      if(codes.length){
        accessGeneratedSummary.textContent = codes.length === 1
          ? '1 code ready to export.'
          : `${codes.length} codes ready to export.`;
        accessExportRow.style.display = '';
      }

      accessCodeExpiryInput.value = '';
      renderAccessCodes();
    } catch(e){
      accessGenerateHint.textContent = 'Could not reach the server - try again.';
      accessGenerateHint.style.color = '#ff6b6b';
    }
  }

  accessGenerateBtn.addEventListener('click', generateAccessCode);

  // Renders `codes` (already filtered) into the given list/count elements
  // and wires per-row actions. Shared by both the Active and Used Codes
  // sections - `totalForSection` is that section's full (unfiltered)
  // count, so the "N / total" readout stays scoped to its own section.
  function renderCodesList(codes, listEl, countEl, totalForSection, emptyMessage){
    if(!codes.length){
      listEl.innerHTML = totalForSection
        ? '<p class="db-hint">No codes match your search.</p>'
        : `<p class="db-hint">${emptyMessage}</p>`;
      if(countEl) countEl.textContent = `${codes.length} / ${totalForSection}`;
      return;
    }

    listEl.innerHTML = codes.map(c => {
      const statusClass = c._isUsed ? 'status-used' : (c._isExpired ? 'status-expired' : 'status-unused');
      const maxUses = Math.max(1, Number(c.max_uses) || 1);
      const useCount = Number(c.use_count) || 0;
      const statusLabel = maxUses > 1
        ? `${useCount} / ${maxUses} uses${useCount ? ` · first: ${c.redeemed_by_username || c.redeemed_by}` : ''}${!c._isUsed && c._isExpired ? ' · Expired' : ''}`
        : (c._isUsed ? `Used by ${c.redeemed_by_username || c.redeemed_by}` : (c._isExpired ? 'Expired' : 'Unused'));
      const grantsLabels = {
        bloodweb: ['BLOODWEB', '#ff5b5b'],
        battlesims: ['PLUS', '#5b9dff'],
        'cosmetic:matrixcore': ['MATRIX CORE', '#33ff6b'],
        'cosmetic:neonsakura': ['NEON SAKURA', '#ff8fd4'],
        'cosmetic:interstellar': ['INTERSTELLAR', '#ffc670'],
        'cosmetic:bloodknight': ['BLOOD KNIGHT', '#c23e46'],
        'cosmetic:arcanecosmos': ['ARCANE COSMOS', '#a479f2'],
        'cosmetic:ancientwilds': ['ANCIENT WILDS', '#9ccf6a'],
        'cosmetic:cyberglitch': ['CYBER GLITCH', '#ff2e97'],
        'cosmetic:blazingembers': ['BLAZING EMBERS', '#ff7a18'],
        'cosmetic:etchedrunes': ['ETCHED RUNES', '#6fb4ff'],
        'cosmetic:stormcaller': ['STORMCALLER', '#9feaff'],
        'cosmetic:midashoard': ['MIDAS HOARD', '#ffd766'],
        'cosmetic:holofoil': ['HOLO FOIL', '#d9c8ff'],
        'cosmetic:glacialshatter': ['GLACIAL SHATTER', '#cdefff'],
        'cosmetic:abyssaltide': ['ABYSSAL TIDE', '#7ff3ea'],
        'cosmetic:solareclipse': ['SOLAR ECLIPSE', '#ffd48a'],
        'cosmetic:phantomveil': ['PHANTOM VEIL', '#ddd6ff'],
        'cosmetic:clockwork': ['CLOCKWORK', '#e8c07a'],
        'cosmetic:toxichazard': ['TOXIC HAZARD', '#d4ff3a'],
        'cosmetic:sourcecode': ['SOURCE CODE', '#9cdcfe'],
        'cosmetic:inkbrush': ['INK AND BRUSH', '#efe9dc'],
        'cosmetic:ironsentinel': ['IRON SENTINEL', '#ffc53d'],
        'cosmetic:borealis': ['AURORA BOREALIS', '#6dffc7'],
        'cosmetic:lanternfest': ['LANTERN FESTIVAL', '#ffc27a'],
        'cosmetic:openingnight': ['OPENING NIGHT', '#fff0d0'],
        'cosmetic:origami': ['ORIGAMI', '#ff9a85'],
        'cosmetic:sugarrush': ['SUGAR RUSH', '#ff78bf'],
        'cosmetic:vinyllounge': ['VINYL LOUNGE', '#ffd48a'],
        'cosmetic:chalkboard': ['CHALKBOARD', '#f6e38f'],
        'cosmetic:blueprint': ['BLUEPRINT', '#a6e4ff'],
        'cosmetic:dune': ['DUNE', '#f5b779'],
        'cosmetic:seraphim': ['SERAPHIM', '#ffe39a'],
        'cosmetic:zodiac': ['ZODIAC', '#a9dcff'],
        'cosmetic:eventhorizon': ['EVENT HORIZON', '#ffc27a'],
        'cosmetic:tsukuyomi': ['TSUKUYOMI', '#f5c77e'],
        'cosmetic:terrazzo': ['TERRAZZO', '#e8896a'],
        'cosmetic:outrun': ['OUTRUN', '#ff2a6d'],
        'cosmetic:pharaoh': ['PHARAOH', '#e7b84a'],
        'cosmetic:overseer': ['OVERSEER', '#ff3355'],
        'cosmetic:prismaticvoid': ['PRISMATIC VOID', '#cdb4ff'],
        'cosmetic:koipond': ['KOI POND', '#ff8a3d'],
        'bundle:supporter': ['SUPPORTER (ALL 7)', '#f0a24e'],
        'cosmetic:fireflymeadow': ['FIREFLY MEADOW', '#f2c14e'],
        'cosmetic:butterflygarden': ['BUTTERFLY GARDEN', '#f2a7cf'],
        'cosmetic:forestspirits': ['FOREST SPIRITS', '#8fe0b8'],
        'cosmetic:cozycats': ['COZY CATS', '#f0a24e'],
        'cosmetic:winterbirds': ['WINTER BIRDS', '#a6d4f7'],
        'cosmetic:murmuration': ['STARLING MURMURATION', '#f29a5c'],
        'cosmetic:glowingtide': ['GLOWING TIDE', '#3fd6ff']
      };
      const spinsMatch = /^spins:(\d+)$/.exec(c.grants || '');
      const grantsInfo = spinsMatch ? [`${spinsMatch[1]} SPIN${spinsMatch[1] === '1' ? '' : 'S'}`, '#ffd766'] : grantsLabels[c.grants];
      const grantsTag = grantsInfo ? ` · <span style="color:${grantsInfo[1]};">${grantsInfo[0]}</span>` : '';

      return `
        <div class="access-row" data-code="${c.code}">
          <div>
            <div class="access-row-code">${c.code}</div>
            <div class="access-row-meta">${c.type} · created ${fmtDate(c.created_at)}${c.expires_at ? ' · expires ' + fmtDate(c.expires_at) : ''}${c._isUsed ? ' · redeemed ' + fmtDate(c.redeemed_at) : ''}${grantsTag}</div>
            <div class="access-row-meta">Generated by: ${c.generated_by_username || c.generated_by || 'Unknown'}</div>
          </div>
          <span class="access-row-status ${statusClass}">${statusLabel}</span>
          <button type="button" class="access-row-action" data-action="copy">Copy</button>
          ${!c._isUsed ? `<button type="button" class="access-row-action" data-action="delete" title="${useCount ? 'Close: no more uses (who redeemed it stays on record)' : 'Delete this code'}">${useCount ? 'Close' : 'Delete'}</button>` : '<span></span>'}
        </div>
      `;
    }).join('');

    if(countEl) countEl.textContent = `${codes.length} / ${totalForSection}`;

    listEl.querySelectorAll('.access-row').forEach(row => {
      const code = row.dataset.code;
      const copyBtn = row.querySelector('[data-action="copy"]');
      const deleteBtn = row.querySelector('[data-action="delete"]');

      if(copyBtn){
        copyBtn.addEventListener('click', async () => {
          try{ await navigator.clipboard.writeText(code); copyBtn.textContent = 'Copied!'; setTimeout(() => copyBtn.textContent = 'Copy', 1200); }
          catch(e){ /* ignore */ }
        });
      }
      if(deleteBtn){
        deleteBtn.addEventListener('click', async () => {
          if(!confirm(`Delete unused code ${code}?`)) return;
          try{
            const res = await fetch('/api/access/codes/' + encodeURIComponent(code), { method: 'DELETE' });
            if(res.ok) renderAccessCodes();
          } catch(e){ /* ignore */ }
        });
      }
    });
  }

  // Splits allAccessCodes into "Active" (not yet redeemed - includes
  // expired-but-unused, same as before) and "Used" (redeemed), then
  // filters + renders each into its own section.
  function renderCodeSections(){
    const activeCodes = allAccessCodes.filter(c => !c._isUsed);
    const usedCodes = allAccessCodes.filter(c => c._isUsed);

    renderCodesList(
      filterCodes(activeCodes, accessCodesSearchInput ? accessCodesSearchInput.value : ''),
      accessCodesList, accessCodesCountEl, activeCodes.length,
      'No active codes.'
    );
    renderCodesList(
      filterCodes(usedCodes, accessUsedCodesSearchInput ? accessUsedCodesSearchInput.value : ''),
      accessUsedCodesList, accessUsedCodesCountEl, usedCodes.length,
      'No codes have been redeemed yet.'
    );
  }

  async function renderAccessCodes(){
    accessCodesList.innerHTML = '<p class="db-hint">Loading…</p>';
    accessUsedCodesList.innerHTML = '<p class="db-hint">Loading…</p>';
    try{
      const res = await fetch('/api/access/codes');
      if(!res.ok) throw new Error('Failed to load codes.');
      const codes = await res.json();

      // Precompute status flags once per fetch so search rules and row
      // rendering both read the same values.
      allAccessCodes = codes.map(c => {
        // Used = no uses left (a multi-use code stays active until then).
        const maxUses = Math.max(1, Number(c.max_uses) || 1);
        const useCount = Number(c.use_count) || (c.redeemed_by ? 1 : 0);
        const isUsed = useCount >= maxUses;
        const isExpired = !!(c.expires_at && new Date(c.expires_at).getTime() < Date.now() && !isUsed);
        return { ...c, _isUsed: isUsed, _isExpired: isExpired };
      });

      renderCodeSections();
    } catch(e){
      accessCodesList.innerHTML = '<p class="db-hint" style="color:#ff6b6b;">Failed to load codes.</p>';
      accessUsedCodesList.innerHTML = '<p class="db-hint" style="color:#ff6b6b;">Failed to load codes.</p>';
    }
  }

  if(accessCodesSearchInput){
    accessCodesSearchInput.addEventListener('input', renderCodeSections);
  }
  if(accessUsedCodesSearchInput){
    accessUsedCodesSearchInput.addEventListener('input', renderCodeSections);
  }

  function renderUsersList(users){
    if(!users.length){
      accessUsersList.innerHTML = allAccessUsers.length
        ? '<p class="db-hint">No users match your search.</p>'
        : '<p class="db-hint">No one has logged in yet.</p>';
      if(accessUsersCountEl) accessUsersCountEl.textContent = `${users.length} / ${allAccessUsers.length}`;
      return;
    }

    // Bloodweb is included here alongside the general-purpose bundles so
    // every cosmetic renders through the exact same tag/revoke markup
    // it just keeps hitting its own legacy /revoke-bloodweb endpoint
    // under the hood (see revoke-cosmetic handler below), since it still
    // lives on its own has_bloodweb column rather than the cosmetics[] array.
    // Battle Simulations (PLUS) is the same shape of thing again - its
    // own has_battle_sims column, own /revoke-battlesims endpoint
    // included here so it shows up as a tag on the user row too, even
    // though it isn't a cosmetic (it gates the Battle Simulations tab,
    // not an option card).
    const COSMETIC_LABELS = {
      bloodweb: ['BLOODWEB', '#ff5b5b'],
      battlesims: ['PLUS', '#5b9dff'],
      matrixcore: ['MATRIX CORE', '#33ff6b'],
      neonsakura: ['NEON SAKURA', '#ff8fd4'],
      interstellar: ['INTERSTELLAR', '#ffc670'],
      bloodknight: ['BLOOD KNIGHT', '#c23e46'],
      arcanecosmos: ['ARCANE COSMOS', '#a479f2'],
      ancientwilds: ['ANCIENT WILDS', '#9ccf6a'],
      cyberglitch: ['CYBER GLITCH', '#ff2e97'],
      blazingembers: ['BLAZING EMBERS', '#ff7a18'],
      etchedrunes: ['ETCHED RUNES', '#6fb4ff'],
      stormcaller: ['STORMCALLER', '#9feaff'],
      midashoard: ['MIDAS HOARD', '#ffd766'],
      holofoil: ['HOLO FOIL', '#d9c8ff'],
      glacialshatter: ['GLACIAL SHATTER', '#cdefff'],
      abyssaltide: ['ABYSSAL TIDE', '#7ff3ea'],
      solareclipse: ['SOLAR ECLIPSE', '#ffd48a'],
      phantomveil: ['PHANTOM VEIL', '#ddd6ff'],
      clockwork: ['CLOCKWORK', '#e8c07a'],
      toxichazard: ['TOXIC HAZARD', '#d4ff3a'],
      sourcecode: ['SOURCE CODE', '#9cdcfe'],
      inkbrush: ['INK AND BRUSH', '#efe9dc'],
      ironsentinel: ['IRON SENTINEL', '#ffc53d'],
      borealis: ['AURORA BOREALIS', '#6dffc7'],
      lanternfest: ['LANTERN FESTIVAL', '#ffc27a'],
      openingnight: ['OPENING NIGHT', '#fff0d0'],
      origami: ['ORIGAMI', '#ff9a85'],
      sugarrush: ['SUGAR RUSH', '#ff78bf'],
      vinyllounge: ['VINYL LOUNGE', '#ffd48a'],
      chalkboard: ['CHALKBOARD', '#f6e38f'],
      blueprint: ['BLUEPRINT', '#a6e4ff'],
      dune: ['DUNE', '#f5b779'],
      seraphim: ['SERAPHIM', '#ffe39a'],
      zodiac: ['ZODIAC', '#a9dcff'],
      eventhorizon: ['EVENT HORIZON', '#ffc27a'],
      tsukuyomi: ['TSUKUYOMI', '#f5c77e'],
      terrazzo: ['TERRAZZO', '#e8896a'],
      outrun: ['OUTRUN', '#ff2a6d'],
      pharaoh: ['PHARAOH', '#e7b84a'],
      overseer: ['OVERSEER', '#ff3355'],
      prismaticvoid: ['PRISMATIC VOID', '#cdb4ff'],
      koipond: ['KOI POND', '#ff8a3d'],
      fireflymeadow: ['FIREFLY MEADOW', '#f2c14e'],
      butterflygarden: ['BUTTERFLY GARDEN', '#f2a7cf'],
      forestspirits: ['FOREST SPIRITS', '#8fe0b8'],
      cozycats: ['COZY CATS', '#f0a24e'],
      winterbirds: ['WINTER BIRDS', '#a6d4f7'],
      murmuration: ['STARLING MURMURATION', '#f29a5c'],
      glowingtide: ['GLOWING TIDE', '#3fd6ff']
    };

    // Grouped like the Unlocks lists (renderGrantOptions): PLUS first,
    // then the packs by spin tier, Common to Unique, each A-Z.
    const tierGroups = cosmeticTierGroups(Object.keys(COSMETIC_LABELS), key => COSMETIC_LABELS[key][0]);

    accessUsersList.innerHTML = users.map(u => {
      const cosmetics = Array.isArray(u.cosmetics) ? u.cosmetics : [];
      const tag = key => {
        const [label, color] = COSMETIC_LABELS[key];
        const unlocked = key === 'bloodweb' ? !!u.has_bloodweb : key === 'battlesims' ? !!u.has_battle_sims : cosmetics.includes(key);
        return `
          <span class="cosmetic-tag ${unlocked ? 'unlocked' : ''}" style="${unlocked ? `color:${color}; border-color:${color}88;` : ''}">
            ${label}
            ${unlocked ? `<button type="button" class="cosmetic-tag-revoke" data-action="revoke-cosmetic" data-key="${key}" title="Revoke ${label}">✕</button>` : ''}
          </span>
        `;
      };
      const cosmeticTags = tierGroups.map(g =>
        `<span class="cosmetic-tag-group"${g.color ? ` style="--tier-color:${escapeHtml(g.color)}"` : ''}>${escapeHtml(g.label)}</span>` +
        g.keys.map(tag).join('')
      ).join('');

      const shownName = u.display_name && u.display_name !== u.username ? `${u.display_name} (${u.username})` : u.username;
      return `
      <div class="access-row access-row-user${u.banned ? ' access-row-banned' : ''}" data-discord-id="${escapeHtml(u.discord_id)}" data-username="${escapeHtml(u.username)}">
        <div>
          <div class="access-row-code">${escapeHtml(shownName)}</div>
          <div class="access-row-meta">Last login ${fmtDate(u.last_login_at)}${u.banned && u.banned_at ? ` · Banned ${fmtDate(u.banned_at)}` : ''}</div>
          <div class="cosmetic-tag-row">
            ${cosmeticTags}
          </div>
        </div>
        ${u.banned
          ? '<span class="access-row-status status-banned">Banned</span>'
          : `<span class="access-row-status ${u.has_access ? 'status-unused' : 'status-used'}">${u.has_access ? 'Has Access' : 'No Access'}</span>`}
        <button type="button" class="access-row-action" data-action="view-local-builds" title="View this user's synced Local Builds">Local Builds</button>
        ${u.has_access ? '<button type="button" class="access-row-action" data-action="revoke">Revoke</button>' : '<span></span>'}
        ${u.banned
          ? '<button type="button" class="access-row-action" data-action="unban" title="Lift the ban">Unban</button>'
          : '<button type="button" class="access-row-action access-row-action-danger" data-action="ban" title="Ban: the player only sees Access Revoked">Ban</button>'}
      </div>
    `;
    }).join('');

    if(accessUsersCountEl) accessUsersCountEl.textContent = `${users.length} / ${allAccessUsers.length}`;

    accessUsersList.querySelectorAll('[data-action="revoke"]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const row = btn.closest('.access-row');
        const discordId = row.dataset.discordId;
        if(!confirm('Revoke this user\'s access?')) return;
        try{
          const res = await fetch(`/api/access/users/${encodeURIComponent(discordId)}/revoke`, { method: 'POST' });
          if(res.ok) renderAccessUsers();
        } catch(e){ /* ignore */ }
      });
    });

    // Ban / Unban (server/lib/bans.js): a banned player only sees the
    // "Access Revoked" page and their chat sockets are closed.
    accessUsersList.querySelectorAll('[data-action="ban"], [data-action="unban"]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const row = btn.closest('.access-row');
        const discordId = row.dataset.discordId;
        const name = row.dataset.username || 'this user';
        const ban = btn.dataset.action === 'ban';
        if(!confirm(ban ? `Ban ${name}? They will only see "Access Revoked".` : `Unban ${name}?`)) return;
        btn.disabled = true;
        try{
          const res = await fetch(`/api/access/users/${encodeURIComponent(discordId)}/${ban ? 'ban' : 'unban'}`, { method: 'POST' });
          const data = await res.json().catch(() => ({}));
          if(!res.ok){ alert(data.error || 'Failed.'); btn.disabled = false; return; }
          renderAccessUsers();
        } catch(e){
          btn.disabled = false;
        }
      });
    });

    // "Local Builds" button - opens the read-only admin modal showing
    // whatever that user's browser(s) have synced to the server via
    // public/js/11-local-builds.js (see openAdminLocalBuildsModal
    // below). Private per-account data, visible here only because
    // this whole panel is admin-only.
    accessUsersList.querySelectorAll('[data-action="view-local-builds"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const row = btn.closest('.access-row');
        const discordId = row.dataset.discordId;
        const username = row.dataset.username || 'this user';
        openAdminLocalBuildsModal(discordId, username);
      });
    });

    // Single handler for every cosmetic tag's revoke button, Bloodweb
    // included - it just routes to Bloodweb's own dedicated endpoint
    // since that unlock still lives on a separate DB column, not the
    // general cosmetics[] array. Battle Simulations (PLUS) works the
    // same way, routing to its own /revoke-battlesims endpoint.
    accessUsersList.querySelectorAll('[data-action="revoke-cosmetic"]').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const row = btn.closest('.access-row');
        const discordId = row.dataset.discordId;
        const key = btn.dataset.key;
        const label = (COSMETIC_LABELS[key] || [key])[0];
        if(!confirm(`Revoke this user's ${label} cosmetic unlock?`)) return;
        try{
          const url = key === 'bloodweb'
            ? `/api/access/users/${encodeURIComponent(discordId)}/revoke-bloodweb`
            : key === 'battlesims'
            ? `/api/access/users/${encodeURIComponent(discordId)}/revoke-battlesims`
            : `/api/access/users/${encodeURIComponent(discordId)}/revoke-cosmetic/${encodeURIComponent(key)}`;
          const res = await fetch(url, { method: 'POST' });
          if(res.ok) renderAccessUsers();
        } catch(e){ /* ignore */ }
      });
    });
  }

  async function renderAccessUsers(){
    accessUsersList.innerHTML = '<p class="db-hint">Loading…</p>';
    try{
      const res = await fetch('/api/access/users');
      if(!res.ok) throw new Error('Failed to load users.');
      const users = await res.json();

      allAccessUsers = users;
      renderUsersList(filterUsers(allAccessUsers, accessUsersSearchInput ? accessUsersSearchInput.value : ''));
      fillGrantUserSuggestions();
    } catch(e){
      accessUsersList.innerHTML = '<p class="db-hint" style="color:#ff6b6b;">Failed to load users.</p>';
    }
  }

  if(accessUsersSearchInput){
    accessUsersSearchInput.addEventListener('input', () => {
      renderUsersList(filterUsers(allAccessUsers, accessUsersSearchInput.value));
    });
  }

  // ---- Grant directly ----
  // Same grants as a code, applied to one account straight away.
  const accessGrantUserInput = document.getElementById('access-grant-user');
  const accessGrantUserList = document.getElementById('access-grant-user-list');
  const accessGrantWhat = document.getElementById('access-grant-what');
  const accessGrantBtn = document.getElementById('access-grant-btn');
  const accessGrantHint = document.getElementById('access-grant-hint');

  // ---- What a code / grant unlocks: grouped dropdown ----
  // The options themselves come from the Generate form's markup (one
  // list to keep). Shown grouped: Site Access and PLUS first, then the
  // cosmetic packs by spin tier (Admin -> Spins & Rewards), Common to
  // Unique, each group A-Z. Until the tiers load (or if they can't), the
  // packs are one A-Z group. "Grant directly" gets the same list.
  const grantPackKey = v => v === 'bloodweb' ? 'bloodweb' : (v.startsWith('cosmetic:') ? v.slice(9) : null);
  // Pack names as the Shop spells them (SHOP_COSMETICS above).
  const GRANT_LABELS = { access: 'Site Access', battlesims: 'PLUS (Battle Simulations)', bloodweb: 'Bloodweb', spins: 'Spins', 'bundle:supporter': 'Supporter (all 7 Supporter styles)' };
  SHOP_COSMETICS.forEach(c => { GRANT_LABELS['cosmetic:' + c.key] = c.label; });
  const GRANT_OPTIONS = accessCodeGrantsInput
    ? Array.from(accessCodeGrantsInput.options).map(o => ({
        value: o.value,
        label: GRANT_LABELS[o.value] || o.textContent.replace(/\s+Cosmetic$/i, '').trim()
      }))
    : [];

  // Last spin tiers loaded (refreshGrantOptionTiers), shared by the
  // Unlocks lists and the Users list's tags.
  let adminTierData = null;

  // keys: 'battlesims', 'bloodweb' and cosmetic keys -> [{ label, color,
  // keys }] in display order: Features, then tiers Common to Unique
  // (A-Z inside), then anything without a tier.
  function cosmeticTierGroups(keys, labelOf){
    const byLabel = (a, b) => labelOf(a).localeCompare(labelOf(b));
    const features = keys.filter(k => k === 'battlesims' || k === 'access');
    const packs = keys.filter(k => !features.includes(k)).sort(byLabel);
    const groups = [{ label: 'Features', color: '', keys: features }];
    const tiers = adminTierData && adminTierData.tiers;
    if(tiers && tiers.length){
      const packTiers = adminTierData.packTiers || {};
      const codeOnly = tiers.find(t => t.codeOnly);
      const tierOf = k => packTiers[k] || (k === 'bloodweb' && codeOnly ? codeOnly.key : null);
      tiers.forEach(t => groups.push({ label: t.label, color: t.color || '', keys: packs.filter(k => tierOf(k) === t.key) }));
      groups.push({ label: 'Other', color: '', keys: packs.filter(k => !tiers.some(t => t.key === tierOf(k))) });
    } else {
      groups.push({ label: 'Packs', color: '', keys: packs });
    }
    return groups.filter(g => g.keys.length);
  }

  function renderGrantOptions(tiers, packTiers){
    if(tiers && tiers.length){
      const changed = !adminTierData;
      adminTierData = { tiers, packTiers };
      // the Users list was drawn before the tiers arrived: regroup it
      if(changed && accessUsersList && allAccessUsers && allAccessUsers.length){
        renderUsersList(filterUsers(allAccessUsers, accessUsersSearchInput ? accessUsersSearchInput.value : ''));
      }
    }
    const byLabel = (a, b) => a.label.localeCompare(b.label);
    const features = GRANT_OPTIONS.filter(o => !grantPackKey(o.value));
    const packs = GRANT_OPTIONS.filter(o => grantPackKey(o.value)).sort(byLabel);
    const groups = [{ label: 'Features', options: features }];
    if(tiers && tiers.length){
      const codeOnly = tiers.find(t => t.codeOnly);
      const tierOf = o => {
        const key = grantPackKey(o.value);
        if(packTiers[key]) return packTiers[key];
        return key === 'bloodweb' && codeOnly ? codeOnly.key : null;
      };
      tiers.forEach(t => groups.push({ label: t.label + ' packs', options: packs.filter(o => tierOf(o) === t.key) }));
      groups.push({ label: 'Other packs', options: packs.filter(o => !tiers.some(t => t.key === tierOf(o))) });
    } else {
      groups.push({ label: 'Cosmetic packs', options: packs });
    }
    const html = groups.filter(g => g.options.length).map(g =>
      `<optgroup label="${escapeHtml(g.label)}">` +
      g.options.map(o => `<option value="${escapeHtml(o.value)}">${escapeHtml(o.label)}</option>`).join('') +
      '</optgroup>'
    ).join('');
    [accessCodeGrantsInput, accessGrantWhat].forEach(sel => {
      if(!sel) return;
      const keep = sel.value;
      sel.innerHTML = html;
      sel.value = GRANT_OPTIONS.some(o => o.value === keep) ? keep : 'access';
    });
  }
  renderGrantOptions(null, {});

  async function refreshGrantOptionTiers(){
    try{
      const res = await fetch('/api/spins/settings');
      if(!res.ok) return;
      const data = await res.json();
      renderGrantOptions(Array.isArray(data.tiers) ? data.tiers : [], data.packTiers || {});
    } catch(e){ /* keeps the plain A-Z list */ }
  }

  function fillGrantUserSuggestions(){
    if(!accessGrantUserList) return;
    accessGrantUserList.innerHTML = (allAccessUsers || [])
      .map(u => `<option value="${escapeHtml(u.username || u.discord_id)}">${escapeHtml(u.discord_id)}</option>`)
      .join('');
  }

  // Accepts a username picked from the suggestions or a raw Discord ID.
  function resolveGrantUser(value){
    const v = String(value || '').trim();
    if(!v) return null;
    const users = allAccessUsers || [];
    const byId = users.find(u => u.discord_id === v);
    if(byId) return byId;
    const lower = v.toLowerCase();
    const byName = users.find(u => (u.username || '').toLowerCase() === lower);
    if(byName) return byName;
    if(/^\d{5,25}$/.test(v)) return { discord_id: v, username: v };
    return null;
  }

  function setGrantHint(text, isError){
    if(!accessGrantHint) return;
    accessGrantHint.textContent = text;
    accessGrantHint.style.color = isError ? '#ff6b6b' : '';
  }

  if(accessGrantBtn){
    accessGrantBtn.addEventListener('click', async () => {
      const user = resolveGrantUser(accessGrantUserInput && accessGrantUserInput.value);
      if(!user){
        setGrantHint('Unknown user.', true);
        return;
      }
      const grants = accessGrantWhat ? accessGrantWhat.value : 'access';
      const label = accessGrantWhat && accessGrantWhat.selectedOptions[0]
        ? accessGrantWhat.selectedOptions[0].textContent.trim()
        : grants;

      accessGrantBtn.disabled = true;
      setGrantHint('Granting…', false);
      try{
        const res = await fetch(`/api/access/users/${encodeURIComponent(user.discord_id)}/grant`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ grants })
        });
        const data = await res.json().catch(() => ({}));
        if(!res.ok){
          setGrantHint(data.error || 'Grant failed.', true);
          return;
        }
        setGrantHint(`Granted ${label} to ${user.username || user.discord_id}.`, false);
        if(accessGrantUserInput) accessGrantUserInput.value = '';
        renderAccessUsers();
      } catch(e){
        setGrantHint('Could not reach the server.', true);
      } finally {
        accessGrantBtn.disabled = false;
      }
    });
  }

  // ---- Grant spins ----
  // Adds cosmetic spins (server/routes/spins.js) to one account, or to
  // every account. Uses the same user suggestions as Grant directly.
  const spinGrantUserInput = document.getElementById('spin-grant-user');
  const spinGrantAmount = document.getElementById('spin-grant-amount');
  const spinGrantBtn = document.getElementById('spin-grant-btn');
  const spinGrantAllBtn = document.getElementById('spin-grant-all-btn');
  const spinGrantHint = document.getElementById('spin-grant-hint');

  function setSpinGrantHint(text, isError){
    if(!spinGrantHint) return;
    spinGrantHint.textContent = text;
    spinGrantHint.style.color = isError ? '#ff6b6b' : '';
  }

  function readSpinAmount(){
    const n = Number(spinGrantAmount && spinGrantAmount.value);
    return Number.isInteger(n) && n >= 1 && n <= 1000 ? n : null;
  }

  async function postSpinGrant(url, amount){
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount })
    });
    const data = await res.json().catch(() => ({}));
    if(!res.ok) throw new Error(data.error || 'Grant failed.');
    return data;
  }

  function setSpinGrantBusy(busy){
    if(spinGrantBtn) spinGrantBtn.disabled = busy;
    if(spinGrantAllBtn) spinGrantAllBtn.disabled = busy;
  }

  if(spinGrantBtn){
    spinGrantBtn.addEventListener('click', async () => {
      const user = resolveGrantUser(spinGrantUserInput && spinGrantUserInput.value);
      if(!user){ setSpinGrantHint('Unknown user.', true); return; }
      const amount = readSpinAmount();
      if(!amount){ setSpinGrantHint('Spins: 1-1000.', true); return; }
      setSpinGrantBusy(true);
      setSpinGrantHint('Granting…', false);
      try{
        const data = await postSpinGrant(`/api/access/users/${encodeURIComponent(user.discord_id)}/spins`, amount);
        setSpinGrantHint(`Granted ${amount} to ${user.username || user.discord_id}. Now ${data.spins}.`, false);
        if(spinGrantUserInput) spinGrantUserInput.value = '';
      } catch(e){
        setSpinGrantHint(e.message === 'Failed to fetch' ? 'Could not reach the server.' : e.message, true);
      } finally {
        setSpinGrantBusy(false);
      }
    });
  }

  if(spinGrantAllBtn){
    spinGrantAllBtn.addEventListener('click', async () => {
      const amount = readSpinAmount();
      if(!amount){ setSpinGrantHint('Spins: 1-1000.', true); return; }
      // No undo, same as the other everyone-at-once actions.
      if(!confirm(`Grant ${amount} spin${amount === 1 ? '' : 's'} to every account?`)) return;
      setSpinGrantBusy(true);
      setSpinGrantHint('Granting…', false);
      try{
        const data = await postSpinGrant('/api/access/spins-all', amount);
        setSpinGrantHint(`Granted ${amount} to ${data.affected} accounts.`, false);
      } catch(e){
        setSpinGrantHint(e.message === 'Failed to fetch' ? 'Could not reach the server.' : e.message, true);
      } finally {
        setSpinGrantBusy(false);
      }
    });
  }

  // ---- Introduction numbers (Admin -> Site -> Introduction) ----
  // The fact strip on /introduction, and "All N species" above it
  // (server/lib/intro-stats.js). Saved all four at once.
  const introStatInputs = Array.from(document.querySelectorAll('#intro-stats-grid input[data-stat]'));
  const introStatsSaveBtn = document.getElementById('intro-stats-save-btn');
  const introStatsHint = document.getElementById('intro-stats-hint');
  let introStatsDefaultsText = '';

  function setIntroStatsHint(text, color){
    if(!introStatsHint) return;
    introStatsHint.textContent = text;
    introStatsHint.style.color = color || '';
  }

  function fillIntroStats(stats){
    introStatInputs.forEach(el => {
      const v = stats ? stats[el.dataset.stat] : undefined;
      el.value = Number.isInteger(v) ? v : '';
    });
  }

  async function refreshIntroStatsPanel(){
    if(!introStatsSaveBtn) return;
    try{
      const res = await fetch('/api/site-settings/intro-stats');
      const data = await res.json().catch(() => ({}));
      if(!res.ok) throw new Error(data.error || 'Request failed (' + res.status + ')');
      fillIntroStats(data.stats);
      if(Array.isArray(data.fields)) introStatsDefaultsText = 'Defaults ' + data.fields.map(f => f.def).join(' / ') + '.';
      setIntroStatsHint(introStatsDefaultsText);
    } catch(e){
      setIntroStatsHint("Couldn't load - " + (e.message || 'unknown error'), '#ff6b6b');
    }
  }

  if(introStatsSaveBtn){
    introStatsSaveBtn.addEventListener('click', async () => {
      // Empty fields go as null so the server reports them instead of
      // Number('') quietly saving a 0.
      const body = {};
      introStatInputs.forEach(el => {
        body[el.dataset.stat] = el.value.trim() === '' ? null : Number(el.value);
      });
      introStatsSaveBtn.disabled = true;
      setIntroStatsHint('Saving…');
      try{
        const res = await fetch('/api/site-settings/intro-stats', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        });
        const data = await res.json().catch(() => ({}));
        if(!res.ok) throw new Error(data.error || 'Request failed (' + res.status + ')');
        fillIntroStats(data.stats);
        setIntroStatsHint('Saved.', '#3ddc6f');
      } catch(e){
        setIntroStatsHint(e.message === 'Failed to fetch' ? 'Could not reach the server.' : e.message, '#ff6b6b');
      } finally {
        introStatsSaveBtn.disabled = false;
      }
    });
  }

  // ---- Spin settings (Admin -> Site -> Spins) ----
  // server/lib/spin-settings.js. The weekly payout reads these when a
  // week is settled, so a change applies from the next Monday.
  //
  // Tiers board: one column per tier (Common -> Mythic) with its chance
  // per spin, and the packs in it as chips (weight inside the tier).
  // Packs move between tiers by drag and drop (mouse), or with the
  // small tier select on each chip (touch, keyboard). Everything is
  // read back from the DOM on Save, so what is on screen is what saves.
  const spinSetInputs = {
    r1: document.getElementById('spin-set-r1'),
    r2: document.getElementById('spin-set-r2'),
    r3: document.getElementById('spin-set-r3'),
    price: document.getElementById('spin-set-price')
  };
  const spinPraiseInputs = Array.from(document.querySelectorAll('#spin-praise-grid input[data-amount]'));
  const spinSpinInputs = Array.from(document.querySelectorAll('#spin-spins-grid input[data-spins]'));
  const spinOddsSummary = document.getElementById('spin-odds-summary');
  const spinTierBoard = document.getElementById('spin-tier-board');
  const spinSettingsSaveBtn = document.getElementById('spin-settings-save-btn');
  const spinSettingsHint = document.getElementById('spin-settings-hint');
  let spinSettingsDefaultsText = '';
  let spinTiers = [];   // [{ key, label, color }]
  let spinPacks = [];   // [{ key, label }]

  const spinFmt = n => (Math.round(n * 100) / 100).toString();
  const spinVal = el => el && el.value.trim() !== '' ? Number(el.value) : NaN;

  function setSpinSettingsHint(text, color){
    if(!spinSettingsHint) return;
    spinSettingsHint.textContent = text;
    spinSettingsHint.style.color = color || '';
  }

  // Tiers a spin can land on (all but the code-only one).
  function rolledSpinTiers(){ return spinTiers.filter(t => !t.codeOnly); }
  function tierChanceInput(tier){ return spinTierBoard && spinTierBoard.querySelector(`input[data-tier-chance="${tier}"]`); }
  function tierList(tier){ return spinTierBoard && spinTierBoard.querySelector(`.spin-tier-list[data-tier="${tier}"]`); }
  function chipFor(key){ return spinTierBoard && spinTierBoard.querySelector(`.spin-pack-chip[data-pack="${key}"]`); }

  // Columns and chips, built from the server's lists so a new pack or
  // tier shows up here without touching this file.
  function renderSpinTierBoard(tiers, packs){
    if(!spinTierBoard) return;
    spinTiers = tiers;
    spinPacks = packs;
    // The code-only tier (Unique) has no chance or duplicate Praise:
    // its packs are never rolled or sold, only unlocked by a code.
    spinTierBoard.innerHTML = tiers.map(t => t.codeOnly ? `
      <section class="spin-tier-col spin-tier-col-code" data-tier="${escapeHtml(t.key)}" style="--tier-color:${escapeHtml(t.color)};">
        <header class="spin-tier-head">
          <span class="spin-tier-name">${escapeHtml(t.label)}</span>
          <span class="spin-tier-code-tag">Code only</span>
        </header>
        <p class="spin-tier-sum" data-tier-sum="${escapeHtml(t.key)}"></p>
        <div class="spin-tier-list" data-tier="${escapeHtml(t.key)}"></div>
      </section>` : `
      <section class="spin-tier-col" data-tier="${escapeHtml(t.key)}" style="--tier-color:${escapeHtml(t.color)};">
        <header class="spin-tier-head">
          <span class="spin-tier-name">${escapeHtml(t.label)}</span>
          <label class="spin-tier-chance">
            <input type="number" min="0" max="100" step="0.01" class="login-input" data-tier-chance="${escapeHtml(t.key)}" aria-label="${escapeHtml(t.label)} chance per spin (%)">
            <span>%</span>
          </label>
        </header>
        <label class="spin-tier-dup" title="Praise for salvaging a ${escapeHtml(t.label)} style in the Inventory">
          <span>Salvage</span>
          <input type="number" min="0" max="100000" step="1" class="login-input" data-tier-dup="${escapeHtml(t.key)}" aria-label="${escapeHtml(t.label)} duplicate Praise">
          <span>Praise</span>
        </label>
        <p class="spin-tier-sum" data-tier-sum="${escapeHtml(t.key)}"></p>
        <div class="spin-tier-list" data-tier="${escapeHtml(t.key)}"></div>
      </section>
    `).join('');
    const options = tiers.map(t => `<option value="${escapeHtml(t.key)}">${escapeHtml(t.label)}</option>`).join('');
    packs.forEach(p => {
      const chip = document.createElement('div');
      chip.className = 'spin-pack-chip' + (p.locked ? ' is-locked' : '');
      // A locked pack (Source Code) is code only for good: it can't
      // leave the Unique column.
      chip.draggable = !p.locked;
      chip.dataset.pack = p.key;
      if(p.locked) chip.title = 'Code only: always Unique';
      chip.innerHTML = `
        <span class="spin-pack-grip" aria-hidden="true">⋮⋮</span>
        <span class="spin-pack-name">${escapeHtml(p.label)}</span>
        <input type="number" min="0" max="1000" step="1" class="login-input spin-weight-input" aria-label="${escapeHtml(p.label)} weight">
        <select class="login-input spin-pack-tier" aria-label="${escapeHtml(p.label)} tier">${options}</select>
        <span class="spin-weight-share"></span>
      `;
      if(p.locked) chip.querySelector('.spin-pack-tier').disabled = true;
      tierList(tiers[0].key).appendChild(chip);
    });
  }

  function placeChip(key, tier){
    const chip = chipFor(key), list = tierList(tier);
    if(!chip || !list) return;
    list.appendChild(chip);
    const sel = chip.querySelector('.spin-pack-tier');
    if(sel) sel.value = tier;
  }

  // Live shares from the form as typed: per tier its packs' total
  // chance, per pack "x% of tier, y% per spin".
  function updateSpinTierShares(){
    if(!spinTierBoard) return;
    spinTiers.forEach(t => {
      const chips = Array.from(tierList(t.key).querySelectorAll('.spin-pack-chip'));
      if(t.codeOnly){
        chips.forEach(c => { c.querySelector('.spin-weight-share').textContent = 'code'; });
        const sum = spinTierBoard.querySelector(`[data-tier-sum="${t.key}"]`);
        sum.textContent = chips.length ? `${chips.length} pack${chips.length === 1 ? '' : 's'} · not in spins or Shop` : 'Not in spins or Shop';
        sum.classList.remove('is-bad');
        return;
      }
      const chance = spinVal(tierChanceInput(t.key));
      const weights = chips.map(c => { const n = spinVal(c.querySelector('.spin-weight-input')); return Number.isInteger(n) && n >= 0 ? n : NaN; });
      const valid = weights.every(Number.isFinite);
      const total = valid ? weights.reduce((a, b) => a + b, 0) : 0;
      chips.forEach((c, i) => {
        const out = c.querySelector('.spin-weight-share');
        if(!valid || total <= 0){ out.textContent = '-'; return; }
        const share = weights[i] / total * 100;
        out.textContent = Number.isFinite(chance) ? `${spinFmt(share)}% · ${spinFmt(share * chance / 100)}%/spin` : `${spinFmt(share)}%`;
      });
      const sum = spinTierBoard.querySelector(`[data-tier-sum="${t.key}"]`);
      const empty = !chips.length || (valid && total <= 0);
      sum.textContent = empty ? (chance > 0 ? 'No pack to give' : 'Empty') : `${chips.length} pack${chips.length === 1 ? '' : 's'}`;
      sum.classList.toggle('is-bad', empty && chance > 0);
    });
    updateSpinOddsSummary();
  }

  // Live "where a spin goes" line: packs (all tiers), Praise, nothing,
  // and what the prizes pay back on average against the price.
  function updateSpinOddsSummary(){
    if(!spinOddsSummary) return;
    const tierPcts = rolledSpinTiers().map(t => spinVal(tierChanceInput(t.key)));
    const prizes = spinPraiseInputs.map(el => ({ amount: Number(el.dataset.amount), pct: spinVal(el) }));
    const spinPrizes = spinSpinInputs.map(el => ({ amount: Number(el.dataset.spins), pct: spinVal(el) }));
    if(tierPcts.some(n => !Number.isFinite(n)) || prizes.some(p => !Number.isFinite(p.pct)) || spinPrizes.some(p => !Number.isFinite(p.pct))){
      spinOddsSummary.textContent = '';
      return;
    }
    const pack = tierPcts.reduce((a, b) => a + b, 0);
    const praisePct = prizes.reduce((t, p) => t + p.pct, 0);
    const spinPct = spinPrizes.reduce((t, p) => t + p.pct, 0);
    const lose = 100 - pack - praisePct - spinPct;
    const back = prizes.reduce((t, p) => t + p.amount * p.pct / 100, 0);
    const spinsBack = spinPrizes.reduce((t, p) => t + p.amount * p.pct / 100, 0);
    const price = spinVal(spinSetInputs.price);
    let text = `Pack ${spinFmt(pack)}% · Praise ${spinFmt(praisePct)}% · Spins ${spinFmt(spinPct)}% · No luck ${spinFmt(lose)}% · ` +
      `avg ${spinFmt(back)} Praise + ${spinFmt(spinsBack)} Spins back per spin`;
    if(Number.isFinite(price) && price > 0) text += ` (${spinFmt((back + spinsBack * price) / price * 100)}% of price)`;
    spinOddsSummary.textContent = text;
    spinOddsSummary.style.color = lose < 0 ? '#ff6b6b' : '';
  }

  if(spinTierBoard){
    spinTierBoard.addEventListener('input', updateSpinTierShares);
    spinTierBoard.addEventListener('change', e => {
      const sel = e.target.closest('.spin-pack-tier');
      if(!sel) return;
      placeChip(sel.closest('.spin-pack-chip').dataset.pack, sel.value);
      updateSpinTierShares();
    });
    // Drag and drop (mouse). Inputs inside a chip stay usable: a drag
    // only starts from the chip itself, not from its fields.
    let dragKey = null;
    spinTierBoard.addEventListener('dragstart', e => {
      const chip = e.target.closest && e.target.closest('.spin-pack-chip');
      if(!chip || e.target.closest('input, select')){ e.preventDefault(); return; }
      dragKey = chip.dataset.pack;
      chip.classList.add('is-dragging');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', dragKey);
    });
    spinTierBoard.addEventListener('dragend', () => {
      spinTierBoard.querySelectorAll('.is-dragging, .is-drop').forEach(el => el.classList.remove('is-dragging', 'is-drop'));
      dragKey = null;
    });
    spinTierBoard.addEventListener('dragover', e => {
      const col = e.target.closest('.spin-tier-col');
      if(!col || !dragKey) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      spinTierBoard.querySelectorAll('.spin-tier-col.is-drop').forEach(c => { if(c !== col) c.classList.remove('is-drop'); });
      col.classList.add('is-drop');
    });
    spinTierBoard.addEventListener('dragleave', e => {
      const col = e.target.closest('.spin-tier-col');
      if(col && !col.contains(e.relatedTarget)) col.classList.remove('is-drop');
    });
    spinTierBoard.addEventListener('drop', e => {
      const col = e.target.closest('.spin-tier-col');
      if(!col || !dragKey) return;
      e.preventDefault();
      const dragged = chipFor(dragKey);
      if(dragged && dragged.classList.contains('is-locked')) return;
      // Dropped on another chip: goes in front of it; else at the end.
      const before = e.target.closest('.spin-pack-chip');
      placeChip(dragKey, col.dataset.tier);
      if(before && before.dataset.pack !== dragKey) before.parentNode.insertBefore(chipFor(dragKey), before);
      col.classList.remove('is-drop');
      updateSpinTierShares();
    });
  }
  spinPraiseInputs.forEach(el => el.addEventListener('input', updateSpinOddsSummary));
  spinSpinInputs.forEach(el => el.addEventListener('input', updateSpinOddsSummary));
  if(spinSetInputs.price) spinSetInputs.price.addEventListener('input', updateSpinOddsSummary);

  function fillSpinSettings(data){
    const packs = Array.isArray(data.packs) ? data.packs : [];
    const tiers = Array.isArray(data.tiers) ? data.tiers : [];
    const sameBoard = tiers.length === spinTiers.length && packs.length === spinPacks.length &&
      tiers.every((t, i) => t.key === spinTiers[i].key) && packs.every((p, i) => p.key === spinPacks[i].key);
    if(!sameBoard && tiers.length) renderSpinTierBoard(tiers, packs);
    const packTiers = data.packTiers || {};
    const weights = data.packWeights || {};
    spinPacks.forEach(p => {
      placeChip(p.key, packTiers[p.key] || spinTiers[0].key);
      const w = chipFor(p.key).querySelector('.spin-weight-input');
      w.value = Number.isInteger(weights[p.key]) ? weights[p.key] : '';
    });
    const tierPct = data.tierChancePercent || {};
    rolledSpinTiers().forEach(t => {
      const el = tierChanceInput(t.key);
      if(el) el.value = Number.isFinite(tierPct[t.key]) ? tierPct[t.key] : '';
    });
    if(spinSetInputs.price) spinSetInputs.price.value = Number.isInteger(data.spinPrice) ? data.spinPrice : '';
    const spinPct = data.spinChancePercent || {};
    spinSpinInputs.forEach(el => {
      const v = spinPct[el.dataset.spins];
      el.value = Number.isFinite(v) ? v : '';
    });
    const praisePct = data.praiseChancePercent || {};
    spinPraiseInputs.forEach(el => {
      const v = praisePct[el.dataset.amount];
      el.value = Number.isFinite(v) ? v : '';
    });
    const dupByTier = data.duplicatePraiseByTier || {};
    rolledSpinTiers().forEach(t => {
      const el = spinTierBoard && spinTierBoard.querySelector(`input[data-tier-dup="${t.key}"]`);
      if(el) el.value = Number.isInteger(dupByTier[t.key]) ? dupByTier[t.key] : '';
    });
    [1, 2, 3].forEach(r => {
      const el = spinSetInputs['r' + r];
      if(el) el.value = data.spinsByRank[r];
    });
    const d = data.defaults;
    if(d){
      const tp = d.tierChancePercent || {};
      spinSettingsDefaultsText = `Defaults: tiers ${rolledSpinTiers().map(t => tp[t.key] + '%').join(' / ')}, ` +
        `duplicate ${rolledSpinTiers().map(t => (d.duplicatePraiseByTier || {})[t.key]).join(' / ')}, spins ${d.spinsByRank[1]}-${d.spinsByRank[2]}-${d.spinsByRank[3]}, weight ${d.packWeight} each` +
        (d.praiseChancePercent ? `, prizes ${[5, 20, 50, 100].map(a => d.praiseChancePercent[a] + '%').join(' / ')}${d.spinChancePercent ? `, spin prizes ${[1, 2, 3].map(a => d.spinChancePercent[a] + '%').join(' / ')}` : ''}, price ${d.spinPrice}.` : '.');
    }
    updateSpinTierShares();
  }

  async function refreshSpinSettingsPanel(){
    if(!spinSettingsSaveBtn) return;
    try{
      const res = await fetch('/api/spins/settings');
      const data = await res.json().catch(() => ({}));
      if(!res.ok) throw new Error(data.error || 'Request failed (' + res.status + ')');
      fillSpinSettings(data);
      setSpinSettingsHint(spinSettingsDefaultsText);
    } catch(e){
      setSpinSettingsHint("Couldn't load - " + (e.message || 'unknown error'), '#ff6b6b');
    }
  }

  if(spinSettingsSaveBtn){
    spinSettingsSaveBtn.addEventListener('click', async () => {
      const body = {
        tierChancePercent: Object.fromEntries(rolledSpinTiers().map(t => [t.key, spinVal(tierChanceInput(t.key))])),
        duplicatePraiseByTier: Object.fromEntries(rolledSpinTiers().map(t => [t.key, spinVal(spinTierBoard.querySelector(`input[data-tier-dup="${t.key}"]`))])),
        spinsByRank: { 1: spinVal(spinSetInputs.r1), 2: spinVal(spinSetInputs.r2), 3: spinVal(spinSetInputs.r3) },
        packTiers: Object.fromEntries(spinPacks.map(p => [p.key, chipFor(p.key).closest('.spin-tier-list').dataset.tier])),
        packWeights: Object.fromEntries(spinPacks.map(p => [p.key, spinVal(chipFor(p.key).querySelector('.spin-weight-input'))])),
        praiseChancePercent: Object.fromEntries(spinPraiseInputs.map(el => [el.dataset.amount, spinVal(el)])),
        spinChancePercent: Object.fromEntries(spinSpinInputs.map(el => [el.dataset.spins, spinVal(el)])),
        spinPrice: spinVal(spinSetInputs.price)
      };
      spinSettingsSaveBtn.disabled = true;
      setSpinSettingsHint('Saving…');
      try{
        const res = await fetch('/api/spins/settings', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        });
        const data = await res.json().catch(() => ({}));
        if(!res.ok) throw new Error(data.error || 'Request failed (' + res.status + ')');
        fillSpinSettings(data);
        if(shopPricesLoaded) renderShopPriceGroups(Array.isArray(data.tiers) ? data.tiers : [], data.packTiers || {});
        setSpinSettingsHint('Saved.', '#3ddc6f');
      } catch(e){
        setSpinSettingsHint(e.message === 'Failed to fetch' ? 'Could not reach the server.' : e.message, '#ff6b6b');
      } finally {
        spinSettingsSaveBtn.disabled = false;
      }
    });
  }

  // ---- Daily Login Reward (Admin -> Site) ----
  // server/lib/daily-reward.js via /api/site-settings/daily-reward.
  // Seven rows, Day 1..7; x2 once the streak passes Day 7.
  const DAILY_REWARD_DAYS = 7;
  const dailyRewardTable = document.getElementById('daily-reward-table');
  const dailyRewardSaveBtn = document.getElementById('daily-reward-save-btn');
  const dailyRewardHint = document.getElementById('daily-reward-hint');
  const dailyRewardInputs = [];
  const dailyRewardMaxMult = document.getElementById('daily-reward-max-mult');
  if(dailyRewardTable){
    for(let i = 0; i < DAILY_REWARD_DAYS; i++){
      const label = document.createElement('span');
      label.className = 'daily-reward-day';
      label.textContent = 'Day ' + (i + 1);
      const mk = (kind, max) => {
        const input = document.createElement('input');
        input.type = 'number';
        input.className = 'login-input';
        input.min = '0'; input.max = String(max); input.step = '1';
        input.setAttribute('aria-label', 'Day ' + (i + 1) + ' ' + kind);
        return input;
      };
      const spins = mk('Spins', 100), praise = mk('Praise', 100000);
      dailyRewardTable.append(label, spins, praise);
      dailyRewardInputs.push({ spins, praise });
    }
  }
  function fillDailyReward(data){
    const days = data && Array.isArray(data.days) ? data.days : [];
    if(dailyRewardMaxMult) dailyRewardMaxMult.value = data && Number.isInteger(data.maxMultiplier) ? data.maxMultiplier : 0;
    dailyRewardInputs.forEach((row, i) => {
      const d = days[i] || {};
      row.spins.value = d.spins ?? 0;
      row.praise.value = d.praise ?? 0;
    });
  }
  function setDailyRewardHint(text, color){
    if(!dailyRewardHint) return;
    dailyRewardHint.textContent = text;
    dailyRewardHint.style.color = color || '';
  }
  async function refreshDailyRewardPanel(){
    if(!dailyRewardSaveBtn) return;
    try{
      const res = await fetch('/api/site-settings/daily-reward', { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if(!res.ok) throw new Error(data.error || 'Request failed (' + res.status + ')');
      fillDailyReward(data);
      setDailyRewardHint('');
    } catch(e){
      setDailyRewardHint("Couldn't load - " + (e.message || 'unknown error'), '#ff6b6b');
    }
  }
  if(dailyRewardSaveBtn){
    dailyRewardSaveBtn.addEventListener('click', async () => {
      dailyRewardSaveBtn.disabled = true;
      setDailyRewardHint('Saving…');
      try{
        const res = await fetch('/api/site-settings/daily-reward', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            days: dailyRewardInputs.map(r => ({ spins: spinVal(r.spins), praise: spinVal(r.praise) })),
            maxMultiplier: spinVal(dailyRewardMaxMult)
          })
        });
        const data = await res.json().catch(() => ({}));
        if(!res.ok) throw new Error(data.error || 'Request failed (' + res.status + ')');
        fillDailyReward(data);
        setDailyRewardHint('Saved.', '#3ddc6f');
      } catch(e){
        setDailyRewardHint(e.message === 'Failed to fetch' ? 'Could not reach the server.' : e.message, '#ff6b6b');
      } finally {
        dailyRewardSaveBtn.disabled = false;
      }
    });
  }

  // Traffic card: visits this month / last 24h and who is online.
  async function refreshVisitStats(){
    const set = (id, text) => { const el = document.getElementById(id); if(el) el.textContent = text; };
    try{
      const res = await fetch('/api/presence/stats', { cache: 'no-store' });
      if(!res.ok) throw new Error();
      const d = await res.json();
      set('admin-visits-month', d.visitsThisMonth.toLocaleString());
      // unique = logged-in players (Discord id); not logged in = other browsers
      set('admin-visits-month-unique', `${d.uniqueThisMonth.toLocaleString()} players · ${d.guestsThisMonth.toLocaleString()} not logged in`);
      set('admin-visits-day', d.visitsLast24h.toLocaleString());
      set('admin-visits-day-unique', `${d.uniqueLast24h.toLocaleString()} players · ${d.guestsLast24h.toLocaleString()} not logged in`);
      set('admin-visits-online', d.online.toLocaleString());
      renderOnlineList(d.onlinePlayers || [], d.onlineGuests || 0);
    } catch(e){
      ['admin-visits-month', 'admin-visits-day', 'admin-visits-online'].forEach(id => set(id, '?'));
    }
  }

  // Online now: one chip per logged-in player (avatar, name, how long
  // since the last heartbeat), then the not-logged-in count.
  function renderOnlineList(players, guests){
    const box = document.getElementById('admin-online-list');
    if(!box) return;
    box.replaceChildren();
    const head = document.createElement('p');
    head.className = 'admin-online-head';
    head.textContent = players.length || guests
      ? `Online now · ${players.length} logged in${guests ? ` · ${guests} not logged in` : ''}`
      : 'Nobody online right now.';
    box.appendChild(head);
    if(!players.length) return;
    const list = document.createElement('div');
    list.className = 'admin-online-chips';
    const now = Date.now();
    players.forEach(p => {
      const chip = document.createElement('span');
      chip.className = 'admin-online-chip';
      chip.title = `${p.username ? '@' + p.username + ' · ' : ''}${p.discordId}`;
      if(p.avatar && /^[a-z0-9_]+$/i.test(p.avatar)){
        const img = document.createElement('img');
        img.className = 'admin-online-avatar';
        img.alt = '';
        img.loading = 'lazy';
        img.src = `https://cdn.discordapp.com/avatars/${encodeURIComponent(p.discordId)}/${p.avatar}.png?size=32`;
        chip.appendChild(img);
      } else {
        const dot = document.createElement('span');
        dot.className = 'admin-online-dot';
        chip.appendChild(dot);
      }
      const name = document.createElement('span');
      name.textContent = p.name;
      const ago = document.createElement('span');
      ago.className = 'admin-online-ago';
      const s = Math.max(0, Math.round((now - p.lastSeen) / 1000));
      ago.textContent = s < 60 ? 'now' : `${Math.round(s / 60)}m`;
      chip.append(name, ago);
      list.appendChild(chip);
    });
    box.appendChild(list);
  }

  function refreshAccessPanel(){
    refreshVisitStats();
    renderAccessCodes();
    renderAccessUsers();
  }

  // =========================================================
  // ADMIN PANEL - VIEW A USER'S SYNCED LOCAL BUILDS
  // =========================================================
  // Read-only: lets an admin look at (and load into their OWN
  // Equipment tab, e.g. to help someone recover a build) whatever a
  // given Discord user's browser(s) have synced to the server via
  // public/js/11-local-builds.js. Backed by
  // GET /api/local-builds/admin/:discordId (admin-only, never exposes
  // one user's builds to another regular user).

  const adminLocalBuildsOverlay = document.getElementById('admin-local-builds-overlay');
  const adminLocalBuildsClose = document.getElementById('admin-local-builds-close');
  const adminLocalBuildsTitle = document.getElementById('admin-local-builds-title');
  const adminLocalBuildsSubhead = document.getElementById('admin-local-builds-subhead');
  const adminLocalBuildsList = document.getElementById('admin-local-builds-list');
  const adminLocalBuildsLoading = document.getElementById('admin-local-builds-loading');
  const adminLocalBuildsErrorEl = document.getElementById('admin-local-builds-error');
  const adminLocalBuildsErrorDetail = document.getElementById('admin-local-builds-error-detail');
  const adminLocalBuildsNone = document.getElementById('admin-local-builds-none');
  const adminLocalBuildCardTemplate = document.getElementById('admin-local-build-card-template');

  function closeAdminLocalBuildsModal(){
    if(adminLocalBuildsOverlay) adminLocalBuildsOverlay.classList.remove('open');
  }
  if(adminLocalBuildsClose) adminLocalBuildsClose.addEventListener('click', closeAdminLocalBuildsModal);
  if(adminLocalBuildsOverlay){
    adminLocalBuildsOverlay.addEventListener('click', (e) => {
      if(e.target === adminLocalBuildsOverlay) closeAdminLocalBuildsModal();
    });
  }
  document.addEventListener('keydown', (e) => {
    if(e.key === 'Escape' && adminLocalBuildsOverlay && adminLocalBuildsOverlay.classList.contains('open')) closeAdminLocalBuildsModal();
  });

  function renderAdminLocalBuildCard(build){
    const frag = adminLocalBuildCardTemplate.content.cloneNode(true);
    const card = frag.querySelector('.local-build-card');

    card.querySelector('.local-build-card-name').textContent = build.name || 'Untitled Build';
    const masteryEl = card.querySelector('.local-build-card-mastery');
    masteryEl.textContent = build.mastery || '';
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

    // formatSavedDate / renderEffectsSummary / renderMasteryTagsSummary
    // are the exact functions used for the Local Builds tab and the
    // Builder Profile modal (defined in 11-local-builds.js, which
    // loads after this file - safe to call here since this only runs
    // on a later user click, well after all app scripts have loaded).
    const dateEl = card.querySelector('.local-build-card-date');
    if(dateEl) dateEl.textContent = typeof formatSavedDate === 'function' ? formatSavedDate(build.savedAt) : '';
    const countEl = card.querySelector('.local-build-card-count');
    if(countEl){
      const itemCount = (build.items || []).length;
      countEl.textContent = `${itemCount} item${itemCount === 1 ? '' : 's'}`;
    }

    const descriptionEl = card.querySelector('.local-build-card-description');
    if(descriptionEl){
      const description = (build.description || '').trim();
      descriptionEl.textContent = description;
      descriptionEl.style.display = description ? '' : 'none';
    }

    if(typeof renderEffectsSummary === 'function'){
      renderEffectsSummary(card.querySelector('.local-build-card-effects'), build.equipment);
      if(typeof window.__renderPetSummary === 'function') window.__renderPetSummary(card.querySelector('.local-build-card-pet-row'), build);
    }
    if(typeof renderMasteryTagsSummary === 'function'){
      renderMasteryTagsSummary(card.querySelector('.local-build-card-mastery-tags'), build.equipment);
    }

    const loadBtn = card.querySelector('.admin-local-build-load-btn');
    if(loadBtn){
      loadBtn.addEventListener('click', () => {
        if(typeof loadBuildSnapshot !== 'function') return;
        loadBuildSnapshot(build, {
          confirmMessage: `Load "${build.name || 'this build'}"? This clears YOUR currently equipped gear and every item in "Items in your build".`
        });
        closeAdminLocalBuildsModal();
      });
    }

    return frag;
  }

  async function openAdminLocalBuildsModal(discordId, usernameHint){
    if(!adminLocalBuildsOverlay) return;
    if(adminLocalBuildsTitle) adminLocalBuildsTitle.textContent = `${usernameHint || 'User'}'s Local Builds`;
    if(adminLocalBuildsSubhead) adminLocalBuildsSubhead.textContent = 'Synced local builds.';

    adminLocalBuildsList.querySelectorAll('.local-build-card').forEach(el => el.remove());
    if(adminLocalBuildsLoading) adminLocalBuildsLoading.style.display = '';
    if(adminLocalBuildsErrorEl) adminLocalBuildsErrorEl.style.display = 'none';
    if(adminLocalBuildsNone) adminLocalBuildsNone.style.display = 'none';

    adminLocalBuildsOverlay.classList.add('open');

    try{
      const res = await fetch('/api/local-builds/admin/' + encodeURIComponent(discordId));
      if(!res.ok){
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `Request failed (${res.status})`);
      }
      const data = await res.json();

      if(adminLocalBuildsTitle) adminLocalBuildsTitle.textContent = `${data.discordUsername || usernameHint || 'User'}'s Local Builds`;
      if(adminLocalBuildsLoading) adminLocalBuildsLoading.style.display = 'none';

      const builds = Array.isArray(data.builds) ? data.builds : [];
      if(!builds.length){
        if(adminLocalBuildsNone) adminLocalBuildsNone.style.display = '';
        return;
      }
      builds.forEach(build => {
        adminLocalBuildsList.appendChild(renderAdminLocalBuildCard(build));
      });
    } catch(e){
      if(adminLocalBuildsLoading) adminLocalBuildsLoading.style.display = 'none';
      if(adminLocalBuildsErrorEl) adminLocalBuildsErrorEl.style.display = '';
      if(adminLocalBuildsErrorDetail) adminLocalBuildsErrorDetail.textContent = e.message || 'Unknown error.';
    }
  }
