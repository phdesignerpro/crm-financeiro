// Aplica o tema antes da primeira pintura (arquivo externo por causa da Content-Security-Policy).
;(function () {
  var theme = null
  try { theme = localStorage.getItem('ph-theme') } catch (e) {}
  if (theme === 'dark' || (theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches)) {
    document.documentElement.classList.add('dark')
  }
})()
