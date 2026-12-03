import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { isCjkLanguage, setLanguage, t } from '../src/i18n/index.ts';
import { en } from '../src/i18n/en.ts';
import { zhHans } from '../src/i18n/zh-Hans.ts';
import { zhHant } from '../src/i18n/zh-Hant.ts';
import { ptBR } from '../src/i18n/pt-BR.ts';

afterEach(() => setLanguage('en'));

test('every locale defines every English message key', () => {
  const keys = Object.keys(en).sort();
  assert.deepEqual(Object.keys(zhHans).sort(), keys);
  assert.deepEqual(Object.keys(zhHant).sort(), keys);
  assert.deepEqual(Object.keys(ptBR).sort(), keys);
});

test('t() follows the language, with zh and zh-TW as aliases', () => {
  assert.equal(t('label.approxRam'), 'Approx RAM');
  for (const [language, expected] of [['zh', '内存'], ['zh-Hans', '内存'], ['zh-Hant', '記憶體'], ['zh-TW', '記憶體']]) {
    setLanguage(language);
    assert.equal(t('label.approxRam'), expected, language);
  }
});

test('Traditional Chinese keeps its own wording and patterns', () => {
  setLanguage('zh-Hant');
  assert.equal(t('label.promptCache'), '快取');
  assert.equal(t('label.hooks'), 'Hook');
  assert.equal(t('status.limitReached'), '已達上限');
  assert.equal(t('format.untilTime'), '至 {time}');
  assert.equal(t('format.relativeTime'), '{value} 前');
});

test('Brazilian Portuguese renders its own labels and is not CJK', () => {
  setLanguage('pt-BR');
  assert.equal(t('label.context'), 'Contexto');
  assert.equal(t('label.usage'), 'Uso');
  assert.equal(t('format.relativeTime'), 'há {value}');
  assert.equal(isCjkLanguage(), false);
});

test('isCjkLanguage is true for every Chinese variant', () => {
  assert.equal(isCjkLanguage(), false);
  for (const language of ['zh', 'zh-Hans', 'zh-Hant', 'zh-TW']) {
    setLanguage(language);
    assert.equal(isCjkLanguage(), true, language);
  }
});
