// Versión instalable: guarda todo en este dispositivo y gestiona la instalación.
{
const P = 'planner:', subs = [];
const all = () => Object.keys(localStorage).filter(k => k.startsWith(P));
const fire = () => {
  const docs = all().map(k => ({ id: k.slice(P.length), exists: true, data: () => JSON.parse(localStorage.getItem(k)) }));
  subs.forEach(f => f({ docs, metadata: { fromCache: false } }));
};
const doc = id => ({
  set: async v => { try { localStorage.setItem(P + id, JSON.stringify(v)); } catch { throw { code: 'quota_exceeded' }; } },
  delete: async () => localStorage.removeItem(P + id)
});
addEventListener('storage', e => { if (e.key?.startsWith(P)) fire(); });
const db = { collection: () => ({ doc, onSnapshot: f => { subs.push(f); setTimeout(fire); } }) };
const downloads = {
  async save({ filename, data }) {
    const file = new File([data], filename, { type: 'application/json' });
    if (/iPhone|iPad|Android/.test(navigator.userAgent) && navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file] });
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = filename; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
};
window.claude = { use: async n => ({ db, downloads })[n] || null };

const box = document.getElementById('inst'), app = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const show = (text, label, go) => {
  box.innerHTML = `<p>${text}</p>${label ? `<button class="pri">${label}</button>` : ''}`; box.hidden = false;
  if (label) box.querySelector('button').onclick = go;
};
const offerData = () => { if (!localStorage.getItem(P + 'cfg')) show('¿Tienes una copia con tus datos? Cárgala para empezar con tus objetivos y hábitos.', 'Cargar mis datos', () => document.getElementById('imp').click()); };
document.getElementById('imp').addEventListener('change', () => setTimeout(() => { if (localStorage.getItem(P + 'cfg')) box.hidden = true; }, 800));
if (app) offerData();
else if (ios) show('Para instalarla: ábrela en Safari, pulsa Compartir y luego «Añadir a pantalla de inicio».');
else show('Para instalarla: menú ⋮ del navegador y «Instalar aplicación». Si estás dentro de WhatsApp, ábrela antes en Chrome.');
addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  show('Instala el planner en este dispositivo.', 'Instalar', async () => { e.prompt(); if ((await e.userChoice).outcome === 'accepted') box.hidden = true; });
});
addEventListener('appinstalled', () => { box.hidden = true; offerData(); });
navigator.storage?.persist?.();
if ('serviceWorker' in navigator) {
  if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => show('Hay una versión nueva del planner.', 'Actualizar', () => location.reload()));
  navigator.serviceWorker.register('sw.js');
}
}
