'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
function renderer() {
  const handlers = {};
  const timers = new Map();
  let nextTimer = 0;
  const button = { addEventListener: (name, fn) => { handlers[name] = fn; }, contains: () => true,
    setPointerCapture() {}, releasePointerCapture() {}, classList: { remove() {} } };
  const ctx = vm.createContext({ document: { getElementById: () => button },
    setTimeout: fn => { timers.set(++nextTimer, fn); return nextTimer; },
    clearTimeout: id => timers.delete(id), activeAccountProvider: 'netease', loginProvider: 'netease',
    loginStatus: { loggedIn: true }, qqLoginStatus: { loggedIn: true },
    kugouLoginStatus: { loggedIn: true }, qishuiLoginStatus: { loggedIn: true },
    spotifyLoginStatus: { loggedIn: false } });
  for (const name of ['01-login-modal-utils.js', '03-login-modal-flows.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../public/js/modules/08-account', name), 'utf8'), ctx);
  }
  ctx.opened = [];
  ctx.showLoginModal = opts => ctx.opened.push(opts.provider);
  ctx.flushTimers = () => { const pending = [...timers.values()]; timers.clear(); pending.forEach(fn => fn()); };
  ctx.setActiveAccountProvider = provider => { ctx.activeAccountProvider = provider; };
  ctx.setSearchMode = provider => { ctx.searchMode = provider; };
  ctx.showToast = () => {};
  ctx.bindTopAccountPillSorting();
  return { ctx, handlers };
}
for (const provider of ['netease', 'qq', 'kugou', 'qishui']) {
  test('real double-click sequence switches account and search without opening login: ' + provider, () => {
    const { ctx, handlers } = renderer();
    for (const detail of [1, 2]) {
      handlers.pointerdown({ target: { closest: () => ({ getAttribute: () => provider }) }, clientX: 0, clientY: 0 });
      handlers.pointerup({ type: 'pointerup' });
      ctx.onUserBtnClick({ detail, target: { closest: () => null } });
      assert.equal(ctx.opened.length, 0, 'first click must not obstruct the second');
    }
    ctx.flushTimers();
    assert.equal(ctx.activeAccountProvider, provider);
    assert.equal(ctx.searchMode, provider);
    assert.equal(ctx.opened.length, 0, 'cancelled single-click timer must not open later');
  });
}
test('single mouse click still opens account management after the double-click interval', () => {
  const { ctx } = renderer();
  ctx.onUserBtnClick({ detail: 1, target: { closest: () => ({ getAttribute: () => 'qq' }) } });
  assert.equal(ctx.opened.length, 0);
  ctx.flushTimers();
  assert.deepEqual(ctx.opened, ['qq']);
});
for (const provider of ['netease', 'qq', 'kugou', 'qishui']) {
  test('pointer-captured click selects ' + provider + ' with all accounts logged in', () => {
    const { ctx, handlers } = renderer();
    const pill = { getAttribute: () => provider };
    handlers.pointerdown({ target: { closest: () => pill }, clientX: 0, clientY: 0, pointerId: 1 });
    handlers.pointerup({ type: 'pointerup', pointerId: 1 });
    ctx.onUserBtnClick({ target: { closest: () => null } });
    assert.equal(ctx.opened[0], provider);
    assert.equal(ctx.activeAccountProvider, provider);
    assert.equal(ctx.topAccountPillSelectedProvider, '');
    for (const key of ['loginStatus', 'qqLoginStatus', 'kugouLoginStatus', 'qishuiLoginStatus']) assert.equal(ctx[key].loggedIn, true);
  });
}
test('direct click and cancelled pointer do not reuse a stale selection', () => {
  const { ctx, handlers } = renderer();
  handlers.pointerdown({ target: { closest: () => ({ getAttribute: () => 'qq' }) }, clientX: 0, clientY: 0 });
  handlers.pointercancel({ type: 'pointercancel' });
  ctx.onUserBtnClick({ target: { closest: () => ({ getAttribute: () => 'kugou' }) } });
  assert.equal(ctx.opened[0], 'kugou');
});
test('drag sorting suppresses opening an account', () => {
  const { ctx } = renderer();
  ctx.topAccountPillClickSuppressed = true;
  ctx.topAccountPillSelectedProvider = 'qq';
  ctx.onUserBtnClick();
  assert.equal(ctx.opened.length, 0);
  assert.equal(ctx.topAccountPillSelectedProvider, '');
});
test('selecting a connected provider in the dialog survives later account rendering', () => {
  const { ctx } = renderer();
  ctx.setLoginProvider = provider => { ctx.loginProvider = provider; };
  ctx.renderUserBtn = () => { ctx.activeAccountProvider = ctx.firstLoggedProvider(); };
  ctx.hasLoginWorkflowConnection = () => true;
  ctx.setLoginAuthDrawerOpen = () => {};
  ctx.updateLoginProviderUi = () => {};
  ctx.selectLoginProviderNode('qishui');
  assert.equal(ctx.activeAccountProvider, 'qishui');
  ctx.onUserBtnClick();
  assert.equal(ctx.opened[0], 'qishui');
});
test('slower second click within 550ms still switches platform even when detail resets to 1', () => {
  const { ctx, handlers } = renderer();
  for (let i = 0; i < 2; i += 1) {
    handlers.pointerdown({ target: { closest: () => ({ getAttribute: () => 'qishui' }) }, clientX: 0, clientY: 0 });
    handlers.pointerup({ type: 'pointerup' });
    ctx.onUserBtnClick({ detail: 1, target: { closest: () => null } });
  }
  ctx.flushTimers();
  assert.equal(ctx.activeAccountProvider, 'qishui');
  assert.equal(ctx.searchMode, 'qishui');
  assert.equal(ctx.opened.length, 0);
});
