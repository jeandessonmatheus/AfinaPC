const { chromium } = require('playwright');
const path = require('path'); const fs = require('fs');
const OUT = process.argv[2];
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1366, height: 860 } });
  const errors = [];
  p.on('pageerror', e => errors.push('pageerror: ' + e.message));
  p.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await p.addInitScript({ content: fs.readFileSync('test/fixtures.js', 'utf8') + fs.readFileSync('test/mock.js', 'utf8') });
  await p.goto('file://' + path.resolve('renderer/index.html'));
  await p.waitForTimeout(800);
  const pages = await p.$$eval('.nav-item', ns => ns.map(n => n.dataset.id));
  for (const id of pages) {
    await p.click(`.nav-item[data-id="${id}"]`);
    await p.waitForTimeout(700);
    const banner = await p.$('#page .banner.bad');
    if (banner) errors.push(id + ': ' + await banner.textContent());
    if (['painel', 'manut', 'memoria', 'boost', 'windows', 'debloat', 'mouse', 'gpu', 'perfis', 'jogos', 'limpeza', 'ferramentas', 'checkup', 'config', 'meupc'].includes(id)) await p.screenshot({ path: `${OUT}/${id}.png` });
  }
  // interações
  await p.click('.nav-item[data-id="windows"]'); await p.waitForTimeout(500);
  await p.click('.tcard .sw'); await p.waitForTimeout(500);
  await p.click('text=Aplicar recomendados'); await p.waitForTimeout(400); await p.click('.modal .btn.primary'); await p.waitForTimeout(600);
  await p.click('.nav-item[data-id="pacotes"]'); await p.waitForTimeout(400);
  await p.click('text=Iniciar teste'); await p.waitForTimeout(1200);
  await p.screenshot({ path: `${OUT}/pacotes-result.png` });
  await p.click('.nav-item[data-id="checkup"]'); await p.waitForTimeout(400);
  await p.click('text=Executar check-up'); await p.waitForTimeout(600);
  await p.click('.nav-item[data-id="tmonitor"]'); await p.waitForTimeout(400);
  await p.click('text=Iniciar teste em tela cheia'); await p.waitForTimeout(500);
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  await p.click('.nav-item[data-id="boost"]'); await p.waitForTimeout(400);
  await p.click('text=Iniciar otimização'); await p.waitForTimeout(300); await p.click('.modal .btn.primary'); await p.waitForTimeout(800);
  await p.screenshot({ path: `${OUT}/boost-report.png`, fullPage: false });
  await p.click('.nav-item[data-id="checkup"]'); await p.waitForTimeout(400); await p.click('text=Executar check-up'); await p.waitForTimeout(700); await p.screenshot({ path: `${OUT}/checkup-result.png` });
  await p.click('.nav-item[data-id="debloat"]'); await p.waitForTimeout(500); await p.click('.tabs button:nth-child(2)'); await p.waitForTimeout(500); await p.screenshot({ path: `${OUT}/debloat-apps.png` });
  await p.click('.nav-item[data-id="config"]'); await p.waitForTimeout(400);
  await p.click('.seg button:has-text("Rosa claro")'); await p.waitForTimeout(300);
  await p.click('.nav-item[data-id="painel"]'); await p.waitForTimeout(900);
  await p.screenshot({ path: `${OUT}/painel-claro.png` });
  console.log('paginas testadas:', pages.length);
  console.log(errors.length ? errors.join('\n') : 'SEM ERROS');
  await b.close();
})();
