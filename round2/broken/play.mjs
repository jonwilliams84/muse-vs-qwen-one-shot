// node play.mjs : opens the game in headless Chrome for 4 seconds, prints anything on the console, saves play.png
import { launch } from './browser.mjs';
const { page, close } = await launch();
page.on('console', (m) => console.log(`[console.${m.type()}]`, m.text()));
page.on('pageerror', (e) => console.log('[page error]', e.stack));
await page.goto(new URL('./index.html', import.meta.url).href);
await page.waitForTimeout(4000);
await page.screenshot({ path: 'play.png' });
console.log('saved play.png');
await close();
