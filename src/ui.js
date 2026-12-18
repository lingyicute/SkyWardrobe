// DOM 层：分类栏、物品网格、已穿列表、工具栏。不碰 three.js，只通过回调和外界说话。
import { CATEGORIES } from './config.js';
import { iconUrl } from './assets.js';

const $ = (s) => document.querySelector(s);
const HOVER_DELAY = 90; // 鼠标划过不算，停一会儿才预取
const CAT_LABEL = new Map(CATEGORIES.map((c) => [c.id, c.label]));

function shortLabel(item) {
  return (item.label || item.id).replace(/^(Body|Hair|Hat|Horn|Mask|Face|Neck|Wing|Feet)\s+/i, '');
}

function makeFallback(item) {
  const span = document.createElement('span');
  span.className = 'item-fallback';
  span.textContent = shortLabel(item);
  return span;
}

function iconImg(name) {
  const img = document.createElement('img');
  img.alt = '';
  img.draggable = false;
  img.src = iconUrl(name);
  return img;
}

export function createUi(catalog, { onPick, onUnwear, onHover }) {
  const itemsOf = new Map(catalog.slots.map((s) => [s.key, s.items]));
  const catBar = $('.cat-bar');
  const grid = $('.item-grid');
  const wornList = $('.worn-list');
  const search = $('.search-input');
  let category = CATEGORIES[0].id;
  let query = '';
  let worn = {};
  const shown = new Map();      // key → item（当前网格里的）
  const buttons = new Map();    // key → button
  const btnCache = new Map();   // key → cached button（复用已解码的图标节点）
  const catCounts = new Map();  // catId → { btn, badge, total }

  const keyOf = (item) => `${item.type}:${item.id}`;
  const matches = (it, q) => !q || it.label.toLowerCase().includes(q) || it.id.toLowerCase().includes(q);

  function getItemButton(item) {
    const key = keyOf(item);
    let btn = btnCache.get(key);
    if (!btn) {
      btn = document.createElement('button');
      btn.className = 'item-btn' + (item.none ? ' is-none' : '');
      btn.dataset.key = key;
      btn.title = item.label;
      btn.setAttribute('aria-label', item.label);
      btn.setAttribute('role', 'option');
      if (item.icon) {
        const img = iconImg(item.icon);
        img.loading = 'lazy';
        img.addEventListener('error', () => {
          if (btn.classList.contains('is-no-icon')) return;
          btn.classList.add('is-no-icon');
          img.remove();
          btn.append(makeFallback(item));
        }, { once: true });
        btn.append(img);
      } else {
        btn.classList.add('is-no-icon');
        btn.append(makeFallback(item));
      }
      btnCache.set(key, btn);
    }
    btn.querySelector('.item-cat-tag')?.remove();
    return btn;
  }

  // 分类栏
  for (const cat of CATEGORIES) {
    const btn = document.createElement('button');
    btn.className = 'cat-btn' + (cat.id === category ? ' is-active' : '');
    btn.dataset.cat = cat.id;
    btn.title = cat.label;
    btn.setAttribute('aria-label', cat.label);
    const img = iconImg(cat.icon + '.webp');
    img.addEventListener('error', () => { img.style.visibility = 'hidden'; }, { once: true });
    btn.append(img);
    const total = itemsOf.get(cat.id)?.length ?? 0;
    const n = document.createElement('span');
    n.className = 'cat-count';
    n.textContent = total;
    btn.append(n);
    catBar.append(btn);
    catCounts.set(cat.id, { btn, badge: n, total });
  }

  function selectCategory(catId) {
    if (!itemsOf.has(catId)) return;
    catBar.querySelector('.is-active')?.classList.remove('is-active');
    catCounts.get(catId)?.btn.classList.add('is-active');
    category = catId;
    renderGrid();
  }

  catBar.addEventListener('click', (e) => {
    const btn = e.target.closest('.cat-btn');
    if (!btn) return;
    selectCategory(btn.dataset.cat);
  });
  catBar.addEventListener('wheel', (e) => { // 滚轮横向滚动分类栏
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { e.preventDefault(); catBar.scrollLeft += e.deltaY; }
  }, { passive: false });

  function updateCategoryBadges(q) {
    for (const cat of CATEGORIES) {
      const rec = catCounts.get(cat.id);
      if (!rec) continue;
      if (!q) {
        rec.badge.textContent = rec.total;
        rec.btn.classList.remove('is-empty');
      } else {
        const count = (itemsOf.get(cat.id) ?? []).reduce((n, it) => n + (matches(it, q) ? 1 : 0), 0);
        rec.badge.textContent = count;
        rec.btn.classList.toggle('is-empty', count === 0);
      }
    }
  }

  // 物品网格
  function renderGrid() {
    const q = query.trim().toLowerCase();
    updateCategoryBadges(q);
    const list = (itemsOf.get(category) ?? []).filter((it) => matches(it, q));
    shown.clear(); buttons.clear();
    grid.replaceChildren();
    grid.scrollTop = 0;

    if (list.length) {
      $('#panelCount').textContent = list.length;
      const frag = document.createDocumentFragment();
      for (const item of list) {
        const btn = getItemButton(item);
        const key = keyOf(item);
        frag.append(btn);
        shown.set(key, item);
        buttons.set(key, btn);
      }
      grid.append(frag);
      markActive();
      return;
    }

    // 当前分类无结果时，跨分类展示匹配项，避免用户逐个切 tab 找物品
    if (q) {
      const cross = [];
      for (const cat of CATEGORIES) {
        if (cat.id === category) continue;
        for (const it of itemsOf.get(cat.id) ?? []) {
          if (!it.none && matches(it, q)) cross.push(it);
        }
      }
      if (cross.length) {
        $('#panelCount').textContent = cross.length;
        const frag = document.createDocumentFragment();
        const note = document.createElement('p');
        note.className = 'grid-cross-note';
        note.textContent = `${CAT_LABEL.get(category)}无匹配，其他分类找到 ${cross.length} 件：`;
        frag.append(note);
        for (const item of cross) {
          const btn = getItemButton(item);
          const tag = document.createElement('span');
          tag.className = 'item-cat-tag';
          tag.textContent = CAT_LABEL.get(item.type) ?? item.type;
          btn.append(tag);
          const key = keyOf(item);
          frag.append(btn);
          shown.set(key, item);
          buttons.set(key, btn);
        }
        grid.append(frag);
        markActive();
        return;
      }
    }

    $('#panelCount').textContent = 0;
    grid.insertAdjacentHTML('beforeend', '<p class="grid-empty">没有找到物品</p>');
  }

  function markActive() {
    const activeIds = new Map();
    for (const cat of CATEGORIES) {
      activeIds.set(cat.id, worn[cat.id]?.id ?? itemsOf.get(cat.id)?.find((i) => i.none)?.id);
    }
    for (const [key, btn] of buttons) {
      const it = shown.get(key);
      const active = !!it && activeIds.get(it.type) === it.id;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    }
  }

  const itemOf = (e) => shown.get(e.target.closest('.item-btn')?.dataset.key);
  grid.addEventListener('click', (e) => { const it = itemOf(e); if (it) onPick(it); });

  let hoverTimer = 0;
  const hover = (e) => {
    const it = itemOf(e);
    clearTimeout(hoverTimer);
    if (it) hoverTimer = setTimeout(() => onHover(it), HOVER_DELAY);
  };
  grid.addEventListener('pointerover', hover);
  grid.addEventListener('focusin', hover);
  grid.addEventListener('pointerleave', () => clearTimeout(hoverTimer));
  grid.addEventListener('touchstart', (e) => { const it = itemOf(e); if (it) onHover(it); }, { passive: true });

  search.addEventListener('input', () => { query = search.value; renderGrid(); });
  search.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && (search.value || query)) { search.value = query = ''; renderGrid(); }
  });

  // 已穿列表
  function renderWorn() {
    wornList.replaceChildren();
    const rows = CATEGORIES.filter((c) => worn[c.id]);
    if (!rows.length) {
      wornList.innerHTML = '<div class="worn-empty">还没有穿上任何物品</div>';
      return;
    }
    const frag = document.createDocumentFragment();
    for (const cat of rows) {
      const item = worn[cat.id];
      const row = document.createElement('div');
      row.className = 'worn-item';
      row.title = `定位到「${cat.label}」`;
      row.innerHTML = '<div class="worn-icon"></div><div class="worn-info"><span class="worn-cat"></span><span class="worn-name"></span></div>';
      const iconBox = row.querySelector('.worn-icon');
      if (item.icon) {
        const img = iconImg(item.icon);
        img.addEventListener('error', () => { img.remove(); iconBox.textContent = shortLabel(item).slice(0, 2); }, { once: true });
        iconBox.append(img);
      } else {
        iconBox.textContent = shortLabel(item).slice(0, 2);
      }
      row.querySelector('.worn-cat').textContent = cat.label;
      row.querySelector('.worn-name').textContent = item.label;
      row.addEventListener('click', (e) => {
        if (e.target.closest('.worn-remove')) return;
        if (query) { search.value = query = ''; }
        selectCategory(cat.id);
        buttons.get(keyOf(item))?.scrollIntoView({ block: 'nearest' });
      });
      // 默认身体不可脱下，不展示无效的「×」按钮；非默认身体提供「恢复默认」按钮
      if (!(cat.id === 'body' && item.isDefault)) {
        const rm = document.createElement('button');
        rm.className = 'worn-remove';
        rm.textContent = cat.id === 'body' ? '↺' : '×';
        rm.title = cat.id === 'body' ? '恢复默认身体' : '脱下';
        rm.setAttribute('aria-label', rm.title);
        rm.onclick = () => onUnwear(cat.id);
        row.append(rm);
      }
      frag.append(row);
    }
    wornList.append(frag);
  }

  // 工具栏
  const panel = $('.wardrobe');
  $('#btnTools').onclick = (e) => {
    const collapsed = $('#stageTools').classList.toggle('is-collapsed');
    e.currentTarget.textContent = collapsed ? '▸' : '▾';
    e.currentTarget.setAttribute('aria-expanded', String(!collapsed));
  };
  $('#btnHidePanel').onclick = () => { panel.classList.add('is-hidden'); $('#btnShowPanel').classList.add('is-visible'); };
  $('#btnShowPanel').onclick = () => { panel.classList.remove('is-hidden'); $('#btnShowPanel').classList.remove('is-visible'); };

  const total = [...itemsOf.values()].reduce((n, l) => n + l.filter((i) => !i.none).length, 0);
  $('#itemCount').textContent = total;
  renderGrid();
  renderWorn();

  return {
    setWorn(next) { worn = next; markActive(); renderWorn(); },
    setLoading(on) { $('.viewport-loading').classList.toggle('is-loading', on); },
    setEnv(id, label) { $('#envLabel').textContent = label; $('#btnEnv').className = `tool-btn tool-btn--env is-${id}`; },
    setFps(v) { $('#fpsLabel').textContent = v == null ? '休眠' : v; },
    setSpin(on) {
      const btn = $('#btnSpin');
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', String(on));
    },
    setLightOpen(on) {
      const btn = $('#btnLight');
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', String(on));
    },
    bind(id, fn) { $('#' + id).addEventListener('click', fn); },
    toggleAspect() {
      const portrait = $('.stage').classList.toggle('stage--portrait');
      const btn = $('#btnAspect');
      btn.classList.toggle('is-active', portrait);
      btn.setAttribute('aria-pressed', String(portrait));
    },
  };
}
