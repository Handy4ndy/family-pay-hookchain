const NODE_IDS = ['you', 'husband', 'tax', 'wife', 'keep', 'child1', 'child2', 'wifeKeep'];

export function resetFlow() {
  for (const id of NODE_IDS) {
    const el = document.getElementById(`node-${id}`);
    if (!el) continue;
    el.classList.remove('done', 'active');
    el.classList.add('pending');
    const amt = el.querySelector('.amt');
    if (amt) amt.textContent = '-';
  }
  document.querySelectorAll('.edge-hint').forEach((e) => e.classList.remove('on'));
}

export function setNode(id, { amountText, state }) {
  const el = document.getElementById(`node-${id}`);
  if (!el) return;
  el.classList.remove('pending', 'active', 'done');
  el.classList.add(state || 'active');
  if (amountText != null) {
    const amt = el.querySelector('.amt');
    if (amt) amt.textContent = amountText;
  }
}

export function lightEdge(name) {
  const el = document.getElementById(`edge-${name}`);
  if (el) el.classList.add('on');
}

export function celebrate() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const root = document.getElementById('burst');
  if (!root) return;
  root.innerHTML = '';
  for (let i = 0; i < 28; i++) {
    const d = document.createElement('i');
    d.style.left = `${Math.random() * 100}%`;
    d.style.top = `${-10 - Math.random() * 20}%`;
    d.style.animationDelay = `${Math.random() * 0.35}s`;
    d.style.background =
      Math.random() > 0.45 ? 'var(--accent)' : Math.random() > 0.5 ? 'var(--electric)' : 'var(--good)';
    root.appendChild(d);
  }
  setTimeout(() => {
    root.innerHTML = '';
  }, 1400);
}
