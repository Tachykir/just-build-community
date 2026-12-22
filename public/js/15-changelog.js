  // ---- CHANGELOG MODAL ----
  // Opened from the small button under the Options gear. Everyone with
  // site access can view entries (GET /api/changelog); only admins
  // (SESSION.isAdmin, set in 00-session.js) see the "Add Entry" form and
  // the per-entry delete button. Server-side admin checks in
  // server/routes/changelog.js are the actual enforcement - hiding the
  // form here is just so non-admins don't see controls they can't use.

  const changelogOverlay = document.getElementById('changelog-overlay');
  const changelogClose = document.getElementById('changelog-close');
  const changelogList = document.getElementById('changelog-list');
  const changelogError = document.getElementById('changelog-error');
  const changelogAdminSection = document.getElementById('changelog-admin-section');
  const changelogAddForm = document.getElementById('changelog-add-form');
  const changelogTitleInput = document.getElementById('changelog-title-input');
  const changelogDescriptionInput = document.getElementById('changelog-description-input');
  const changelogSubmit = document.getElementById('changelog-submit');
  const changelogAdminError = document.getElementById('changelog-admin-error');

  const isChangelogAdmin = !!(window.__SESSION__ && window.__SESSION__.isAdmin);
  if(changelogAdminSection && isChangelogAdmin) changelogAdminSection.style.display = '';

  function formatChangelogDate(iso){
    if(!iso) return '';
    const d = new Date(iso);
    if(isNaN(d.getTime())) return '';
    return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  }

  function renderChangelogEntries(entries){
    if(!changelogList) return;
    changelogList.innerHTML = '';

    if(!entries || !entries.length){
      changelogList.innerHTML = '<p class="changelog-list-empty">No changelog entries yet.</p>';
      return;
    }

    entries.forEach(entry => {
      const card = document.createElement('div');
      card.className = 'changelog-entry themed-panel';
      card.dataset.entryId = entry.id;

      const metaParts = [formatChangelogDate(entry.created_at)];
      if(entry.author_name) metaParts.push(entry.author_name);

      card.innerHTML = `
        ${isChangelogAdmin ? '<button type="button" class="changelog-entry-delete" title="Delete this entry">Delete</button>' : ''}
        <h4 class="changelog-entry-title"></h4>
        <p class="changelog-entry-meta"></p>
        ${entry.description ? '<p class="changelog-entry-description"></p>' : ''}
      `;
      card.querySelector('.changelog-entry-title').textContent = entry.title || '';
      card.querySelector('.changelog-entry-meta').textContent = metaParts.filter(Boolean).join(' · ');
      const descEl = card.querySelector('.changelog-entry-description');
      if(descEl) descEl.textContent = entry.description || '';

      const deleteBtn = card.querySelector('.changelog-entry-delete');
      if(deleteBtn){
        deleteBtn.addEventListener('click', () => deleteChangelogEntry(entry.id, card));
      }

      changelogList.appendChild(card);
    });
  }

  async function loadChangelogEntries(){
    if(changelogError) changelogError.style.display = 'none';
    try{
      const res = await fetch('/api/changelog');
      if(!res.ok) throw new Error('Request failed (' + res.status + ')');
      const data = await res.json();
      renderChangelogEntries(data.entries || []);
    } catch(e){
      if(changelogError){
        changelogError.textContent = "Couldn't load the changelog - " + (e.message || 'unknown error');
        changelogError.style.display = 'block';
      }
    }
  }

  async function deleteChangelogEntry(id, cardEl){
    let proceed = true;
    try{ proceed = confirm('Delete this changelog entry? This cannot be undone.'); }
    catch(e){ proceed = true; }
    if(!proceed) return;

    try{
      const res = await fetch('/api/changelog/' + encodeURIComponent(id), { method: 'DELETE' });
      if(!res.ok){
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || ('Request failed (' + res.status + ')'));
      }
      if(cardEl) cardEl.remove();
      if(changelogList && !changelogList.children.length){
        changelogList.innerHTML = '<p class="changelog-list-empty">No changelog entries yet.</p>';
      }
    } catch(e){
      alert("Couldn't delete this entry - " + (e.message || 'unknown error'));
    }
  }

  function openChangelogModal(){
    if(changelogOverlay) changelogOverlay.classList.add('open');
    loadChangelogEntries(); // cheap GET - always refresh so newly-posted entries show up
  }

  function closeChangelogModal(){
    if(changelogOverlay) changelogOverlay.classList.remove('open');
  }

  const openChangelogBtn = document.getElementById('open-changelog');
  if(openChangelogBtn) openChangelogBtn.addEventListener('click', openChangelogModal);
  if(changelogClose) changelogClose.addEventListener('click', closeChangelogModal);
  if(changelogOverlay){
    changelogOverlay.addEventListener('click', (e) => {
      if(e.target === changelogOverlay) closeChangelogModal();
    });
  }
  document.addEventListener('keydown', (e) => {
    if(e.key === 'Escape' && changelogOverlay && changelogOverlay.classList.contains('open')) closeChangelogModal();
  });

  if(changelogAddForm){
    changelogAddForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if(changelogAdminError) changelogAdminError.style.display = 'none';

      const title = (changelogTitleInput && changelogTitleInput.value || '').trim();
      const description = (changelogDescriptionInput && changelogDescriptionInput.value || '').trim();
      if(!title){
        if(changelogAdminError){
          changelogAdminError.textContent = 'Title is required.';
          changelogAdminError.style.display = 'block';
        }
        return;
      }

      if(changelogSubmit){ changelogSubmit.disabled = true; changelogSubmit.textContent = 'Posting…'; }
      try{
        const res = await fetch('/api/changelog', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title, description })
        });
        if(!res.ok){
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || ('Request failed (' + res.status + ')'));
        }
        if(changelogTitleInput) changelogTitleInput.value = '';
        if(changelogDescriptionInput) changelogDescriptionInput.value = '';
        loadChangelogEntries();
      } catch(e){
        if(changelogAdminError){
          changelogAdminError.textContent = "Couldn't post - " + (e.message || 'unknown error');
          changelogAdminError.style.display = 'block';
        }
      } finally {
        if(changelogSubmit){ changelogSubmit.disabled = false; changelogSubmit.textContent = 'Post Entry'; }
      }
    });
  }
