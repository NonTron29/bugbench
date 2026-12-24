import { expect, test } from '@playwright/test'

test('browse a real challenge and use the workspace', async ({ page }, testInfo) => {
  const mobile = testInfo.project.name === 'mobile'
  const seededRun = process.env.BUGBENCH_BROWSER_RUN === '1'
  const title = 'Draft posts appear in the public feed'
  await page.goto('/')
  const { total } = await (await page.request.get("/api/challenges/")).json() as { total: number }
  await expect(page.getByRole('heading', { name: 'Challenges' })).toBeVisible()
  await expect(page.getByText(`0 of ${total} solved`)).toBeVisible()
  await expect(page.getByRole('table', { name: 'Challenges' }).locator('tbody tr')).toHaveCount(total)
  await page.screenshot({ path: testInfo.outputPath('library.png') })
  await page.getByRole('row', { name: new RegExp(title) }).getByRole('link', { name: seededRun ? 'Resume' : 'Start', exact: true }).click()
  await expect(page).toHaveURL(/challenges\/public-feed/)
  await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Expected behavior' })).toBeVisible()
  await expect(page.getByText(/My draft was already visible/)).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('issue.png') })

  await page.getByRole('tab', { name: 'Files', exact: true }).click()
  await page.getByRole('treeitem', { name: 'posts', exact: true }).click()
  await expect(page.getByRole('treeitem', { name: 'posts', exact: true })).toHaveAttribute('aria-expanded', 'true')
  await page.getByRole('treeitem', { name: 'posts/views.py' }).click()
  await expect(page.getByRole('region', { name: 'Source for posts/views.py' })).toContainText('def public_feed(request):')
  if (mobile) await page.getByRole('tab', { name: 'Files', exact: true }).click()
  await page.getByRole('treeitem', { name: 'posts/models.py' }).click()
  await expect(page.getByRole('region', { name: 'Source for posts/models.py' })).toContainText('class Post(models.Model):')
  await expect(page.getByText('Read-only file', { exact: true })).toBeVisible()
  await page.getByRole('tab', { name: 'posts/views.py' }).click()
  await expect(page.getByRole('tab', { name: 'posts/views.py' })).toHaveAttribute('aria-selected', 'true')
  if (mobile) await page.getByRole('tab', { name: 'Files', exact: true }).click()
  await page.getByRole('treeitem', { name: 'posts/tests.py' }).click()
  await expect(page.getByRole('region', { name: 'Source for posts/tests.py' })).toContainText('class PublicFeedTests')
  await page.screenshot({ path: testInfo.outputPath('source.png') })

  if (mobile) await page.getByRole('tab', { name: 'Results', exact: true }).click()
  if (seededRun) {
    await expect(page.getByText('1 of 3 tests passed')).toBeVisible()
    await expect(page.getByText(/AssertionError/).first()).toBeVisible()
  } else {
    await expect(page.getByText('No test results yet')).toBeVisible()
  }
  await page.screenshot({ path: testInfo.outputPath('results.png') })

  if (!mobile) {
    const sidebar = page.locator('#sidebar')
    const results = page.locator('#results')
    const resizeSidebar = page.getByRole('separator', { name: 'Resize sidebar' })
    const resizeResults = page.getByRole('separator', { name: 'Resize results' })
    const oldSidebar = await sidebar.getAttribute('data-panel-size')
    const oldResults = await results.getAttribute('data-panel-size')
    const box = await resizeSidebar.boundingBox()
    if (!box) throw new Error('Sidebar divider is not visible.')
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + 46, box.y + box.height / 2)
    await page.mouse.up()
    await resizeResults.focus()
    await page.keyboard.press('ArrowUp')
    await expect(sidebar).not.toHaveAttribute('data-panel-size', oldSidebar ?? '')
    await expect(results).not.toHaveAttribute('data-panel-size', oldResults ?? '')
    const savedSidebar = await sidebar.getAttribute('data-panel-size')
    const savedResults = await results.getAttribute('data-panel-size')
    async function persistedSize(group: string, id: string, index: number) {
      return page.evaluate(({ group, id, index }) => {
        const stored = localStorage.getItem(`react-resizable-panels:bugbench.workspace.${group}.v1`)
        const state = stored ? JSON.parse(stored) as Record<string, { layout: number[] }> : {}
        return state[id]?.layout[index]?.toFixed(1)
      }, { group, id, index })
    }
    await expect.poll(() => persistedSize('columns', 'sidebar,workspace-main', 0)).toBe(savedSidebar)
    await expect.poll(() => persistedSize('rows', 'code,results', 1)).toBe(savedResults)
    await page.reload()
    await expect(sidebar).toHaveAttribute('data-panel-size', savedSidebar ?? '')
    await expect(results).toHaveAttribute('data-panel-size', savedResults ?? '')
    await page.getByRole('button', { name: 'Hide sidebar' }).click()
    await expect(sidebar).toHaveAttribute('data-panel-size', '0.0')
    await page.getByRole('button', { name: 'Show sidebar' }).click()
    await expect(sidebar).toHaveAttribute('data-panel-size', savedSidebar ?? '')
    await page.getByRole('button', { name: 'Collapse results' }).click()
    await expect(results).toHaveAttribute('data-panel-size', '0.0')
    await page.getByRole('button', { name: 'Show results' }).click()
    await expect(results).toHaveAttribute('data-panel-size', savedResults ?? '')
  } else {
    await page.reload()
    await expect(page.getByRole('heading', { name: 'Expected behavior' })).toBeVisible()
  }
  expect(await page.evaluate(() => {
    const element = document.documentElement
    return element.scrollWidth <= innerWidth && element.scrollHeight <= innerHeight
  })).toBe(true)
  await page.getByRole('link', { name: 'Challenges', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Challenges' })).toBeVisible()
})
