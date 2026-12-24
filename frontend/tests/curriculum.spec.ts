import { expect, test } from '@playwright/test'

test('each installed challenge can be investigated, graded, and completed', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop' || process.env.BUGBENCH_CURRICULUM !== '1', 'Opt-in Docker curriculum workflow')
  test.setTimeout(360_000)
  await page.goto('/')
  const { challenges, total } = await (await page.request.get('/api/challenges/')).json() as {
    total: number
    challenges: { slug: string; title: string; expected_test_count: number }[]
  }
  await expect(page.getByRole('row').filter({ has: page.getByRole('link', { name: 'Start', exact: true }) })).toHaveCount(total)

  for (const [index, challenge] of challenges.entries()) {
    await test.step(challenge.slug, async () => {
      await page.goto(`/challenges/${challenge.slug}`)
      await expect(page.getByRole('heading', { level: 1, name: challenge.title })).toBeVisible()
      await page.getByRole('tab', { name: 'Tests', exact: true }).click()
      const explorer = page.getByRole('region', { name: 'Test explorer' })
      await expect(explorer.locator('details.explorer-case')).toHaveCount(challenge.expected_test_count)
      await explorer.locator('summary').first().click()
      await explorer.getByRole('button', { name: 'View Test Source' }).first().click()
      await expect(page.getByRole('textbox', { name: /Editor for .*tests/ })).toHaveAttribute('contenteditable', 'false')

      await page.getByRole('button', { name: /^Run Tests/ }).click()
      await expect(page.locator('.result-overview').getByText(/non-passing test/)).toBeVisible({ timeout: 20_000 })

      await page.getByRole('tab', { name: 'Solution', exact: true }).click()
      await page.getByRole('button', { name: 'Reveal Solution', exact: true }).click()
      const reviewResponse = page.waitForResponse((response) => response.request().method() === 'POST' && response.url().endsWith('/solution/'))
      await page.getByRole('dialog').getByRole('button', { name: 'Reveal Solution', exact: true }).click()
      const { files } = await (await reviewResponse).json() as { files: { path: string; text: string }[] }
      const detail = await (await page.request.get(`/api/challenges/${challenge.slug}/`)).json() as { revision: number }
      const csrf = (await page.context().cookies()).find((cookie) => cookie.name === 'csrftoken')?.value
      const save = await page.request.put(`/api/challenges/${challenge.slug}/draft/`, {
        data: { base_revision: detail.revision, files: Object.fromEntries(files.map(({ path, text }) => [path, text])) },
        headers: { 'X-CSRFToken': csrf ?? '' },
      })
      expect(save.ok()).toBe(true)
      await page.reload()
      await page.getByRole('button', { name: /^Run Tests/ }).click()
      await expect(page.getByText(`${challenge.expected_test_count} of ${challenge.expected_test_count} tests passed`, { exact: true })).toBeVisible({ timeout: 20_000 })
      await expect(page.getByText(`${index + 1} of ${total} solved`, { exact: true })).toBeVisible()
      const following = challenges[index + 1]
      if (following) await expect(page.getByRole('link', { name: 'Next Challenge' })).toHaveAttribute('href', `/challenges/${following.slug}`)
    })
  }
})
