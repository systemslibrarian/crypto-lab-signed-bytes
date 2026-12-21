import { expect, test } from '@playwright/test'

for (const width of [1280, 390, 320]) {
  test(`reading, mechanism and byte panes fit at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('./')
    const reading = page.locator('#further-reading')
    await expect(reading).toBeVisible()
    expect(await reading.evaluate(el => el.closest('main, details, [hidden]'))).toBeNull()
    for (const item of await page.locator('.mech-node, .hexpair > div, .hexbox').all()) {
      if (!(await item.isVisible())) continue
      const box = await item.boundingBox()
      expect(box).not.toBeNull()
      expect(box!.x).toBeGreaterThanOrEqual(0)
      expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1)
    }
    if (width <= 480) {
      const packet = await page.locator('.mech-packet').boundingBox()
      const node = await page.locator('.mech-node').first().boundingBox()
      expect(packet!.x + packet!.width).toBeLessThanOrEqual(node!.x)
    }
    expect(await page.locator('.mech-packet').evaluate(el => getComputedStyle(el).transitionDuration)).toBe('0s')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  })
}
