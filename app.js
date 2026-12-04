let DB = {}, USERS = [], USER = null, POS_MODE = 'sale', CART = [], SEL_MED = null, SR_CUST_ID = null;
let SHOP = { shop: 'PharmaCare Pro', exp: '' }, MACHINE_ID = '', SHOP_LOGO_DRAFT = '';
let MINIMIZED_MODALS = new Set(), TOP_MODAL_Z = 120;

const $ = id => document.getElementById(id);
const esc = s => String(s || '').replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const today = () => new Date().toISOString().split('T')[0];
const dUntil = d => Math.ceil((new Date(d) - new Date()) / 86400000);
const inRng = (iso, f, t) => { const d = (iso || '').split('T')[0]; return (!f || d >= f) && (!t || d <= t); };
const isAdm = () => USER && USER.role === 'Admin';
const medOf = id => DB.medicines.find(x => x.id === id) || {};
const isActiveMed = m => !m.isCatalog || (m.stockPcs || 0) > 0;

// USER OPTION PERMISSIONS
const PERM_DEFS = [
  { key: 'dashboard', label: '?? Dashboard' },
  { key: 'profit_view', label: '?? View Profit' },
  { key: 'cash_view', label: '?? Cash in Hand' },
  { key: 'sales', label: '?? Sales' },
  { key: 'sr', label: '?? Sales Return' },
  { key: 'purchase', label: '?? Purchase' },
  { key: 'pr', label: '?? Purchase Return' },
  { key: 'receipt', label: '?? Receipt (Client)' },
  { key: 'payment', label: '?? Payment & Expense' },
  { key: 'stock', label: '?? Stock & Medicines' },
  { key: 'clients', label: '?? Clients & Due' },
  { key: 'suppliers', label: '?? Suppliers & Due' },
  { key: 'cl', label: '?? Client Ledger' },
  { key: 'sl', label: '?? Supplier Ledger' },
  { key: 'al', label: '?? Account Ledgers' },
  { key: 'pl', label: '?? Personal Ledger' },
  { key: 'dc', label: '?? Day Cash Statement' },
  { key: 'shop_settings', label: '?? Shop Info & Logo' },
  { key: 'backup', label: '?? Backup & Reset' },
  { key: 'renew', label: '?? License & Renew' }
];
const DEFAULT_SALESMAN_PERMS = ['dashboard','sales','sr','purchase','pr','receipt','stock','clients','suppliers','cl','sl','renew'];

const hasPerm = key => {
  if (!USER) return false;
  if (USER.id === 1) return true;
  if (Array.isArray(USER.permissions)) return USER.permissions.includes(key);
  return isAdm();
};

function renderPermCheckboxes(containerId, selectedList) {
  const box = $(containerId);
  if (!box) return;
  const set = new Set(selectedList || []);
  box.innerHTML = PERM_DEFS.map(p => `
    <label class="perm-item">
      <input type="checkbox" value="${p.key}" ${set.has(p.key) ? 'checked' : ''}>
      <span>${p.label}</span>
    </label>`).join('');
}

function getPermCheckboxes(containerId) {
  const box = $(containerId);
  if (!box) return [];
  return Array.from(box.querySelectorAll('input[type="checkbox"]:checked')).map(i => i.value);
}

function setPermCheckboxes(containerId, mode) {
  const list = mode === 'all' ? PERM_DEFS.map(p => p.key) : mode === 'salesman' ? DEFAULT_SALESMAN_PERMS : [];
  renderPermCheckboxes(containerId, list);
}

function presetAddUserPerms() {
  const role = $('u-role') ? $('u-role').value : 'Salesman';
  setPermCheckboxes('u-perm-grid', role === 'Admin' ? 'all' : 'salesman');
}

// DRAGGABLE & MINIMIZABLE POPUP ENGINE
function renderMinDock() {
  const dock = $('minimized-dock');
  if (!dock) return;
  dock.innerHTML = Array.from(MINIMIZED_MODALS).map(id => {
    const title = $(id)?.querySelector('.mhdr h3')?.innerText || id;
    return `<div class="min-chip" onclick="restoreM('${id}')"><span>?? ${esc(title)}</span><button type="button" class="min-x" onclick="event.stopPropagation();closeM('${id}')">?</button></div>`;
  }).join('');
}

function openM(id) {
  const bg = $(id);
  if (!bg) return;
  MINIMIZED_MODALS.delete(id);
  renderMinDock();
  const box = bg.querySelector('.modal-box');
  if (box) {
    box.classList.remove('is-dragged');
    box.style.left = '';
    box.style.top = '';
    box.style.width = '';
  }
  bg.style.zIndex = ++TOP_MODAL_Z;
  bg.style.display = 'flex';
}

function closeM(id) {
  MINIMIZED_MODALS.delete(id);
  renderMinDock();
  if ($(id)) $(id).style.display = 'none';
}

function minimizeM(id) {
  if (!$(id)) return;
  MINIMIZED_MODALS.add(id);
  $(id).style.display = 'none';
  renderMinDock();
}

function restoreM(id) {
  const bg = $(id);
  if (!bg) return;
  MINIMIZED_MODALS.delete(id);
  renderMinDock();
  bg.style.zIndex = ++TOP_MODAL_Z;
  bg.style.display = 'flex';
}

function initPopups() {
  document.querySelectorAll('.modal-bg').forEach(bg => {
    const hdr = bg.querySelector('.mhdr');
    const box = bg.querySelector('.modal-box');
    if (!hdr || !box) return;

    const closeBtn = hdr.querySelector('button[onclick*="closeM"]');
    if (closeBtn && !hdr.querySelector('.btn-min-modal')) {
      const minBtn = document.createElement('button');
      minBtn.type = 'button';
      minBtn.className = 'btn-w btn-sm btn-min-modal';
      minBtn.title = 'Minimize';
      minBtn.innerText = '—';
      minBtn.onclick = () => minimizeM(bg.id);
      if (closeBtn.parentElement === hdr) {
        const wrap = document.createElement('div');
        wrap.className = 'mhdr-actions';
        hdr.replaceChild(wrap, closeBtn);
        wrap.appendChild(minBtn);
        wrap.appendChild(closeBtn);
      } else {
        minBtn.style.marginRight = '6px';
        closeBtn.parentElement.insertBefore(minBtn, closeBtn);
      }
    }

    let dragging = false, startX = 0, startY = 0, origLeft = 0, origTop = 0, boxW = 480;
    hdr.addEventListener('mousedown', e => {
      if (e.button !== 0 || e.target.closest('button, input, select, textarea, a')) return;
      e.preventDefault();
      bg.style.zIndex = ++TOP_MODAL_Z;
      const rect = box.getBoundingClientRect();
      boxW = rect.width;
      box.style.width = boxW + 'px';
      box.classList.add('is-dragged');
      box.style.left = rect.left + 'px';
      box.style.top = rect.top + 'px';
      startX = e.clientX;
      startY = e.clientY;
      origLeft = rect.left;
      origTop = rect.top;
      dragging = true;
    });

    document.addEventListener('mousemove', e => {
      if (!dragging) return;
      const nl = Math.min(window.innerWidth - 100, Math.max(-boxW + 100, origLeft + (e.clientX - startX)));
      const nt = Math.min(window.innerHeight - 45, Math.max(0, origTop + (e.clientY - startY)));
      box.style.left = nl + 'px';
      box.style.top = nt + 'px';
    });

    document.addEventListener('mouseup', () => { dragging = false; });
  });
}

function nextC(pre, list, f = 'code') {
  let m = 1000;
  (list || []).forEach(x => {
    const v = String(x[f] || '');
    if (v.startsWith(pre + '-')) {
      const n = parseInt(v.slice(pre.length + 1), 10);
      if (!isNaN(n) && n > m) m = n;
    }
  });
  return `${pre}-${m + 1}`;
}

async function copyText(text, okMsg = '??? ?????!', targetElId = null) {
  let copied = false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      copied = true;
    }
  } catch {}
  if (!copied) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    try { copied = document.execCommand('copy'); } catch {}
    ta.remove();
  }
  if (targetElId && $(targetElId)) {
    $(targetElId).style.color = 'var(--ok)';
    $(targetElId).innerText = okMsg;
  } else if ($('auth-msg') && $('activation-screen').style.display !== 'none') {
    $('auth-msg').style.color = 'var(--ok)';
    $('auth-msg').innerText = okMsg;
  }
  return copied;
}

// SHOP PROFILE, LOGO & PRINT FORMAT
function getShopDisplay() {
  const si = DB.shopInfo || {};
  return {
    name: si.name || SHOP.shop || 'PharmaCare Pro',
    address: si.address || '',
    phone: si.phone || '',
    logo: si.logo || '',
    printFormat: si.printFormat || 'A4'
  };
}

function rShopInfo() {
  const si = DB.shopInfo || {};
  const disp = getShopDisplay();
  if ($('shop-title')) $('shop-title').innerText = disp.name;
  if ($('rn-shop')) $('rn-shop').innerText = disp.name;
  if ($('sp-shop-name')) $('sp-shop-name').value = si.name || SHOP.shop || '';
  if ($('sp-shop-addr')) $('sp-shop-addr').value = si.address || '';
  if ($('sp-shop-phone')) $('sp-shop-phone').value = si.phone || '';
  if ($('sp-print-fmt')) $('sp-print-fmt').value = si.printFormat || 'A4';
  SHOP_LOGO_DRAFT = si.logo || '';
  updLogoPreview();
}

function updLogoPreview() {
  const img = $('sp-shop-logo-prev'), clr = $('sp-shop-logo-clear');
  if (!img) return;
  if (SHOP_LOGO_DRAFT) {
    img.src = SHOP_LOGO_DRAFT;
    img.style.display = 'block';
    if (clr) clr.style.display = 'inline-block';
  } else {
    img.src = '';
    img.style.display = 'none';
    if (clr) clr.style.display = 'none';
  }
}

function onLogoPick(e) {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = ev => {
    const im = new Image();
    im.onload = () => {
      const maxW = 320, maxH = 160;
      const ratio = Math.min(1, maxW / im.width, maxH / im.height);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(im.width * ratio));
      canvas.height = Math.max(1, Math.round(im.height * ratio));
      canvas.getContext('2d').drawImage(im, 0, 0, canvas.width, canvas.height);
      SHOP_LOGO_DRAFT = canvas.toDataURL('image/png');
      updLogoPreview();
    };
    im.src = ev.target.result;
  };
  reader.readAsDataURL(file);
}

function clearShopLogo() {
  SHOP_LOGO_DRAFT = '';
  if ($('sp-shop-logo-file')) $('sp-shop-logo-file').value = '';
  updLogoPreview();
}

async function saveShopProfile() {
  const name = $('sp-shop-name').value.trim();
  const address = $('sp-shop-addr').value.trim();
  const phone = $('sp-shop-phone').value.trim();
  const printFormat = $('sp-print-fmt') ? $('sp-print-fmt').value : 'A4';
  if (!name) return alert('??? ??? Shop Name ?????!');
  const r = await window.api.saveShopInfo({ name, address, phone, logo: SHOP_LOGO_DRAFT, printFormat });
  if (r.ok) {
    DB = r.db;
    rShopInfo();
    if ($('sp-shop-msg')) {
      $('sp-shop-msg').innerText = '? Shop Info, Logo ? Print Format ??? ?????!';
      setTimeout(() => { if ($('sp-shop-msg')) $('sp-shop-msg').innerText = ''; }, 3500);
    }
  }
}

function rLicenseInfo() {
  const exp = SHOP.exp || '-';
  const isLife = exp === 'LIFETIME';
  const left = (!isLife && exp !== '-') ? Math.ceil((new Date(exp + 'T23:59:59') - new Date()) / 86400000) : null;
  const disp = getShopDisplay();
  if ($('shop-title')) $('shop-title').innerText = disp.name;
  if ($('rn-shop')) $('rn-shop').innerText = disp.name;
  if ($('rn-mid')) $('rn-mid').innerText = MACHINE_ID || '-';
  if ($('rn-exp')) $('rn-exp').innerText = exp;

  if ($('lic-exp-badge')) {
    $('lic-exp-badge').innerText = isLife ? 'License: LIFETIME ?' : `Exp: ${exp} (${Math.max(0, left ?? 0)}d left)`;
    $('lic-exp-badge').style.color = isLife ? '#34d399' : (left !== null && left <= 15 ? '#fbbf24' : '#cbd5e1');
  }
  if ($('rn-left')) {
    $('rn-left').innerText = isLife ? 'Active Forever ?' : (left >= 0 ? `${left} ??? ????` : '????? ???!');
    $('rn-left').style.color = isLife ? 'var(--ok)' : (left <= 15 ? 'var(--d)' : 'var(--ok)');
  }
  if ($('dash-exp-warn')) {
    if (!isLife && left !== null && left <= 15) {
      $('dash-exp-warn').style.display = 'flex';
      $('dash-exp-text').innerText = `?? ???????: ????? ??????????? ????? ????? ${Math.max(0, left)} ??? ???? (${exp})! ?????? ????? ???? ???????? ????? ??????`;
    } else {
      $('dash-exp-warn').style.display = 'none';
    }
  }
}

function buildRenewText(mode) {
  const msgElId = mode === 'act' ? 'act-wa-msg' : 'rn-wa-msg';
  const el = $(msgElId);
  if (mode === 'act') {
    const shop = $('act-shop').value.trim() || SHOP.shop || 'New Pharmacy';
    const plan = $('act-plan').value;
    const trx = $('act-trx').value.trim();
    if (!trx) {
      if (el) { el.style.color = 'var(--d)'; el.innerText = '??? 01315789192 ?????? ???? ?????? TrxID ?????!'; }
      $('act-trx').focus();
      return null;
    }
    return `PharmaCare Pro License Request\nShop: ${shop}\nMachine ID: ${MACHINE_ID}\nPlan: ${plan}\nTrxID: ${trx}\nCurrent Exp: ${SHOP.exp || 'New / Expired'}\n(Powered by Sohan IT)`;
  }
  const plan = $('rn-plan').value;
  const method = $('rn-method').value.trim() || 'bKash/Nagad';
  const trx = $('rn-trx').value.trim();
  const sender = $('rn-sender').value.trim();
  if (!trx) {
    if (el) { el.style.color = 'var(--d)'; el.innerText = '??? 01315789192 ?????? ???? ?????? TrxID ?????!'; }
    $('rn-trx').focus();
    return null;
  }
  return `PharmaCare Pro Early Renew\nShop: ${getShopDisplay().name}\nMachine ID: ${MACHINE_ID}\nCurrent Exp: ${SHOP.exp}\nPlan: ${plan}\nMethod: ${method}\nTrxID: ${trx}${sender ? '\nSender/Note: ' + sender : ''}\n(Powered by Sohan IT)`;
}

async function sendRenewWA(mode) {
  const msg = buildRenewText(mode);
  if (!msg) return;
  const msgElId = mode === 'act' ? 'act-wa-msg' : 'rn-wa-msg';
  const url = 'https://wa.me/8801315789192?text=' + encodeURIComponent(msg);
  await copyText(msg, '? ????? ??? ????? ? WhatsApp ?????...', msgElId);
  let opened = false;
  try {
    if (window.api && typeof window.api.openExternal === 'function') {
      opened = await window.api.openExternal(url);
    }
  } catch {}
  if (!opened) window.open(url, '_blank');
  if ($(msgElId)) {
    $(msgElId).style.color = 'var(--ok)';
    $(msgElId).innerText = '? WhatsApp ???? ????? (??? ????? ??? ?????)? Sohan IT-?? ?????? ????? License Key ????/???? ?????';
  }
}

function copyRenewMsg(mode) {
  const msg = buildRenewText(mode);
  const msgElId = mode === 'act' ? 'act-wa-msg' : 'rn-wa-msg';
  if (msg) copyText(msg, '? ???? ??? ?????! ??? 01315789192 ?????? WhatsApp-? Paste ??? ????', msgElId);
}

async function init() {
  initPopups();
  const st = await window.api.getLicenseStatus();
  MACHINE_ID = st.machineId || '';
  $('show-mid').innerText = MACHINE_ID;
  if (st.info) {
    SHOP = st.info;
    if ($('act-shop') && st.info.shop) $('act-shop').value = st.info.shop;
  }
  if (st.valid) {
    $('activation-screen').style.display = 'none';
    $('login-screen').style.display = 'flex';
    const si = st.shopInfo || {};
    $('login-shop-name').innerText = si.name || SHOP.shop || 'PharmaCare Pro';
    if ($('login-shop-logo')) {
      if (si.logo) { $('login-shop-logo').src = si.logo; $('login-shop-logo').style.display = 'block'; }
      else $('login-shop-logo').style.display = 'none';
    }
    $('default-login-hint').style.display = st.hasDefaultAdmin ? 'block' : 'none';
    $('login-user').focus();
  } else if (st.msg) $('auth-msg').innerText = st.msg;
}

async function activateApp() {
  const r = await window.api.activateLicense($('license-input').value);
  if (r.valid) location.reload();
  else $('auth-msg').innerText = r.msg;
}

async function earlyRenewApp() {
  const k = $('early-key-input').value.trim();
  if (!k) return ($('early-key-msg').style.color = 'var(--d)', $('early-key-msg').innerText = '??? ???? License Key ????? ????!');
  const r = await window.api.activateLicense(k);
  if (r.valid) {
    SHOP = r.info;
    $('early-key-input').value = '';
    $('early-key-msg').style.color = 'var(--ok)';
    $('early-key-msg').innerText = `? ???! ???? ????? ????? ?????: ${SHOP.exp}`;
    rLicenseInfo();
    alert(`???????? ??????? ????? ?????! ???? ?????: ${SHOP.exp}`);
  } else {
    $('early-key-msg').style.color = 'var(--d)';
    $('early-key-msg').innerText = r.msg || '??? License Key!';
  }
}

function applyPermissions() {
  const navMap = [
    ['nav-dashboard', 'dashboard'],
    ['nav-sales', 'sales'],
    ['nav-sr', 'sr'],
    ['nav-purchase', 'purchase'],
    ['nav-pr', 'pr'],
    ['nav-receipt', 'receipt'],
    ['nav-payment', 'payment'],
    ['nav-stock', 'stock'],
    ['nav-clients', 'clients'],
    ['nav-suppliers', 'suppliers'],
    ['nav-cl', 'cl'],
    ['nav-sl', 'sl'],
    ['nav-al', 'al'],
    ['nav-pl', 'pl'],
    ['nav-dc', 'dc'],
    ['nav-renew', 'renew']
  ];
  navMap.forEach(([id, p]) => { if ($(id)) $(id).style.display = hasPerm(p) ? '' : 'none'; });

  if ($('sep-vouchers')) $('sep-vouchers').style.display = ['sales','sr','purchase','pr','receipt','payment'].some(hasPerm) ? '' : 'none';
  if ($('sep-master')) $('sep-master').style.display = ['stock','clients','suppliers'].some(hasPerm) ? '' : 'none';
  if ($('sep-ledgers')) $('sep-ledgers').style.display = ['cl','sl','al','pl','dc'].some(hasPerm) ? '' : 'none';

  if ($('st-profit-card')) $('st-profit-card').style.display = hasPerm('profit_view') ? '' : 'none';
  if ($('th-prof')) $('th-prof').style.display = hasPerm('profit_view') ? '' : 'none';
  if ($('st-cash-card')) $('st-cash-card').style.display = hasPerm('cash_view') ? '' : 'none';
  if ($('dash-sale-btn')) $('dash-sale-btn').style.display = hasPerm('sales') ? '' : 'none';
  if ($('dash-pur-btn')) $('dash-pur-btn').style.display = hasPerm('purchase') ? '' : 'none';
  if ($('dash-rc-btn')) $('dash-rc-btn').style.display = hasPerm('receipt') ? '' : 'none';
  if ($('dash-sp-btn')) $('dash-sp-btn').style.display = hasPerm('payment') ? '' : 'none';
  if ($('dash-pl-btn')) $('dash-pl-btn').style.display = hasPerm('pl') ? '' : 'none';
  if ($('lic-renew-btn')) $('lic-renew-btn').style.display = hasPerm('renew') ? '' : 'none';
  if ($('dash-exp-btn')) $('dash-exp-btn').style.display = hasPerm('renew') ? '' : 'none';

  if ($('shop-info-box')) $('shop-info-box').style.display = hasPerm('shop_settings') ? '' : 'none';
  if ($('bk-box')) $('bk-box').style.display = hasPerm('backup') ? '' : 'none';
  if ($('u-box')) $('u-box').style.display = isAdm() ? '' : 'none';
}

async function loginApp() {
  const r = await window.api.loginUser({ username: $('login-user').value.trim(), password: $('login-pass').value });
  if (!r.ok) return ($('login-msg').innerText = r.msg);
  USER = r.user;
  $('login-screen').style.display = 'none';
  $('app-screen').style.display = 'flex';
  $('user-badge').innerText = `${USER.name} (${USER.role})`;
  $('dc-date').value = today();
  DB = await window.api.getDB();
  if (isAdm()) {
    USERS = await window.api.getUsers();
    presetAddUserPerms();
  }
  applyPermissions();
  rShopInfo();
  rLicenseInfo();
  renderAll();
  if (isAdm()) rUsers();

  const firstPerm = PERM_DEFS.find(p => ['dashboard','sales','sr','purchase','pr','receipt','payment','stock','clients','suppliers','cl','sl','al','pl','dc','renew'].includes(p.key) && hasPerm(p.key));
  if (firstPerm) tab(firstPerm.key, $('nav-' + firstPerm.key));
  else tab('settings', $('nav-settings'));
}

function logoutApp() {
  USER = null;
  MINIMIZED_MODALS.clear();
  renderMinDock();
  document.querySelectorAll('.modal-bg').forEach(m => m.style.display = 'none');
  $('login-pass').value = '';
  $('app-screen').style.display = 'none';
  $('login-screen').style.display = 'flex';
  const disp = getShopDisplay();
  $('login-shop-name').innerText = disp.name;
  if ($('login-shop-logo')) {
    if (disp.logo) { $('login-shop-logo').src = disp.logo; $('login-shop-logo').style.display = 'block'; }
    else $('login-shop-logo').style.display = 'none';
  }
}

function tab(id, btn) {
  document.querySelectorAll('.t').forEach(x => x.style.display = 'none');
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
  if ($('tab-' + id)) $('tab-' + id).style.display = 'block';
  if (btn) btn.classList.add('active');
}

function openPrint(title, body, narrow = false) {
  const disp = getShopDisplay();
  const format = narrow ? 'POS80' : (disp.printFormat || 'A4');
  const isPos = format === 'POS80' || format === 'POS58';
  const hdr = `
    <div class="c" style="border-bottom:2px solid #0f172a;padding-bottom:6px;margin-bottom:8px">
      ${disp.logo ? `<img src="${disp.logo}" alt="Logo" style="max-height:${isPos ? '44px' : '64px'};max-width:170px;object-fit:contain;margin-bottom:3px"><br>` : ''}
      <h2 style="margin:0;font-size:${isPos ? '15px' : '20px'}">${esc(disp.name)}</h2>
      ${disp.address ? `<div style="font-size:11.5px;color:#334155;margin-top:2px">${esc(disp.address)}</div>` : ''}
      ${disp.phone ? `<div style="font-size:11.5px;color:#334155">?? ${esc(disp.phone)}</div>` : ''}
      <small style="color:#475569">${esc(title)} | ${new Date().toLocaleString()}</small>
    </div>`;
  window.api.printPreview({ title, html: hdr + body, narrow: isPos, format });
}

async function tLock(col, id) {
  if (!isAdm()) return alert('Admin only!');
  const r = await window.api.toggleLock({ col, id });
  if (r.ok) { DB = r.db; renderAll(); }
}

function lBtn(col, it) {
  const arg = typeof it.id === 'string' ? `'${it.id}'` : it.id;
  return isAdm()
    ? `<button class="btn-sm ${it.locked ? 'btn-w' : 'btn-k'}" onclick="tLock('${col}',${arg})">${it.locked ? '??' : '??'}</button>`
    : (it.locked ? '??' : '??');
}

function renderAll() {
  const td = today();
  const tS = DB.sales.filter(s => (s.date || '').startsWith(td));
  const tE = DB.expenses.filter(e => (e.date || '').startsWith(td)).reduce((a, b) => a + (Number(b.amount) || 0), 0);
  const tI = (DB.incomes || []).filter(i => (i.date || '').startsWith(td)).reduce((a, b) => a + (Number(b.amount) || 0), 0);
  const tP = DB.purchases.filter(p => (p.date || '').startsWith(td)).reduce((a, b) => a + (b.total ?? b.totalCost ?? 0), 0);
  const cashBal = getAccTx('Cash').reduce((a, t) => a + t.inA - t.outA, 0);
  const stkVal = DB.medicines.reduce((a, m) => a + (m.buyPrice || 0) * (m.stockPcs || 0), 0);
  const activeMeds = DB.medicines.filter(isActiveMed);
  const alerts = activeMeds.filter(m => m.stockPcs < 20 || dUntil(m.expiry) <= 30);

  $('st-sales').innerText = '? ' + tS.reduce((a, b) => a + b.total, 0).toFixed(2);
  $('st-profit').innerText = '? ' + (tS.reduce((a, b) => a + (b.profit || 0), 0) + tI - tE).toFixed(2);
  $('st-exp').innerText = '? ' + tE.toFixed(2);
  $('st-pur').innerText = '? ' + tP.toFixed(2);
  $('st-cash').innerText = '? ' + cashBal.toFixed(2);
  $('st-stkval').innerText = '? ' + stkVal.toFixed(2);
  $('st-due').innerText = '? ' + DB.customers.reduce((a, b) => a + b.due, 0).toFixed(2);
  $('st-supdue').innerText = '? ' + DB.suppliers.reduce((a, b) => a + b.due, 0).toFixed(2);
  $('st-low').innerText = activeMeds.filter(m => m.stockPcs < 20).length;
  $('st-expd').innerText = activeMeds.filter(m => dUntil(m.expiry) <= 30).length;

  $('alert-tb').innerHTML = alerts.slice(0, 60).map(m => `
    <tr>
      <td>${esc(m.code)}</td>
      <td><b>${esc(m.name)}</b></td>
      <td>${esc(m.brand || '-')}</td>
      <td>${esc(m.generic || '-')}</td>
      <td>${esc(m.batch)}</td>
      <td>${m.stockPcs}</td>
      <td>${esc(m.expiry)}</td>
      <td><span class="badge ${dUntil(m.expiry) <= 30 ? 'b-r' : 'b-w'}">${dUntil(m.expiry) <= 0 ? 'Expired' : dUntil(m.expiry) <= 30 ? 'Exp Soon' : 'Low'}</span></td>
    </tr>`).join('') || '<tr><td colspan="8">?? ?????????</td></tr>';

  const canPay = hasPerm('payment');
  $('dash-sup-tb').innerHTML = DB.suppliers.filter(s => s.due > 0).map(s => `
    <tr>
      <td><b>${esc(s.code)}</b></td>
      <td>${esc(s.name)}</td>
      <td>${esc(s.company || '-')}</td>
      <td style="color:var(--d);font-weight:700">?${s.due.toFixed(2)}</td>
      <td>${canPay ? `<button class="btn-sm btn-w" onclick="openSpModal(null,${s.id})">Pay</button>` : '-'}</td>
    </tr>`).join('') || '<tr><td colspan="5">????????? ???? ???</td></tr>';

  rSales(); rSR(); rPurchases(); rPR(); rReceipts(); rPayments(); rStock(); rClients(); rSups(); rLedgerSelects(); rCLedger(); rSLedger(); rAccounts(); rPLedger(); rDayCash();
}

// SHARED POS POPUP
function openPosModal(mode, editId = null) {
  POS_MODE = mode; SEL_MED = null; CART = [];
  $('pm-edit-id').value = editId || '';
  $('pm-q').value = ''; $('pe-name').value = ''; $('pe-qty').value = ''; $('pe-price').value = ''; $('pe-exp').value = ''; $('pe-info').innerText = '';
  $('pm-party-reset').style.display = mode === 'sale' ? 'inline-block' : 'none';
  $('pe-exp-wrap').style.display = mode === 'purchase' ? 'block' : 'none';
  $('pm-new-med-btn').style.display = mode === 'purchase' ? 'inline-block' : 'none';
  $('pm-new-med-box').style.display = 'none';
  $('pm-title').innerText = mode === 'sale' ? (editId ? `Edit Sale (${editId})` : '?? New Sale') : (editId ? 'Edit Purchase' : '?? New Purchase');
  $('pm-save-btn').innerText = editId ? 'Update & Print' : 'Complete & Print';

  if (editId) {
    const rec = mode === 'sale' ? DB.sales.find(x => x.id === editId) : DB.purchases.find(x => x.id === editId);
    if (!rec) return;
    if (rec.locked) return alert('???????? ?? ??? ???! ??? Unlock ?????');
    CART = rec.items.map(i => { const m = medOf(i.id); return { ...i, brand: i.brand ?? m.brand ?? '', generic: i.generic ?? m.generic ?? '' }; });
    $('pm-no').innerText = mode === 'sale' ? rec.id : rec.voucherNo;
    $('pm-date').value = rec.date.split('T')[0];
    $('pm-disc').value = rec.discount || 0;
    $('pm-acc').value = (mode === 'sale' ? rec.method : rec.account) || 'Cash';
    $('pm-paid').value = rec.paid ?? rec.total;
    if (mode === 'sale') {
      $('pm-party-id').value = rec.customerId || ''; $('pm-party-code').value = rec.customerCode || '';
      $('pm-party-name').value = rec.customerName || 'Walk-in Client'; $('pm-party-phone').value = rec.customerPhone || '';
      $('pm-party-badge').innerText = `${rec.customerCode || ''} ${rec.customerName || 'Walk-in Client'}`;
    } else {
      $('pm-party-id').value = rec.supplierId || ''; $('pm-party-code').value = rec.supplierCode || '';
      $('pm-party-name').value = rec.supplierName || ''; $('pm-party-phone').value = '';
      $('pm-party-badge').innerText = `Supplier: ${rec.supplierName}`;
    }
  } else {
    $('pm-no').innerText = mode === 'sale' ? nextC('INV', DB.sales, 'id') : nextC('PUR', DB.purchases, 'voucherNo');
    $('pm-date').value = today(); $('pm-disc').value = '0'; $('pm-paid').value = ''; $('pm-acc').value = 'Cash';
    resetModalParty();
  }
  openM('pos-modal'); rModalGrid(); rCart(); $('pm-q').focus();
}

function toggleNewMedBox(force) {
  const box = $('pm-new-med-box');
  const show = typeof force === 'boolean' ? force : box.style.display === 'none';
  box.style.display = show ? 'block' : 'none';
  if (show) {
    const d = new Date(); d.setFullYear(d.getFullYear() + 1);
    $('nm-code').value = nextC('MED', DB.medicines);
    $('nm-bat').value = nextC('BAT', DB.medicines, 'batch');
    ['nm-bar','nm-name','nm-brand','nm-gen','nm-buy','nm-sell'].forEach(i => $(i).value = '');
    $('nm-exp').value = d.toISOString().split('T')[0];
    $('nm-box').value = '10'; $('nm-qty').value = '1';
    $('nm-name').focus();
  }
}

async function saveNewMedToPurchase() {
  const code = $('nm-code').value, name = $('nm-name').value.trim(), brand = $('nm-brand').value.trim(), generic = $('nm-gen').value.trim(), expiry = $('nm-exp').value;
  const buyPrice = parseFloat($('nm-buy').value) || 0, sellPrice = parseFloat($('nm-sell').value);
  const qty = parseInt($('nm-qty').value) || 1;
  if (!name || !expiry || isNaN(sellPrice) || qty <= 0) return alert('Item Name, Expire Date, Sell Price ? Buy Qty ???!');
  DB = await window.api.saveMed({
    id: null, code, barcode: $('nm-bar').value.trim(), name, brand, generic,
    batch: $('nm-bat').value.trim(), expiry, buyPrice, sellPrice, pcsPerBox: parseInt($('nm-box').value) || 10, stockPcs: 0
  });
  const saved = DB.medicines.find(m => m.code === code) || DB.medicines[DB.medicines.length - 1];
  if (saved) CART.push({ id: saved.id, name: saved.name, brand: saved.brand || '', generic: saved.generic || '', price: buyPrice, qty, expiry });
  toggleNewMedBox(false); rModalGrid(); rCart(); $('pm-q').focus();
}

function resetModalParty() {
  $('pm-party-id').value = ''; $('pm-party-code').value = ''; $('pm-party-q').value = ''; $('pm-party-phone').value = ''; $('pm-party-drop').style.display = 'none';
  if (POS_MODE === 'sale') { $('pm-party-name').value = 'Walk-in Client'; $('pm-party-badge').innerText = 'Client: Walk-in Client'; }
  else { $('pm-party-name').value = ''; $('pm-party-badge').innerText = 'Select Supplier *'; }
}

function searchModalParty() {
  const q = $('pm-party-q').value.trim().toLowerCase(), box = $('pm-party-drop');
  const src = POS_MODE === 'sale' ? DB.customers : DB.suppliers;
  const list = src.filter(x => !q || x.name.toLowerCase().includes(q) || (x.phone || '').includes(q) || (x.code || '').toLowerCase().includes(q)).slice(0, 12);
  box.innerHTML = (POS_MODE === 'sale' ? `<div class="sopt" onclick="resetModalParty()"><b>Walk-in Client</b> (Default)</div>` : '') +
    list.map(x => `<div class="sopt" onclick="pickModalParty(${x.id})"><b>${esc(x.code)}</b> - ${esc(x.name)} (${esc(x.phone || '-')}) <span style="float:right;color:var(--d)">Due:?${x.due.toFixed(0)}</span></div>`).join('');
  box.style.display = 'block';
}

function pickModalParty(id) {
  const src = POS_MODE === 'sale' ? DB.customers : DB.suppliers, x = src.find(i => i.id === id); if (!x) return;
  $('pm-party-id').value = x.id; $('pm-party-code').value = x.code; $('pm-party-name').value = x.name; $('pm-party-phone').value = x.phone || '';
  $('pm-party-q').value = `${x.code} - ${x.name}`; $('pm-party-badge').innerText = `${x.code} | ${x.name} (Due: ?${x.due.toFixed(0)})`; $('pm-party-drop').style.display = 'none';
}
document.addEventListener('click', e => { if (!e.target.closest('.swrap') && $('pm-party-drop')) $('pm-party-drop').style.display = 'none'; });

function rModalGrid() {
  const q = $('pm-q').value.trim().toLowerCase();
  const list = DB.medicines.filter(m =>
    (POS_MODE === 'purchase' || m.stockPcs > 0) &&
    (!q || m.name.toLowerCase().includes(q) || (m.brand || '').toLowerCase().includes(q) || (m.generic || '').toLowerCase().includes(q) || (m.barcode || '').toLowerCase().includes(q) || (m.code || '').toLowerCase().includes(q))
  ).slice(0, 60);
  $('pm-grid').innerHTML = list.map(m => `
    <div class="mitem ${SEL_MED?.id === m.id ? 'sel' : ''}" onclick="selItem(${m.id})">
      <small style="color:#64748b">${esc(m.code)}${m.brand ? ' | ' + esc(m.brand) : ''}</small>
      <div style="font-weight:700;font-size:12px">${esc(m.name)}</div>
      <div style="font-size:11px;color:#475569">${esc(m.generic || '-')}</div>
      <div style="display:flex;justify-content:space-between;font-size:11.5px;margin-top:3px"><b style="color:var(--p)">?${POS_MODE === 'sale' ? m.sellPrice : m.buyPrice}</b><span>Stk:${m.stockPcs}</span></div>
    </div>`).join('') || '<p style="font-size:12px;color:#64748b;padding:8px">???? ????? ????? ?????? ????? ??? ?????? ?? + New Item Entry ??????</p>';
}

function selItem(id) {
  const m = DB.medicines.find(x => x.id === id); if (!m) return;
  SEL_MED = m; $('pe-name').value = `${m.name}${m.brand ? ' (' + m.brand + ')' : ''}`; $('pe-info').innerText = `(Stk:${m.stockPcs})`;
  $('pe-price').value = POS_MODE === 'sale' ? m.sellPrice : m.buyPrice;
  $('pe-exp').value = m.expiry || '';
  $('pe-qty').value = 1; $('pe-qty').focus(); $('pe-qty').select(); rModalGrid();
}
function onBarcode(e) { if (e.key === 'Enter') { const q = e.target.value.trim().toLowerCase(); const m = DB.medicines.find(x => (POS_MODE === 'purchase' || x.stockPcs > 0) && ((x.barcode || '').toLowerCase() === q || (x.code || '').toLowerCase() === q)); if (m) { selItem(m.id); e.target.value = ''; } } }
function pePriceFocus() { $('pe-price').focus(); $('pe-price').select(); }
function pePriceKey(e) { if (e.key === 'Enter') { e.preventDefault(); if (POS_MODE === 'purchase') $('pe-exp').focus(); else addCart(); } }

function addCart() {
  if (!SEL_MED) return alert('????? ??????? ????!');
  const qty = parseInt($('pe-qty').value), price = parseFloat($('pe-price').value);
  const expiry = POS_MODE === 'purchase' ? $('pe-exp').value : '';
  if (!qty || qty <= 0 || isNaN(price) || price < 0) return alert('???? Qty ? Price ???!');
  const ex = CART.find(c => c.id === SEL_MED.id);
  if (POS_MODE === 'sale' && !$('pm-edit-id').value && (ex ? ex.qty : 0) + qty > SEL_MED.stockPcs) return alert('????? ???????? ???? ???!');
  if (ex) { ex.qty += qty; ex.price = price; if (expiry) ex.expiry = expiry; }
  else CART.push({ id: SEL_MED.id, name: SEL_MED.name, brand: SEL_MED.brand || '', generic: SEL_MED.generic || '', price, qty, expiry });
  SEL_MED = null; ['pe-name','pe-qty','pe-price','pe-exp'].forEach(i => $(i).value = ''); $('pe-info').innerText = ''; $('pm-q').focus(); rModalGrid(); rCart();
}
const getNet = () => Math.max(0, CART.reduce((a, c) => a + c.price * c.qty, 0) - (parseFloat($('pm-disc').value) || 0));
function rCart() {
  $('pm-cart-tb').innerHTML = CART.map((c, i) => `<tr><td>${esc(c.name)}${c.expiry ? `<br><small style="color:#64748b">Exp:${esc(c.expiry)}</small>` : ''}</td><td>${esc(c.brand || '-')}</td><td>${esc(c.generic || '-')}</td><td>${c.qty}</td><td>${c.price}</td><td>${(c.price * c.qty).toFixed(2)}</td><td><button class="btn-d btn-sm" onclick="CART.splice(${i},1);rCart()">×</button></td></tr>`).join('');
  $('pm-net').innerText = '? ' + getNet().toFixed(2); updDue();
}
function updDue() {
  const n = getNet(), r = $('pm-paid').value, p = r === '' ? n : parseFloat(r) || 0;
  $('pm-due-prev').innerText = n > p ? `Due: ? ${(n - p).toFixed(2)}` : p > n ? `Change: ? ${(p - n).toFixed(2)}` : '';
}

async function savePosModal() {
  if (!CART.length) return alert('????? ????!');
  const discount = parseFloat($('pm-disc').value) || 0, total = getNet(), r = $('pm-paid').value, paid = Math.min(total, r === '' ? total : parseFloat(r) || 0), due = Math.max(0, total - paid);
  const date = $('pm-date').value || today(), acc = $('pm-acc').value, editId = $('pm-edit-id').value;
  if (POS_MODE === 'sale') {
    const customerName = $('pm-party-name').value.trim() || 'Walk-in Client';
    if (due > 0 && customerName === 'Walk-in Client') return alert('???? ????? ???????? ??????? ????!');
    const res = await window.api.saveSale({ id: editId || null, items: CART, discount, total, paid, due, method: acc, date, customerId: Number($('pm-party-id').value) || null, customerCode: $('pm-party-code').value, customerName, customerPhone: $('pm-party-phone').value.trim() });
    if (!res.ok) return alert(res.msg);
    DB = res.db; closeM('pos-modal'); renderAll(); printInv(res.invId);
  } else {
    const supplierId = Number($('pm-party-id').value);
    if (!supplierId) return alert('????????? ????? ??? ??????? ????!');
    const res = await window.api.savePurchase({ id: editId ? Number(editId) : null, supplierId, items: CART, discount, total, totalCost: total, qty: CART.reduce((a, c) => a + c.qty, 0), paid, due, account: acc, date });
    if (!res.ok) return alert(res.msg);
    DB = res.db; closeM('pos-modal'); renderAll(); printPur(res.voucherNo);
  }
}

function fmtItemsSummary(items) {
  return (items || []).slice(0, 2).map(i => {
    const m = medOf(i.id), br = i.brand ?? m.brand ?? '';
    return `${esc(i.name)}${br ? ' [' + esc(br) + ']' : ''} ×${i.qty}`;
  }).join(', ') + ((items || []).length > 2 ? ` +${items.length - 2}` : '');
}

function rSales() {
  const q = $('sales-q').value.trim().toLowerCase(), adm = isAdm(), showProf = hasPerm('profit_view');
  $('sales-tb').innerHTML = DB.sales.filter(s => s.id.toLowerCase().includes(q) || (s.customerName || '').toLowerCase().includes(q) || (s.customerPhone || '').includes(q) || (s.customerCode || '').toLowerCase().includes(q)).map(s => `
    <tr><td><b>${esc(s.id)}</b></td><td>${new Date(s.date).toLocaleDateString()}</td><td>${esc(s.customerCode ? s.customerCode + ' ' : '')}${esc(s.customerName)}</td><td><small>${fmtItemsSummary(s.items)}</small></td><td>?${s.total.toFixed(2)}</td><td>?${(s.paid ?? s.total).toFixed(2)} / <span style="color:var(--d)">?${(s.due || 0).toFixed(2)}</span></td>
    ${showProf ? `<td style="color:var(--ok)">?${(s.profit || 0).toFixed(2)}</td>` : ''}<td>${lBtn('sales', s)}</td>
    <td><button class="btn-sm btn-k" onclick="printInv('${esc(s.id)}')">???</button> ${!s.locked ? `<button class="btn-sm" onclick="openPosModal('sale','${esc(s.id)}')">Edit</button>` : ''} ${!s.locked && adm ? `<button class="btn-d btn-sm" onclick="delSale('${esc(s.id)}')">Del</button>` : ''}</td></tr>
  `).join('') || '<tr><td colspan="9">???? ???</td></tr>';
}
async function delSale(id) { if (confirm('?????? ????? ??????')) { const r = await window.api.delSale(id); if (!r.ok) return alert(r.msg); DB = r.db; renderAll(); } }
function printInv(id) {
  const s = DB.sales.find(x => x.id === id); if (!s) return;
  const rows = s.items.map(i => {
    const m = medOf(i.id), br = i.brand ?? m.brand ?? '', gen = i.generic ?? m.generic ?? '';
    return `<tr>
      <td>${esc(i.name)}<span class="pos-only-sub" style="display:none;font-size:9px;color:#475569">${br ? '<br>' + esc(br) : ''}</span></td>
      <td class="pos-hide">${esc(br || '-')}</td>
      <td class="pos-hide">${esc(gen || '-')}</td>
      <td class="r">${i.qty}</td>
      <td class="r">${i.price}</td>
      <td class="r">${(i.price * i.qty).toFixed(2)}</td>
    </tr>`;
  }).join('');
  openPrint(`Sale Invoice ${s.id}`, `
    <div><b>${esc(s.id)}</b> | ${new Date(s.date).toLocaleString()}<br>Client: ${esc(s.customerCode ? s.customerCode + ' - ' : '')}${esc(s.customerName)}${s.customerPhone ? ' (' + esc(s.customerPhone) + ')' : ''}</div>
    <table><thead><tr><th>Item</th><th class="pos-hide">Brand</th><th class="pos-hide">Generic</th><th class="r">Qty</th><th class="r">Rate</th><th class="r">Total</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="r" style="margin-top:6px">Discount: ?${s.discount || 0} | <b>Total: ?${s.total.toFixed(2)}</b><br>Paid (${esc(s.method)}): ?${(s.paid ?? s.total).toFixed(2)} ${s.due > 0 ? `| <b>Due: ?${s.due.toFixed(2)}</b>` : ''}</p>
    <div class="c" style="margin-top:8px;font-size:10.5px;color:#475569;border-top:1px dashed #cbd5e1;padding-top:4px">???????! ???? ??????</div>
  `, false);
}

function rPurchases() {
  const q = $('pur-q').value.trim().toLowerCase(), adm = isAdm();
  $('pur-tb').innerHTML = DB.purchases.filter(p => (p.voucherNo || '').toLowerCase().includes(q) || (p.supplierName || '').toLowerCase().includes(q)).map(p => `
    <tr><td><b>${esc(p.voucherNo)}</b></td><td>${new Date(p.date).toLocaleDateString()}</td><td>${esc(p.supplierName)}</td><td><small>${fmtItemsSummary(p.items)}</small></td><td>?${(p.total ?? p.totalCost).toFixed(2)}</td><td>?${p.paid}/?${p.due}</td><td>${lBtn('purchases', p)}</td>
    <td><button class="btn-sm btn-k" onclick="printPur('${esc(p.voucherNo)}')">???</button> ${!p.locked ? `<button class="btn-sm" onclick="openPosModal('purchase',${p.id})">Edit</button>` : ''} ${!p.locked && adm ? `<button class="btn-d btn-sm" onclick="delPur(${p.id})">Del</button>` : ''}</td></tr>
  `).join('') || '<tr><td colspan="8">???? ???</td></tr>';
}
async function delPur(id) { if (confirm('????? ??????')) { const r = await window.api.delPurchase(id); if (!r.ok) return alert(r.msg); DB = r.db; renderAll(); } }
function printPur(vNo) {
  const p = DB.purchases.find(x => x.voucherNo === vNo); if (!p) return;
  const rows = (p.items || []).map(i => {
    const m = medOf(i.id), br = i.brand ?? m.brand ?? '', gen = i.generic ?? m.generic ?? '';
    return `<tr>
      <td>${esc(i.name)}${i.expiry ? ` (Exp:${esc(i.expiry)})` : ''}<span class="pos-only-sub" style="display:none;font-size:9px;color:#475569">${br ? '<br>' + esc(br) : ''}</span></td>
      <td class="pos-hide">${esc(br || '-')}</td>
      <td class="pos-hide">${esc(gen || '-')}</td>
      <td class="r">${i.qty}</td>
      <td class="r">${i.price.toFixed(2)}</td>
      <td class="r">${(i.price * i.qty).toFixed(2)}</td>
    </tr>`;
  }).join('');
  openPrint(`Purchase ${p.voucherNo}`, `<div><b>${esc(p.voucherNo)}</b> | ${new Date(p.date).toLocaleDateString()}<br>Supplier: ${esc(p.supplierName)}</div><table><thead><tr><th>Item</th><th class="pos-hide">Brand</th><th class="pos-hide">Generic</th><th class="r">Qty</th><th class="r">Buy</th><th class="r">Total</th></tr></thead><tbody>${rows}</tbody></table><p class="r"><b>Total: ?${(p.total ?? p.totalCost).toFixed(2)}</b> | Paid (${esc(p.account)}): ?${p.paid} | Due: ?${p.due}</p>`, false);
}

// SALES & PURCHASE RETURN POPUPS
function openSrModal(editId = null) {
  SR_CUST_ID = null; $('sr-id').value = editId || ''; $('sr-inv').value = ''; $('sr-date').value = today();
  const meds = DB.medicines.filter(isActiveMed).slice(0, 200);
  $('sr-med').innerHTML = meds.map(m => `<option value="${m.id}">${esc(m.code)} - ${esc(m.name)} (${esc(m.brand || '-')})</option>`).join('');
  if (editId) {
    const r = DB.salesReturns.find(x => x.id === editId); if (!r || r.locked) return alert('?? ???!');
    SR_CUST_ID = r.customerId; $('sr-inv').value = r.invoiceId || ''; $('sr-med').value = r.medId; $('sr-qty').value = r.qty; $('sr-amt').value = r.amount; $('sr-mode').value = r.refundMode; $('sr-acc').value = r.account; $('sr-date').value = r.date.split('T')[0];
  } else { $('sr-qty').value = ''; $('sr-amt').value = ''; }
  openM('sr-modal');
}
function findSR() {
  const s = DB.sales.find(x => x.id.toUpperCase() === $('sr-inv').value.trim().toUpperCase()); if (!s) return alert('????? ?????!');
  SR_CUST_ID = s.customerId;
  $('sr-med').innerHTML = s.items.map(i => `<option value="${i.id}">${esc(i.name)} (Sold:${i.qty})</option>`).join('');
  $('sr-qty').value = 1; $('sr-amt').value = s.items[0]?.price || 0;
}
async function saveSR() {
  const id = $('sr-id').value ? Number($('sr-id').value) : null, medId = Number($('sr-med').value), qty = parseInt($('sr-qty').value), amount = parseFloat($('sr-amt').value);
  if (!medId || !qty || isNaN(amount)) return alert('???? ???!');
  const r = await window.api.saveReturn({ type: 'sales', id, invoiceId: $('sr-inv').value.trim(), customerId: SR_CUST_ID, medId, qty, amount, refundMode: $('sr-mode').value, account: $('sr-acc').value, date: $('sr-date').value });
  if (!r.ok) return alert(r.msg); DB = r.db; closeM('sr-modal'); renderAll();
}
function rSR() {
  $('sr-tb').innerHTML = DB.salesReturns.map(r => {
    const m = medOf(r.medId);
    return `<tr><td><b>${esc(r.voucherNo)}</b></td><td>${new Date(r.date).toLocaleDateString()}</td><td>${esc(r.invoiceId || '-')}</td><td>${esc(r.medName)}</td><td>${esc(r.brand ?? m.brand ?? '-')}</td><td>${esc(r.generic ?? m.generic ?? '-')}</td><td>${r.qty}</td><td>?${r.amount}</td><td>${esc(r.refundMode)}</td><td>${lBtn('salesReturns', r)}</td><td>${!r.locked ? `<button class="btn-sm" onclick="openSrModal(${r.id})">Edit</button>` : ''} ${!r.locked && isAdm() ? `<button class="btn-d btn-sm" onclick="delRet('sales',${r.id})">Del</button>` : ''}</td></tr>`;
  }).join('') || '<tr><td colspan="11">???</td></tr>';
}

function openPrModal(editId = null) {
  $('pr-id').value = editId || ''; $('pr-date').value = today();
  $('pr-sup').innerHTML = DB.suppliers.map(s => `<option value="${s.id}">${esc(s.code)} - ${esc(s.name)}</option>`).join('');
  const meds = DB.medicines.filter(isActiveMed).slice(0, 200);
  $('pr-med').innerHTML = meds.map(m => `<option value="${m.id}">${esc(m.code)} - ${esc(m.name)} (${esc(m.brand || '-')})</option>`).join('');
  if (editId) {
    const r = DB.purchaseReturns.find(x => x.id === editId); if (!r || r.locked) return alert('?? ???!');
    $('pr-sup').value = r.supplierId; $('pr-med').value = r.medId; $('pr-qty').value = r.qty; $('pr-amt').value = r.amount; $('pr-mode').value = r.refundMode; $('pr-acc').value = r.account; $('pr-date').value = r.date.split('T')[0];
  } else { $('pr-qty').value = ''; $('pr-amt').value = ''; }
  openM('pr-modal');
}
async function savePR() {
  const id = $('pr-id').value ? Number($('pr-id').value) : null, supplierId = Number($('pr-sup').value), medId = Number($('pr-med').value), qty = parseInt($('pr-qty').value), amount = parseFloat($('pr-amt').value);
  if (!supplierId || !medId || !qty || isNaN(amount)) return alert('???? ???!');
  const r = await window.api.saveReturn({ type: 'purchase', id, supplierId, medId, qty, amount, refundMode: $('pr-mode').value, account: $('pr-acc').value, date: $('pr-date').value });
  if (!r.ok) return alert(r.msg); DB = r.db; closeM('pr-modal'); renderAll();
}
function rPR() {
  $('pr-tb').innerHTML = DB.purchaseReturns.map(r => {
    const m = medOf(r.medId);
    return `<tr><td><b>${esc(r.voucherNo)}</b></td><td>${new Date(r.date).toLocaleDateString()}</td><td>${esc(r.supplierName)}</td><td>${esc(r.medName)}</td><td>${esc(r.brand ?? m.brand ?? '-')}</td><td>${esc(r.generic ?? m.generic ?? '-')}</td><td>${r.qty}</td><td>?${r.amount}</td><td>${esc(r.refundMode)}</td><td>${lBtn('purchaseReturns', r)}</td><td>${!r.locked ? `<button class="btn-sm" onclick="openPrModal(${r.id})">Edit</button>` : ''} ${!r.locked && isAdm() ? `<button class="btn-d btn-sm" onclick="delRet('purchase',${r.id})">Del</button>` : ''}</td></tr>`;
  }).join('') || '<tr><td colspan="11">???</td></tr>';
}
async function delRet(type, id) { if (confirm('??????')) { const r = await window.api.delReturn({ type, id }); if (!r.ok) return alert(r.msg); DB = r.db; renderAll(); } }

// RECEIPT & PAYMENT POPUPS
const fClients = q => DB.customers.filter(c => !q || c.name.toLowerCase().includes(q.toLowerCase()) || (c.phone || '').includes(q) || (c.code || '').toLowerCase().includes(q.toLowerCase()));
function filterRcSelect() { $('rc-c').innerHTML = '<option value="">-- Select Client --</option>' + fClients($('rc-q').value).map(c => `<option value="${c.id}">${esc(c.code)} - ${esc(c.name)} (${esc(c.phone || '-')}) Due:?${c.due.toFixed(0)}</option>`).join(''); }
function updRcPrev() { const c = DB.customers.find(x => x.id === Number($('rc-c').value)); $('rc-prev').innerText = '? ' + (c ? c.due.toFixed(2) : '0'); if (c && !$('rc-id').value) $('rc-amt').value = c.due > 0 ? c.due : ''; }
function openRcModal(editId = null) {
  $('rc-id').value = editId || ''; $('rc-q').value = ''; $('rc-date').value = today(); filterRcSelect();
  if (editId) { const r = DB.dueHistory.find(x => x.id === editId); if (!r || r.locked) return alert('?? ???!'); $('rc-c').value = r.customerId; $('rc-amt').value = r.amount; $('rc-acc').value = r.method; $('rc-note').value = r.note || ''; $('rc-date').value = r.date.split('T')[0]; updRcPrev(); }
  else { $('rc-amt').value = ''; $('rc-note').value = ''; $('rc-prev').innerText = '? 0'; }
  openM('rc-modal');
}
async function saveRc() {
  const id = $('rc-id').value ? Number($('rc-id').value) : null, customerId = Number($('rc-c').value), amount = parseFloat($('rc-amt').value);
  if (!customerId || !amount || amount <= 0) return alert('???? ???? ???!');
  const r = await window.api.saveReceipt({ id, customerId, amount, method: $('rc-acc').value, note: $('rc-note').value, date: $('rc-date').value });
  if (!r.ok) return alert(r.msg); DB = r.db; closeM('rc-modal'); renderAll(); printRcObj(r.receipt);
}
function rReceipts() { $('rc-tb').innerHTML = DB.dueHistory.map(h => `<tr><td><b>${esc(h.receiptNo)}</b></td><td>${new Date(h.date).toLocaleDateString()}</td><td>${esc(h.customerName)}</td><td>${esc(h.method)}</td><td style="color:var(--ok)">?${h.amount}</td><td>${esc(h.note || '-')}</td><td>${lBtn('dueHistory', h)}</td><td><button class="btn-sm btn-k" onclick="printRcId(${h.id})">???</button> ${!h.locked ? `<button class="btn-sm" onclick="openRcModal(${h.id})">Edit</button>` : ''} ${!h.locked && isAdm() ? `<button class="btn-d btn-sm" onclick="delRc(${h.id})">Del</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="8">???</td></tr>'; }
function printRcId(id) { const r = DB.dueHistory.find(x => x.id === id); if (r) printRcObj(r); }
function printRcObj(r) { openPrint(`Money Receipt ${r.receiptNo}`, `<p><b>Receipt:</b> ${esc(r.receiptNo)} | <b>Date:</b> ${new Date(r.date).toLocaleDateString()}<br><b>Client:</b> ${esc(r.customerCode || '')} ${esc(r.customerName)} (${esc(r.phone || '-')})<br><b>Account:</b> ${esc(r.method)} | <b>Note:</b> ${esc(r.note || '-')}</p><table><tr><td>Prev Due</td><td class="r">?${(r.prevDue ?? r.amount).toFixed(2)}</td></tr><tr><th>Paid</th><th class="r">?${r.amount.toFixed(2)}</th></tr><tr><td>Remaining Due</td><td class="r">?${(r.remainingDue ?? 0).toFixed(2)}</td></tr></table>`, false); }
async function delRc(id) { if (confirm('??????')) { const r = await window.api.delReceipt(id); if (!r.ok) return alert(r.msg); DB = r.db; renderAll(); } }

function updSpPrev() { const s = DB.suppliers.find(x => x.id === Number($('sp-s').value)); $('sp-prev').innerText = '? ' + (s ? s.due.toFixed(2) : '0'); if (s && !$('sp-id').value) $('sp-amt').value = s.due > 0 ? s.due : ''; }
function openSpModal(editId = null, preSupId = null) {
  $('sp-id').value = editId || ''; $('sp-date').value = today();
  $('sp-s').innerHTML = '<option value="">-- Select Supplier --</option>' + DB.suppliers.map(s => `<option value="${s.id}">${esc(s.code)} - ${esc(s.name)} (Due:?${s.due.toFixed(0)})</option>`).join('');
  if (editId) { const p = DB.supplierPayments.find(x => x.id === editId); if (!p || p.locked) return alert('?? ???!'); $('sp-s').value = p.supplierId; $('sp-amt').value = p.amount; $('sp-acc').value = p.account; $('sp-note').value = p.note || ''; $('sp-date').value = p.date.split('T')[0]; updSpPrev(); }
  else if (preSupId) { $('sp-s').value = preSupId; $('sp-note').value = ''; updSpPrev(); }
  else { $('sp-amt').value = ''; $('sp-note').value = ''; $('sp-prev').innerText = '? 0'; }
  openM('sp-modal');
}
async function saveSp() {
  const id = $('sp-id').value ? Number($('sp-id').value) : null, supplierId = Number($('sp-s').value), amount = parseFloat($('sp-amt').value);
  if (!supplierId || !amount || amount <= 0) return alert('???? ???!');
  const r = await window.api.saveSupPay({ id, supplierId, amount, account: $('sp-acc').value, note: $('sp-note').value, date: $('sp-date').value });
  if (!r.ok) return alert(r.msg); DB = r.db; closeM('sp-modal'); renderAll();
}
function rPayments() {
  $('sp-tb').innerHTML = DB.supplierPayments.map(p => `<tr><td><b>${esc(p.voucherNo)}</b></td><td>${new Date(p.date).toLocaleDateString()}</td><td>${esc(p.supplierName)}</td><td>${esc(p.account)}</td><td>?${p.amount}</td><td>${lBtn('supplierPayments', p)}</td><td>${!p.locked ? `<button class="btn-sm" onclick="openSpModal(${p.id})">Edit</button>` : ''} ${!p.locked && isAdm() ? `<button class="btn-d btn-sm" onclick="delSp(${p.id})">Del</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="7">???</td></tr>';
  const all = [...DB.expenses.map(x => ({ ...x, col: 'expenses' })), ...DB.incomes.map(x => ({ ...x, col: 'incomes' }))].sort((a, b) => new Date(b.date) - new Date(a.date));
  $('ie-tb').innerHTML = all.map(x => `<tr><td><b>${esc(x.voucherNo)}</b></td><td>${new Date(x.date).toLocaleDateString()}</td><td>${esc(x.title)}</td><td>${esc(x.account)}</td><td style="color:${x.col === 'incomes' ? 'var(--ok)' : 'var(--d)'}">?${x.amount}</td><td>${lBtn(x.col, x)}</td><td>${!x.locked ? `<button class="btn-sm" onclick="openTxModal('${x.col}',${x.id})">Edit</button>` : ''} ${!x.locked && isAdm() ? `<button class="btn-d btn-sm" onclick="delTx('${x.col}',${x.id})">Del</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="7">???</td></tr>';
}
async function delSp(id) { if (confirm('??????')) { const r = await window.api.delSupPay(id); if (!r.ok) return alert(r.msg); DB = r.db; renderAll(); } }

function openTxModal(col = 'expenses', editId = null) {
  $('tx-id').value = editId || ''; $('tx-col').value = col; $('tx-date').value = today();
  if (editId) { const x = DB[col].find(i => i.id === editId); if (!x || x.locked) return alert('?? ???!'); $('tx-title').value = x.title; $('tx-amt').value = x.amount; $('tx-acc').value = x.account; $('tx-date').value = x.date.split('T')[0]; }
  else { $('tx-title').value = ''; $('tx-amt').value = ''; $('tx-acc').value = 'Cash'; }
  openM('tx-modal');
}
async function saveTx() {
  const id = $('tx-id').value ? Number($('tx-id').value) : null, col = $('tx-col').value, title = $('tx-title').value.trim(), amount = parseFloat($('tx-amt').value);
  if (!title || !amount || amount <= 0) return alert('???? ???!');
  const r = await window.api.saveTx({ col, id, title, amount, account: $('tx-acc').value, date: $('tx-date').value });
  if (r.ok === false) return alert(r.msg); DB = r.db || r; closeM('tx-modal'); renderAll();
}
async function delTx(col, id) { if (confirm('??????')) { const r = await window.api.delTx({ col, id }); if (!r.ok) return alert(r.msg); DB = r.db; renderAll(); } }

// STOCK, CLIENTS & SUPPLIERS MODALS
function openMedModal(id = null) {
  if (id) {
    const m = DB.medicines.find(x => x.id === id);
    $('m-id').value = m.id; $('m-code').value = m.code; $('m-bar').value = m.barcode || '';
    $('m-name').value = m.name; $('m-brand').value = m.brand || ''; $('m-gen').value = m.generic || '';
    $('m-bat').value = m.batch; $('m-exp').value = m.expiry; $('m-buy').value = m.buyPrice; $('m-sell').value = m.sellPrice; $('m-box').value = m.pcsPerBox; $('m-stk').value = m.stockPcs;
  } else {
    ['m-id','m-bar','m-name','m-brand','m-gen','m-exp','m-buy','m-sell','m-stk'].forEach(i => $(i).value = '');
    $('m-box').value = '10'; $('m-code').value = nextC('MED', DB.medicines); $('m-bat').value = nextC('BAT', DB.medicines, 'batch');
  }
  openM('med-modal');
}
async function saveMed() {
  const m = {
    id: $('m-id').value ? Number($('m-id').value) : null,
    code: $('m-code').value, barcode: $('m-bar').value.trim(),
    name: $('m-name').value.trim(), brand: $('m-brand').value.trim(), generic: $('m-gen').value.trim(),
    batch: $('m-bat').value.trim(), expiry: $('m-exp').value,
    buyPrice: parseFloat($('m-buy').value) || 0, sellPrice: parseFloat($('m-sell').value),
    pcsPerBox: parseInt($('m-box').value) || 10, stockPcs: parseInt($('m-stk').value)
  };
  if (!m.name || !m.expiry || isNaN(m.sellPrice) || isNaN(m.stockPcs)) return alert('???? ???!');
  DB = await window.api.saveMed(m); closeM('med-modal'); renderAll();
}
async function delMed(id) { if (confirm('??????')) { DB = await window.api.delMed(id); renderAll(); } }
async function loadBdCatalog() {
  const r = await window.api.importBdMedicines();
  if (r.ok) {
    DB = r.db;
    renderAll();
    alert(`???! ???? ${r.added} ?? BD Medicine ??? ????? (???: ${r.total} ??)? Purchase Popup ???? ???? ????? ??? ????? ???????`);
  }
}
function getStkList() {
  const q = $('sk-q').value.trim().toLowerCase(), f = $('sk-f').value;
  return DB.medicines.filter(m =>
    (!q || m.name.toLowerCase().includes(q) || (m.brand || '').toLowerCase().includes(q) || (m.generic || '').toLowerCase().includes(q) || (m.code || '').toLowerCase().includes(q) || (m.batch || '').toLowerCase().includes(q) || (m.barcode || '').toLowerCase().includes(q)) &&
    (f === 'instock' ? m.stockPcs > 0 : f === 'low' ? (isActiveMed(m) && m.stockPcs < 20) : f === 'exp' ? (isActiveMed(m) && dUntil(m.expiry) <= 30) : true)
  );
}
function rStock() {
  const list = getStkList();
  let q = 0, b = 0, s = 0;
  list.forEach(m => { q += m.stockPcs; b += (m.buyPrice || 0) * m.stockPcs; s += m.sellPrice * m.stockPcs; });
  const visible = list.slice(0, 200);
  $('sk-note').innerText = list.length > 200 ? `Showing first 200 of ${list.length} items — ????????? ???? ???? ????? Search ????? ??????` : `Showing ${list.length} items`;
  $('sk-tb').innerHTML = visible.map(m => `<tr><td><b>${esc(m.code)}</b></td><td><b>${esc(m.name)}</b></td><td>${esc(m.brand || '-')}</td><td>${esc(m.generic || '-')}</td><td>${esc(m.batch)}</td><td>${esc(m.expiry)}</td><td>?${m.buyPrice}/?${m.sellPrice}</td><td>${m.stockPcs}</td><td>?${((m.buyPrice || 0) * m.stockPcs).toFixed(2)}</td><td><button class="btn-sm" onclick="openMedModal(${m.id})">Edit</button> <button class="btn-d btn-sm" onclick="delMed(${m.id})">Del</button></td></tr>`).join('') || '<tr><td colspan="10">???</td></tr>';
  $('sk-cnt').innerText = list.length; $('sk-qty').innerText = q; $('sk-bval').innerText = '? ' + b.toFixed(2); $('sk-sval').innerText = '? ' + s.toFixed(2);
}
function printStock() {
  let tot = 0;
  const rows = getStkList().slice(0, 500).map(m => { tot += (m.buyPrice || 0) * m.stockPcs; return `<tr><td>${esc(m.code)}</td><td>${esc(m.name)}</td><td class="pos-hide">${esc(m.brand || '-')}</td><td class="pos-hide">${esc(m.generic || '-')}</td><td class="pos-hide">${esc(m.batch)}</td><td class="pos-hide">${esc(m.expiry)}</td><td class="r">${m.stockPcs}</td><td class="r">${((m.buyPrice || 0) * m.stockPcs).toFixed(2)}</td></tr>`; }).join('');
  openPrint('Stock Report', `<table><thead><tr><th>ID</th><th>Item Name</th><th class="pos-hide">Brand</th><th class="pos-hide">Generic</th><th class="pos-hide">Batch</th><th class="pos-hide">Expiry</th><th class="r">Stock</th><th class="r">Value</th></tr></thead><tbody>${rows}</tbody><tfoot><tr><th colspan="7" class="r">Total:</th><th class="r">? ${tot.toFixed(2)}</th></tr></tfoot></table>`);
}

function openCustModal(id = null) {
  if (id) { const c = DB.customers.find(x => x.id === id); $('c-id').value = c.id; $('c-code').value = c.code; $('c-name').value = c.name; $('c-phone').value = c.phone || ''; $('c-addr').value = c.address || ''; $('c-due').value = c.due; }
  else { ['c-id','c-name','c-phone','c-addr'].forEach(i => $(i).value = ''); $('c-due').value = '0'; $('c-code').value = nextC('C', DB.customers); }
  openM('cust-modal');
}
async function saveCust() { const c = { id: $('c-id').value ? Number($('c-id').value) : null, name: $('c-name').value.trim(), phone: $('c-phone').value.trim(), address: $('c-addr').value.trim(), due: parseFloat($('c-due').value) || 0 }; if (!c.name) return alert('??? ???!'); DB = await window.api.saveCust(c); closeM('cust-modal'); renderAll(); }
async function delCust(id) { if (confirm('??????')) { DB = await window.api.delCust(id); renderAll(); } }
function rClients() { const list = fClients($('c-q').value).filter(c => $('c-f').value === 'due' ? c.due > 0 : true); $('c-totdue').innerText = list.reduce((a, c) => a + c.due, 0).toFixed(2); $('c-tb').innerHTML = list.map(c => `<tr><td><b>${esc(c.code)}</b></td><td>${esc(c.name)}</td><td>${esc(c.phone || '-')}</td><td>${esc(c.address || '-')}</td><td style="color:var(--d);font-weight:700">?${c.due.toFixed(2)}</td><td><button class="btn-sm btn-k" onclick="openCustModal(${c.id})">Edit</button> <button class="btn-d btn-sm" onclick="delCust(${c.id})">Del</button></td></tr>`).join(''); }
function printDue() { let t = 0; const rows = DB.customers.filter(c => c.due > 0).map(c => { t += c.due; return `<tr><td>${esc(c.code)}</td><td>${esc(c.name)}</td><td>${esc(c.phone || '-')}</td><td class="r">${c.due.toFixed(2)}</td></tr>`; }).join(''); openPrint('Due List', `<table><thead><tr><th>ID</th><th>Name</th><th>Mobile</th><th class="r">Due (?)</th></tr></thead><tbody>${rows}</tbody><tfoot><tr><th colspan="3" class="r">Total:</th><th class="r">? ${t.toFixed(2)}</th></tr></tfoot></table>`); }

function openSupModal(id = null) {
  if (id) { const s = DB.suppliers.find(x => x.id === id); $('s-id').value = s.id; $('s-code').value = s.code; $('s-name').value = s.name; $('s-comp').value = s.company || ''; $('s-phone').value = s.phone || ''; $('s-due').value = s.due; }
  else { ['s-id','s-name','s-comp','s-phone'].forEach(i => $(i).value = ''); $('s-due').value = '0'; $('s-code').value = nextC('S', DB.suppliers); }
  openM('sup-modal');
}
async function saveSup() { const s = { id: $('s-id').value ? Number($('s-id').value) : null, name: $('s-name').value.trim(), company: $('s-comp').value.trim(), phone: $('s-phone').value.trim(), due: parseFloat($('s-due').value) || 0 }; if (!s.name) return alert('??? ???!'); DB = await window.api.saveSup(s); closeM('sup-modal'); renderAll(); }
async function delSup(id) { if (confirm('??????')) { DB = await window.api.delSup(id); renderAll(); } }
function rSups() { const q = $('s-q').value.toLowerCase(), list = DB.suppliers.filter(s => !q || s.name.toLowerCase().includes(q) || (s.phone || '').includes(q) || (s.code || '').toLowerCase().includes(q)); $('s-totdue').innerText = list.reduce((a, s) => a + s.due, 0).toFixed(2); $('s-tb').innerHTML = list.map(s => `<tr><td><b>${esc(s.code)}</b></td><td>${esc(s.name)}</td><td>${esc(s.company || '-')}</td><td>${esc(s.phone || '-')}</td><td style="color:var(--d);font-weight:700">?${s.due.toFixed(2)}</td><td><button class="btn-sm btn-k" onclick="openSupModal(${s.id})">Edit</button> <button class="btn-d btn-sm" onclick="delSup(${s.id})">Del</button></td></tr>`).join(''); }

// SEPARATE LEDGERS, PERSONAL LEDGER & DAY CASH
function rLedgerSelects() {
  const cCur = $('cl-c').value, cList = fClients($('cl-q').value);
  $('cl-c').innerHTML = '<option value="">-- Select Client --</option>' + cList.map(c => `<option value="${c.id}">${esc(c.code)} - ${esc(c.name)} (${esc(c.phone || '-')})</option>`).join('');
  if (cCur) $('cl-c').value = cCur;
  const sCur = $('sl-s').value, sq = $('sl-q').value.toLowerCase(), sList = DB.suppliers.filter(s => !sq || s.name.toLowerCase().includes(sq) || (s.code || '').toLowerCase().includes(sq));
  $('sl-s').innerHTML = '<option value="">-- Select Supplier --</option>' + sList.map(s => `<option value="${s.id}">${esc(s.code)} - ${esc(s.name)}</option>`).join('');
  if (sCur) $('sl-s').value = sCur;
}
function getCLRows() {
  const c = DB.customers.find(x => x.id === Number($('cl-c').value)), f = $('cl-from').value, t = $('cl-to').value; if (!c) return { c: null, rows: [] };
  const ev = []; if (c.openingDue > 0) ev.push({ date: '1970-01-01', ref: 'OPEN', desc: 'Opening Due', dr: c.openingDue, cr: 0 });
  DB.sales.filter(s => s.customerId === c.id || (!s.customerId && s.customerName === c.name)).forEach(s => ev.push({ date: s.date, ref: s.id, desc: `Sale (Total:?${s.total})`, dr: s.due || 0, cr: 0 }));
  DB.dueHistory.filter(h => h.customerId === c.id).forEach(h => ev.push({ date: h.date, ref: h.receiptNo, desc: `Receipt (${h.method})`, dr: 0, cr: h.amount }));
  DB.salesReturns.filter(r => r.customerId === c.id && r.refundMode === 'AdjustDue').forEach(r => ev.push({ date: r.date, ref: r.voucherNo, desc: `Return (${r.medName})`, dr: 0, cr: r.amount }));
  ev.sort((a, b) => new Date(a.date) - new Date(b.date)); let bal = 0;
  return { c, rows: ev.map(x => { bal += x.dr - x.cr; return { ...x, bal }; }).filter(x => x.ref === 'OPEN' || inRng(x.date, f, t)) };
}
function rCLedger() { $('cl-tb').innerHTML = getCLRows().rows.map(r => `<tr><td>${r.ref === 'OPEN' ? '-' : new Date(r.date).toLocaleDateString()}</td><td><b>${esc(r.ref)}</b></td><td>${esc(r.desc)}</td><td>${r.dr || '-'}</td><td>${r.cr || '-'}</td><td><b>?${r.bal.toFixed(2)}</b></td></tr>`).join('') || '<tr><td colspan="6">???????? ??????? ????</td></tr>'; }
function printCLedger() { const { c, rows } = getCLRows(); if (!c) return alert('???????? ??????? ????!'); openPrint(`Client Ledger - ${c.code} ${c.name}`, `<table><thead><tr><th>Date</th><th>Voucher</th><th>Details</th><th class="r">Due(+)</th><th class="r">Paid(-)</th><th class="r">Bal</th></tr></thead><tbody>${rows.map(r => `<tr><td>${r.ref === 'OPEN' ? '-' : new Date(r.date).toLocaleDateString()}</td><td>${esc(r.ref)}</td><td>${esc(r.desc)}</td><td class="r">${r.dr || '-'}</td><td class="r">${r.cr || '-'}</td><td class="r"><b>${r.bal.toFixed(2)}</b></td></tr>`).join('')}</tbody></table>`); }

function getSLRows() {
  const s = DB.suppliers.find(x => x.id === Number($('sl-s').value)), f = $('sl-from').value, t = $('sl-to').value; if (!s) return { s: null, rows: [] };
  const ev = []; if (s.openingDue > 0) ev.push({ date: '1970-01-01', ref: 'OPEN', desc: 'Opening Due', dr: s.openingDue, cr: 0 });
  DB.purchases.filter(p => p.supplierId === s.id).forEach(p => ev.push({ date: p.date, ref: p.voucherNo, desc: `Purchase (${(p.items || []).length} items)`, dr: p.due || 0, cr: 0 }));
  DB.supplierPayments.filter(p => p.supplierId === s.id).forEach(p => ev.push({ date: p.date, ref: p.voucherNo, desc: `Paid (${p.account})`, dr: 0, cr: p.amount }));
  DB.purchaseReturns.filter(r => r.supplierId === s.id && r.refundMode === 'AdjustDue').forEach(r => ev.push({ date: r.date, ref: r.voucherNo, desc: `Pur Return (${r.medName})`, dr: 0, cr: r.amount }));
  ev.sort((a, b) => new Date(a.date) - new Date(b.date)); let bal = 0;
  return { s, rows: ev.map(x => { bal += x.dr - x.cr; return { ...x, bal }; }).filter(x => x.ref === 'OPEN' || inRng(x.date, f, t)) };
}
function rSLedger() { $('sl-tb').innerHTML = getSLRows().rows.map(r => `<tr><td>${r.ref === 'OPEN' ? '-' : new Date(r.date).toLocaleDateString()}</td><td><b>${esc(r.ref)}</b></td><td>${esc(r.desc)}</td><td>${r.dr || '-'}</td><td>${r.cr || '-'}</td><td><b>?${r.bal.toFixed(2)}</b></td></tr>`).join('') || '<tr><td colspan="6">????????? ??????? ????</td></tr>'; }
function printSLedger() { const { s, rows } = getSLRows(); if (!s) return alert('????????? ??????? ????!'); openPrint(`Supplier Ledger - ${s.code} ${s.name}`, `<table><thead><tr><th>Date</th><th>Voucher</th><th>Details</th><th class="r">Bill(+)</th><th class="r">Paid(-)</th><th class="r">Bal</th></tr></thead><tbody>${rows.map(r => `<tr><td>${r.ref === 'OPEN' ? '-' : new Date(r.date).toLocaleDateString()}</td><td>${esc(r.ref)}</td><td>${esc(r.desc)}</td><td class="r">${r.dr || '-'}</td><td class="r">${r.cr || '-'}</td><td class="r"><b>${r.bal.toFixed(2)}</b></td></tr>`).join('')}</tbody></table>`); }

function getAccTx(acc) {
  const tx = [];
  DB.sales.forEach(s => { const a = s.paid ?? s.total; if ((s.method || 'Cash') === acc && a > 0) tx.push({ date: s.date, ref: s.id, desc: 'POS Sale', inA: a, outA: 0 }); });
  DB.dueHistory.forEach(h => { if ((h.method || 'Cash') === acc) tx.push({ date: h.date, ref: h.receiptNo, desc: `Receipt: ${h.customerName}`, inA: h.amount, outA: 0 }); });
  DB.incomes.forEach(i => { if ((i.account || 'Cash') === acc) tx.push({ date: i.date, ref: i.voucherNo, desc: i.title, inA: i.amount, outA: 0 }); });
  DB.expenses.forEach(e => { if ((e.account || 'Cash') === acc) tx.push({ date: e.date, ref: e.voucherNo, desc: e.title, inA: 0, outA: e.amount }); });
  DB.purchases.forEach(p => { if ((p.account || 'Cash') === acc && p.paid > 0) tx.push({ date: p.date, ref: p.voucherNo, desc: `Purchase: ${p.supplierName}`, inA: 0, outA: p.paid }); });
  DB.supplierPayments.forEach(sp => { if ((sp.account || 'Cash') === acc) tx.push({ date: sp.date, ref: sp.voucherNo, desc: `Sup Pay: ${sp.supplierName}`, inA: 0, outA: sp.amount }); });
  DB.salesReturns.forEach(r => { if (r.refundMode === 'CashRefund' && (r.account || 'Cash') === acc) tx.push({ date: r.date, ref: r.voucherNo, desc: `SR: ${r.medName}`, inA: 0, outA: r.amount }); });
  DB.purchaseReturns.forEach(r => { if (r.refundMode === 'CashRefund' && (r.account || 'Cash') === acc) tx.push({ date: r.date, ref: r.voucherNo, desc: `PR: ${r.medName}`, inA: r.amount, outA: 0 }); });
  DB.transfers.forEach(t => { if (t.fromAccount === acc) tx.push({ date: t.date, ref: t.voucherNo, desc: `To ${t.toAccount}`, inA: 0, outA: t.amount }); if (t.toAccount === acc) tx.push({ date: t.date, ref: t.voucherNo, desc: `From ${t.fromAccount}`, inA: t.amount, outA: 0 }); });
  (DB.ownerLedger || []).forEach(o => { if ((o.account || 'Cash') === acc) tx.push({ date: o.date, ref: o.voucherNo, desc: `${o.type === 'in' ? 'Owner In' : 'Owner Withdraw'}: ${o.title}`, inA: o.type === 'in' ? o.amount : 0, outA: o.type === 'out' ? o.amount : 0 }); });
  return tx.sort((a, b) => new Date(a.date) - new Date(b.date));
}
function rAccounts() {
  ['Cash','bKash','Nagad','Bank'].forEach(a => $('bal-' + a).innerText = '? ' + getAccTx(a).reduce((s, t) => s + t.inA - t.outA, 0).toFixed(2));
  $('tr-tb').innerHTML = DB.transfers.map(t => `<tr><td><b>${esc(t.voucherNo)}</b></td><td>${new Date(t.date).toLocaleDateString()}</td><td>${esc(t.fromAccount)} ? ${esc(t.toAccount)}</td><td>?${t.amount}</td><td>${esc(t.note || '-')}</td><td>${lBtn('transfers', t)}</td><td>${!t.locked ? `<button class="btn-sm" onclick="openTrModal(${t.id})">Edit</button>` : ''} ${!t.locked && isAdm() ? `<button class="btn-d btn-sm" onclick="delTx('transfers',${t.id})">Del</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="7">???</td></tr>';
  rAccLedger();
}
function openTrModal(editId = null) {
  $('tr-id').value = editId || ''; $('tr-date').value = today();
  if (editId) { const t = DB.transfers.find(x => x.id === editId); if (!t || t.locked) return alert('?? ???!'); $('tr-from').value = t.fromAccount; $('tr-to').value = t.toAccount; $('tr-amt').value = t.amount; $('tr-note').value = t.note || ''; $('tr-date').value = t.date.split('T')[0]; }
  else { $('tr-amt').value = ''; $('tr-note').value = ''; }
  openM('tr-modal');
}
async function saveTr() {
  const id = $('tr-id').value ? Number($('tr-id').value) : null, f = $('tr-from').value, t = $('tr-to').value, amt = parseFloat($('tr-amt').value);
  if (f === t || !amt || amt <= 0) return alert('???? ???? ???!');
  const r = await window.api.saveTx({ col: 'transfers', id, fromAccount: f, toAccount: t, amount: amt, note: $('tr-note').value, date: $('tr-date').value });
  if (r.ok === false) return alert(r.msg); DB = r.db || r; closeM('tr-modal'); renderAll();
}
function rAccLedger() { const acc = $('al-acc').value, f = $('al-from').value, t = $('al-to').value; let bal = 0; const rows = getAccTx(acc).map(x => { bal += x.inA - x.outA; return { ...x, bal }; }).filter(x => inRng(x.date, f, t)); $('al-tb').innerHTML = rows.map(r => `<tr><td>${new Date(r.date).toLocaleDateString()}</td><td>${esc(r.ref)}</td><td>${esc(r.desc)}</td><td>${r.inA || '-'}</td><td>${r.outA || '-'}</td><td><b>?${r.bal.toFixed(2)}</b></td></tr>`).join(''); }
function printAccLedger() { const acc = $('al-acc').value, f = $('al-from').value, t = $('al-to').value; let bal = 0; const rows = getAccTx(acc).map(x => { bal += x.inA - x.outA; return { ...x, bal }; }).filter(x => inRng(x.date, f, t)); openPrint(`${acc} Ledger`, `<table><thead><tr><th>Date</th><th>Voucher</th><th>Details</th><th class="r">In</th><th class="r">Out</th><th class="r">Bal</th></tr></thead><tbody>${rows.map(r => `<tr><td>${new Date(r.date).toLocaleDateString()}</td><td>${esc(r.ref)}</td><td>${esc(r.desc)}</td><td class="r">${r.inA || '-'}</td><td class="r">${r.outA || '-'}</td><td class="r"><b>${r.bal.toFixed(2)}</b></td></tr>`).join('')}</tbody></table>`); }

// PERSONAL / OWNER LEDGER
function getPLRows() {
  const tp = $('pl-type').value, acc = $('pl-acc').value, f = $('pl-from').value, t = $('pl-to').value;
  return (DB.ownerLedger || []).filter(o =>
    (tp === 'all' || o.type === tp) &&
    (acc === 'all' || (o.account || 'Cash') === acc) &&
    inRng(o.date, f, t)
  ).sort((a, b) => new Date(b.date) - new Date(a.date));
}
function rPLedger() {
  const all = DB.ownerLedger || [];
  const totIn = all.filter(o => o.type === 'in').reduce((a, b) => a + b.amount, 0);
  const totOut = all.filter(o => o.type === 'out').reduce((a, b) => a + b.amount, 0);
  $('pl-in').innerText = '? ' + totIn.toFixed(2);
  $('pl-out').innerText = '? ' + totOut.toFixed(2);
  $('pl-net').innerText = '? ' + (totIn - totOut).toFixed(2);
  $('pl-tb').innerHTML = getPLRows().map(o => `
    <tr>
      <td>${new Date(o.date).toLocaleDateString()}</td>
      <td><b>${esc(o.voucherNo)}</b></td>
      <td><span class="badge ${o.type === 'in' ? 'b-ok' : 'b-r'}">${o.type === 'in' ? 'Cash In (+)' : 'Withdraw (-)'}</span></td>
      <td>${esc(o.title)}${o.note ? ` <small style="color:#64748b">(${esc(o.note)})</small>` : ''}</td>
      <td>${esc(o.account || 'Cash')}</td>
      <td style="color:var(--ok)">${o.type === 'in' ? '?' + o.amount.toFixed(2) : '-'}</td>
      <td style="color:var(--d)">${o.type === 'out' ? '?' + o.amount.toFixed(2) : '-'}</td>
      <td>${lBtn('ownerLedger', o)}</td>
      <td>${!o.locked ? `<button class="btn-sm" onclick="openPlModal(${o.id})">Edit</button>` : ''} ${!o.locked && isAdm() ? `<button class="btn-d btn-sm" onclick="delPl(${o.id})">Del</button>` : ''}</td>
    </tr>`).join('') || '<tr><td colspan="9">?????? ???</td></tr>';
}
function openPlModal(editId = null) {
  $('pl-id').value = editId || ''; $('pl-m-date').value = today();
  if (editId) {
    const o = (DB.ownerLedger || []).find(x => x.id === editId); if (!o || o.locked) return alert('?? ???!');
    $('pl-m-type').value = o.type; $('pl-m-title').value = o.title; $('pl-m-amt').value = o.amount; $('pl-m-acc').value = o.account || 'Cash'; $('pl-m-note').value = o.note || ''; $('pl-m-date').value = o.date.split('T')[0];
  } else {
    $('pl-m-type').value = 'in'; $('pl-m-title').value = ''; $('pl-m-amt').value = ''; $('pl-m-acc').value = 'Cash'; $('pl-m-note').value = '';
  }
  openM('pl-modal');
}
async function savePl() {
  const id = $('pl-id').value ? Number($('pl-id').value) : null, title = $('pl-m-title').value.trim(), amount = parseFloat($('pl-m-amt').value);
  if (!title || !amount || amount <= 0) return alert('Title ? ???? Amount ???!');
  const r = await window.api.saveOwnerTx({ id, type: $('pl-m-type').value, title, amount, account: $('pl-m-acc').value, note: $('pl-m-note').value, date: $('pl-m-date').value });
  if (!r.ok) return alert(r.msg); DB = r.db; closeM('pl-modal'); renderAll();
}
async function delPl(id) { if (confirm('????? ??????')) { const r = await window.api.delOwnerTx(id); if (!r.ok) return alert(r.msg); DB = r.db; renderAll(); } }
function printPLedger() {
  const rows = getPLRows(); let inn = 0, out = 0;
  const trs = rows.map(o => { if (o.type === 'in') inn += o.amount; else out += o.amount; return `<tr><td>${new Date(o.date).toLocaleDateString()}</td><td>${esc(o.voucherNo)}</td><td>${o.type === 'in' ? 'Cash In' : 'Withdraw'}</td><td>${esc(o.title)}</td><td>${esc(o.account)}</td><td class="r">${o.type === 'in' ? o.amount.toFixed(2) : '-'}</td><td class="r">${o.type === 'out' ? o.amount.toFixed(2) : '-'}</td></tr>`; }).join('');
  openPrint('Personal / Owner Cash Ledger', `<table><thead><tr><th>Date</th><th>Voucher</th><th>Type</th><th>Title</th><th>Acc</th><th class="r">In (+)</th><th class="r">Withdraw (-)</th></tr></thead><tbody>${trs}</tbody><tfoot><tr><th colspan="5" class="r">Total (Net: ?${(inn - out).toFixed(2)})</th><th class="r">?${inn.toFixed(2)}</th><th class="r">?${out.toFixed(2)}</th></tr></tfoot></table>`);
}

function getDayCash(day) { let op = 0, inn = 0, out = 0, items = []; getAccTx('Cash').forEach(t => { const d = t.date.split('T')[0]; if (d < day) op += t.inA - t.outA; else if (d === day) { inn += t.inA; out += t.outA; items.push(t); } }); return { op, inn, out, cl: op + inn - out, items }; }
function rDayCash() { const d = getDayCash($('dc-date').value || today()); $('dc-tb').innerHTML = `<tr><td>Opening Cash</td><td class="r"><b>?${d.op.toFixed(2)}</b></td></tr><tr><td>Cash In (+)</td><td style="color:var(--ok)">+?${d.inn.toFixed(2)}</td></tr><tr><td>Cash Out (-)</td><td style="color:var(--d)">-?${d.out.toFixed(2)}</td></tr><tr><th>Closing Cash</th><th>?${d.cl.toFixed(2)}</th></tr>`; $('dc-items-tb').innerHTML = d.items.map(t => `<tr><td><b>${esc(t.ref)}</b></td><td>${esc(t.desc)}</td><td style="color:var(--ok)">${t.inA || '-'}</td><td style="color:var(--d)">${t.outA || '-'}</td></tr>`).join('') || '<tr><td colspan="4">?????? ???</td></tr>'; }
function printDayCash() { const day = $('dc-date').value || today(), d = getDayCash(day); openPrint(`Day Cash Statement (${day})`, `<table><tr><td>Opening Cash</td><td class="r">?${d.op.toFixed(2)}</td></tr><tr><td>Cash In (+)</td><td class="r">?${d.inn.toFixed(2)}</td></tr><tr><td>Cash Out (-)</td><td class="r">?${d.out.toFixed(2)}</td></tr><tr><th>Closing Cash</th><th class="r">?${d.cl.toFixed(2)}</th></tr></table><table><thead><tr><th>Ref</th><th>Details</th><th class="r">In</th><th class="r">Out</th></tr></thead><tbody>${d.items.map(t => `<tr><td>${esc(t.ref)}</td><td>${esc(t.desc)}</td><td class="r">${t.inA || '-'}</td><td class="r">${t.outA || '-'}</td></tr>`).join('')}</tbody></table>`); }

// SETTINGS, USERS & PERMISSIONS
async function chgPass() { const r = await window.api.changePassword({ userId: USER.id, oldPass: $('cp-old').value, newPass: $('cp-new').value }); if (!r.ok) return alert(r.msg); $('cp-old').value = ''; $('cp-new').value = ''; alert('????? ?????!'); }

async function addU() {
  const permissions = getPermCheckboxes('u-perm-grid');
  const r = await window.api.addUser({
    name: $('u-name').value,
    username: $('u-un').value,
    role: $('u-role').value,
    password: $('u-pw').value,
    permissions
  });
  if (!r.ok) return alert(r.msg);
  USERS = r.users;
  ['u-name','u-un','u-pw'].forEach(i => $(i).value = '');
  presetAddUserPerms();
  rUsers();
}

async function delU(id) { const r = await window.api.deleteUser(id); if (r.ok) { USERS = r.users; rUsers(); } else alert(r.msg); }

function rUsers() {
  $('u-tb').innerHTML = USERS.map(u => {
    const cnt = u.id === 1 ? 'All (Owner)' : `${(u.permissions || []).length}/${PERM_DEFS.length} Options`;
    return `<tr>
      <td>${esc(u.name)}</td>
      <td>${esc(u.username)}</td>
      <td>${esc(u.role)}</td>
      <td><span class="badge b-ok">${cnt}</span></td>
      <td>${u.id !== 1 ? `<button class="btn-sm btn-w" onclick="openPermModal(${u.id})">?? Access</button> <button class="btn-d btn-sm" onclick="delU(${u.id})">×</button>` : '<small style="color:#64748b">Full Access</small>'}</td>
    </tr>`;
  }).join('');
}

function openPermModal(id) {
  const u = USERS.find(x => x.id === id);
  if (!u || u.id === 1) return;
  $('pmu-id').value = u.id;
  $('pmu-title').innerText = `${u.name} (${u.username})`;
  $('pmu-role').value = u.role || 'Salesman';
  renderPermCheckboxes('pmu-grid', u.permissions || []);
  openM('perm-modal');
}

async function saveUserPerms() {
  const id = Number($('pmu-id').value);
  const role = $('pmu-role').value;
  const permissions = getPermCheckboxes('pmu-grid');
  const r = await window.api.updateUserPerms({ id, role, permissions });
  if (!r.ok) return alert(r.msg);
  USERS = r.users;
  if (USER && USER.id === id) {
    const updated = USERS.find(x => x.id === id);
    if (updated) {
      USER.role = updated.role;
      USER.permissions = updated.permissions;
      $('user-badge').innerText = `${USER.name} (${USER.role})`;
      applyPermissions();
    }
  }
  closeM('perm-modal');
  rUsers();
}

async function doBk() { const r = await window.api.backupDB(); if (r.ok) alert('Saved: ' + r.filePath); }
async function doRs() { if (confirm('Save File ????? ???? ??????? ???? ???? ?? ?????? ???? ??? ????? ????????')) { const r = await window.api.restoreDB(); if (r.ok) { DB = r.db; rShopInfo(); renderAll(); alert('Save File Restored!'); } else if (r.msg) alert(r.msg); } }
async function doReset() {
  if (!confirm('???????! ?? Sales, Purchase, Stock ? ????? ???? ????????? ????? ??? ????? ??? Backup ???? ????? Cancel ?????')) return;
  if (!confirm('???? ?? ???% ??????? ?? ?? ???? Reset ??????')) return;
  const r = await window.api.resetDB();
  if (r.ok) { DB = r.db; rShopInfo(); renderAll(); alert('????????? ????? ????? ??????? ?????!'); }
}

init();