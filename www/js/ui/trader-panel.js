// A trade pauses play without showing the ordinary pause menu.

import { GAME_CONFIG } from '../content/configs/index.js';
import { game } from '../engine/world/index.js';
import { t } from '../engine/platform/index.js';
import { getFreeStock, formatCost } from '../domains/colony/storage/index.js';
import { dismissTrader, getTraderSaleTerms, sellTraderGoods, tradeTraderOffer, TRADER_SALE_OFFERS } from '../domains/colony/trader/index.js';
import { updateCraftLists } from '../domains/colony/equipment/index.js';
import { getPlayerFaction } from '../domains/factions/index.js';
import { updateUI } from './hud.js';
import { closeOverlays } from './sheets.js';
import { escapeHtml, iconHtml, richText } from './icons.js';

let panel = null;
let setPause = null;
let isOpen = false;
let activeTab = 'buy';

function canTrade(offer) {
  return offer.remaining > 0 && Object.entries(offer.cost).every(([id, amount]) => getFreeStock(id) >= amount);
}

function answerTradeButton(button, ok) {
  if (!button) return;
  const name = ok ? 'btn-ok' : 'btn-no';
  button.classList.remove('btn-ok', 'btn-no');
  void button.offsetWidth;
  button.classList.add(name);
  setTimeout(() => button.classList.remove(name), 500);
}

function renderOffers() {
  const list = panel.querySelector('#trader-offers');
  const trader = game.trader;
  if (!trader) { list.replaceChildren(); return; }
  panel.querySelector('#trader-coins').textContent = String(Math.floor(game.coins || 0));
  panel.querySelector('#trader-inventory-title').textContent = t(activeTab === 'buy' ? 'trader.inventory' : 'trader.sellInventory');
  for (const tab of panel.querySelectorAll('[data-trader-tab]')) {
    const selected = tab.dataset.traderTab === activeTab;
    tab.classList.toggle('active', selected);
    tab.setAttribute('aria-selected', String(selected));
  }
  if (activeTab === 'sell') {
    list.innerHTML = TRADER_SALE_OFFERS.filter(offer => !offer.factions || offer.factions.includes(getPlayerFaction().id)).map(offer => {
      const item = GAME_CONFIG.resources[offer.resourceId];
      if (!item) throw new Error(`Unknown trader sale item: ${offer.resourceId}`);
      const terms = getTraderSaleTerms(offer.id);
      if (!terms) throw new Error(`Unknown trader sale terms: ${offer.id}`);
      const available = getFreeStock(offer.resourceId);
      const displayedAvailable = Math.floor(available);
      const amount = terms.penaltyPercent
        ? `<del>×${offer.amount}</del> <span class="trader-surcharge">×${terms.amount} (+${terms.penaltyPercent}%)</span>`
        : `×${terms.amount}`;
      return `<article class="trader-offer">
        <div class="trader-offer-item">${iconHtml(item.icon)}<span>${escapeHtml(item.label || offer.resourceId)} ${amount}</span></div>
        <div class="trader-offer-stock">${escapeHtml(t('trader.stock'))}: ${displayedAvailable}</div>
        <div class="trader-offer-cost">${escapeHtml(t('trader.sellFor'))}: ${richText(formatCost({ coins: 1 }))}</div>
        <button class="btn trader-exchange" data-trader-sell="${escapeHtml(offer.id)}" ${available >= terms.amount ? '' : 'disabled'}>
          ${escapeHtml(t('trader.sell'))}
        </button>
      </article>`;
    }).join('');
    return;
  }
  list.innerHTML = trader.offers.map(offer => {
    const item = offer.goods === 'food' ? GAME_CONFIG.foodKinds[offer.itemId]
      : offer.goods === 'weapon' ? GAME_CONFIG.weapons[offer.itemId] : GAME_CONFIG.resources[offer.itemId];
    if (!item) throw new Error(`Unknown trader item: ${offer.itemId}`);
    const itemLabel = item.label || offer.itemId;
    const available = offer.remaining > 0;
    const affordable = canTrade(offer);
    const percent = offer.discountPercent ?? 0;
    const cost = offer.originalCost && percent > 0
      ? `${escapeHtml(t('trader.cost'))}: <del>${richText(formatCost(offer.originalCost))}</del> <span class="trader-discount">-${escapeHtml(String(percent))}%</span> <strong>${richText(formatCost(offer.cost))}</strong>`
      : `${escapeHtml(t('trader.cost'))}: ${richText(formatCost(offer.cost))}`;
    return `<article class="trader-offer">
      <div class="trader-offer-item">${iconHtml(item.icon)}<span>${escapeHtml(itemLabel)} ×${offer.amount}</span></div>
      <div class="trader-offer-stock">${escapeHtml(t('trader.stock'))}: ${offer.remaining}</div>
      <div class="trader-offer-cost">${cost}</div>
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
      const offerId = button.dataset.tradeOffer;
      if (tradeTraderOffer(offerId)) {
        renderOffers();
        updateCraftLists();
        updateUI();
        const updatedButton = /** @type {HTMLButtonElement | undefined} */ (
          [...panel.querySelectorAll('[data-trade-offer]')].find(item => item.dataset.tradeOffer === offerId)
        );
        answerTradeButton(updatedButton, true);
      } else {
        answerTradeButton(button, false);
      }
      return;
    }
    const sellButton = /** @type {HTMLButtonElement | null} */ (target.closest('[data-trader-sell]'));
    if (sellButton && !sellButton.disabled) {
      const offerId = sellButton.dataset.traderSell;
      if (offerId && sellTraderGoods(offerId)) {
        renderOffers();
        updateCraftLists();
        updateUI();
        const updatedButton = /** @type {HTMLButtonElement | undefined} */ (
          [...panel.querySelectorAll('[data-trader-sell]')].find(item => item.dataset.traderSell === offerId)
        );
        answerTradeButton(updatedButton, true);
      } else {
        answerTradeButton(sellButton, false);
      }
      return;
    }
    const tab = /** @type {HTMLButtonElement | null} */ (target.closest('[data-trader-tab]'));
    if (tab) {
      activeTab = tab.dataset.traderTab === 'sell' ? 'sell' : 'buy';
      renderOffers();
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
  activeTab = 'buy';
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
  const bag = trader.packSpot || trader;
  if (Math.hypot(x - bag.x, y - bag.y) > 16) return false;
  return openTraderPanel();
}
