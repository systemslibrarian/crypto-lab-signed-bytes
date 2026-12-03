import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

for (const width of [390, 1280]) {
  test(`canonical input boundaries use the real sandbox and number stage at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.route('**/*', async route => {
      if (route.request().resourceType() !== 'document') return route.continue()
      const response = await route.fetch()
      const body = (await response.text()).replace(/data-mount="([^"]+)"/g, (mount, name) =>
        ['sandbox', 'stage-numbers'].includes(name) ? mount : `data-unmounted="${name}"`)
      await route.fulfill({ response, body })
    })
    await page.goto('.')
    await page.locator('#jcs-toggle').check()
    const number = page.locator('#num-custom')
    const run = page.getByRole('button', { name: 'Run my spelling' })
    const output = page.getByRole('status', { name: 'Stage 4 results' })
    for (const value of ['false', '1e400', '1.']) {
      await number.fill(value)
      await run.click()
      await expect(output).toContainText('nothing signed, fails closed')
      await expect(output.getByRole('row').last()).not.toContainText('valid ✓')
    }
    await number.fill('-0')
    await run.click()
    await expect(output.getByRole('row').last().getByRole('cell').nth(1)).toHaveText('0')
    await expect(output.getByRole('row').last()).toContainText('valid ✓')
    const sandbox = page.locator('#sandbox')
    await sandbox.locator('#sandbox-a').fill('{"n":"\\ufdd0"}')
    await sandbox.locator('#sandbox-b').fill('{"n":"\\ufdd0"}')
    await sandbox.getByRole('button', { name: 'Sign left · verify right' }).click()
    await expect(sandbox.getByRole('status')).toContainText(/noncharacter/i)
    await expect(sandbox.getByRole('status')).toContainText('NOT RUN')
    const report = await new AxeBuilder({ page }).include('#sandbox').include('[data-mount="stage-numbers"]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
    expect(report.violations).toEqual([])
  })
}
