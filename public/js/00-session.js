// public/js/00-session.js
//
// Loaded first, before every other app script. Reads the session info
// the server embedded in <body data-session="..."> (see views/app.ejs)
// and exposes it as window.__SESSION__ - the one place the rest of the
// frontend looks to answer "who's logged in, are they an admin".
//
// This indirection (data attribute + tiny script, instead of an inline
// <script>window.__SESSION__ = {...}</script>) exists purely because
// the app runs under a strict Content-Security-Policy with
// script-src: 'self', which blocks inline scripts outright.
(function(){
  try {
    var raw = document.body.getAttribute('data-session');
    window.__SESSION__ = raw ? JSON.parse(decodeURIComponent(raw)) : { loggedIn: false };
  } catch (e) {
    console.error('Failed to parse session data.', e);
    window.__SESSION__ = { loggedIn: false };
  }
})();
