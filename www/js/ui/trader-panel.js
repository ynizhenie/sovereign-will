// A trade pauses play without showing the ordinary pause menu.

import { GAME_CONFIG } from '../content/configs/index.js';
import { game } from '../engine/world/index.js';
import { t } from '../engine/platform/index.js';
import { getFreeStock, formatCost } from '../domains/colony/storage/index.js';
import { dismissTrader, tradeTraderOffer } from '../domains/colony/trader/index.js';
import { updateCraftLists } from '../domains/colony/equipment/index.js';
import { closeOverlays } from './sheets.js';
import { escapeHtml, iconHtml, richText } from './icons.js';

let panel = null;
let setPause = null;
let isOpen = false;

function canTrade(offer) {
  return offer.remaining > 0 && Object.entries(offer.cost).every(([id, amount]) => getFreeStock(id) >= amount);
}

function renderOffers() {
  const list = panel.querySelector('#trader-offers');
  const trader = game.trader;
  if (!trader) { list.replaceChildren(); return; }
  list.innerHTML = trader.offers.map(offer => {
    const item = offer.goods === 'food' ? GAME_CONFIG.foodKinds[offer.itemId]
      : offer.goods === 'weapon' ? GAME_CONFIG.weapons[offer.itemId] : GAME_CONFIG.resources[offer.itemId];
    if (!item) throw new Error(`Unknown trader item: ${offer.itemId}`);
    const itemLabel = item.label || offer.itemId;
    const available = offer.remaining > 0;
    const affordable = canTrade(offer);
    return `<article class="trader-offer">
      <div class="trader-offer-item">${iconHtml(item.icon)}<span>${escapeHtml(itemLabel)} ×${offer.amount}</span></div>
      <div class="trader-offer-stock">${escapeHtml(t('trader.stock'))}: ${offer.remaining}</div>
      <div class="trader-offer-cost">${escapeHtml(t('trader.cost'))}: ${richText(formatCost(offer.cost))}</div>
      <button class="btn trader-exchange" data-trade-offer="${escapeHtml(offer.id)}" ${available && affordable ? '' : 'disabled'}>
        ${richText(available ? t('trader.exchange') : t('trader.soldOut'))}
      </button>
    </article>`;
  }).join('');
}

export function initTraderUI(pauseHandler) {
  panel = document.getElementById('trader-modal');
  setPause = pauseHandler;
  panel.addEventListener('click', event => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = /** @type {HTMLButtonElement | null} */ (target.closest('[data-trade-offer]'));
    if (button && !button.disabled) {
      if (tradeTraderOffer(button.dataset.tradeOffer)) {
        renderOffers();
        updateCraftLists();
      }
      return;
    }
    if (target.closest('[data-trader-leave]')) {
      dismissTrader();
      closeTraderPanel();
      return;
    }
    if (target === panel || target.closest('[data-trader-close]')) closeTraderPanel();
  });
  window.addEventListener('keydown', event => {
    if (!isOpen) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopImmediatePropagation();
      closeTraderPanel();
    } else if (event.code === 'Space' || event.key.toLowerCase() === 'p') {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);
}

export function openTraderPanel() {
  if (!panel || !game.trader || game.trader.status !== 'waiting' || game.isPaused) return false;
  closeOverlays();
  setPause(true, false);
  panel.querySelector('#trader-title').textContent = t('trader.title');
  panel.querySelector('#trader-description').textContent = t('trader.description');
  renderOffers();
  panel.hidden = false;
  isOpen = true;
  panel.querySelector('[data-trader-close]').focus();
  return true;
}

export function closeTraderPanel() {
  if (!isOpen) return;
  panel.hidden = true;
  isOpen = false;
  setPause(false, false);
}

export function traderTapped(x, y) {
  const trader = game.trader;
  if (game.gameMode !== 'endless' || !game.gameStarted || game.plagueMode || !trader || trader.status !== 'waiting') return false;
  const iconY = trader.y - 31;
  if (Math.hypot(x - trader.x, y - iconY) > 17 && Math.hypot(x - trader.x, y - trader.y) > 16) return false;
  return openTraderPanel();
}
