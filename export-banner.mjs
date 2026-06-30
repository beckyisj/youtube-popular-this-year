import { chromium } from 'playwright';
import path from 'path';

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 800 } });
await page.goto(`file://${path.resolve('notion-gallery-banner.html')}`, { waitUntil: 'networkidle' });
await page.waitForTimeout(500);
const el = await page.locator('#card-yt-popular');
await el.screenshot({ path: 'yt-popular-this-year-banner.png' });
await page.close();
await browser.close();
console.log('✓ yt-popular-this-year-banner.png exported');
