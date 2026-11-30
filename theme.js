(function(){
  try {
    var t = null;
    try { t = localStorage.getItem('oc_theme'); } catch (e) {}
    if (t !== 'light' && t !== 'dark')
      t = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    document.documentElement.dataset.theme = t;
    var m = document.querySelector('#metaTheme');
    if (m) m.content = (t === 'dark') ? '#1E232B' : '#F7F6F1';
  } catch (e) {}
})();
