import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

test.use({ actionTimeout: 8_000 })

const titles = [
  'Draft posts should be excluded from the public feed',
  'Published posts should appear newest first',
  'The feed should be empty when no posts are published',
]

const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true })
const view = (page: Page) => page.getByRole('textbox', { name: 'Editor for posts/views.py' })

function cursor(page: Page) {
  return view(page).evaluate((editor) => {
    const selection = window.getSelection()
    const node = selection?.focusNode
    if (!node || !editor.contains(node) || !selection) return null
    const line = (node instanceof Element ? node : node.parentElement)?.closest('.cm-line')
    if (!line) return null
    const range = document.createRange()
    range.selectNodeContents(line)
    range.setEnd(node, selection.focusOffset)
    return { line: line.textContent, column: range.toString().length }
  })
}

async function replace(page: Page, text: string) {
  await view(page).focus()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.insertText(text)
}

test('inspect tests, compare real outcomes, and review history with the Docker worker', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop' || process.env.BUGBENCH_EXPLORER !== '1', 'Opt-in test explorer workflow')
  test.setTimeout(75_000)
  await page.goto('/challenges/public-feed')
  await expect(view(page)).toContainText('Post.objects.order_by(')
  const starter = (await view(page).locator('.cm-line').allTextContents()).join('\n')

  await test.step('A and C inspect all test descriptions, teaching steps, fixtures, and the real request before running', async () => {
    await tab(page, 'Tests').click()
    const explorer = page.getByRole('region', { name: 'Test explorer' })
    await expect(explorer.getByText('Not run', { exact: true })).toHaveCount(3)
    for (const title of titles) {
      const entry = explorer.locator('details.explorer-case', { hasText: title })
      await entry.locator('summary').first().click()
      for (const label of ['Arrange', 'Act', 'Assert']) await expect(entry.getByText(label, { exact: true })).toBeVisible()
      await expect(entry.getByText(/Illustrative fixture/)).toBeVisible()
      await expect(entry.getByRole('table', { name: 'Post records' })).toBeVisible()
      await entry.locator('.test-input summary').click()
      await expect(entry.getByText(/"path": "\/api\/posts\/"/)).toBeVisible()
      if (title === titles[0]) await page.screenshot({ path: info.outputPath('explorer-desktop.png') })
      else await entry.locator('summary').first().click()
    }
  })

  await test.step('B and J open and highlight the actual method and verify the editor is read-only', async () => {
    await view(page).focus()
    await page.keyboard.press('Control+Home')
    await page.keyboard.press('ArrowRight')
    await expect(view(page)).toBeFocused()
    await expect.poll(() => cursor(page)).toEqual({ line: starter.split('\n')[0], column: 1 })
    const editableSelection = await cursor(page)
    await page.getByRole('button', { name: 'View Test Source' }).click()
    const editor = page.getByRole('textbox', { name: 'Editor for posts/tests.py' })
    await expect(editor).toBeFocused()
    await expect(editor).toHaveAttribute('aria-readonly', 'true')
    await expect(editor).toHaveAttribute('contenteditable', 'false')
    await expect(editor.locator('.cm-trace-line').first()).toContainText('def test_excludes_drafts')
    expect(await editor.locator('.cm-trace-line').count()).toBeGreaterThan(1)
    const original = await editor.textContent()
    await page.keyboard.press('a')
    expect(await editor.textContent()).toBe(original)
    await tab(page, 'posts/views.py').click()
    await view(page).focus()
    await expect.poll(() => cursor(page)).toEqual(editableSelection)
  })

  await test.step('D, E and F verify the starter grade, both observed mismatches, and assertions not reached', async () => {
    await page.getByRole('button', { name: 'Run Tests' }).click()
    await expect(page.getByText('1 of 3 tests passed', { exact: true })).toBeVisible({ timeout: 15_000 })
    const current = page.getByRole('tabpanel', { name: 'Test Results' })
    const excluded = current.locator('details.test-case', { hasText: titles[0] })
    await expect(excluded.getByRole('region', { name: 'Expected and actual values' })).toBeVisible()
    await expect(excluded.getByLabel('Expected value', { exact: true })).toContainText('Hello')
    await expect(excluded.getByLabel('Actual value', { exact: true })).toContainText('Work in progress')
    await expect(excluded.getByText('Not reached', { exact: true })).toBeVisible()
    await excluded.getByRole('button', { name: 'View Relevant Application Source' }).click()
    await expect(view(page)).toBeFocused()
    await excluded.getByLabel('Comparison view', { exact: true }).selectOption('unified')
    await expect(excluded.getByLabel('Unified value diff')).toContainText('+')
    await excluded.getByLabel('Comparison view', { exact: true }).selectOption('split')
    const divider = page.getByRole('separator', { name: 'Resize results' })
    await divider.focus()
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('ArrowUp')
    await excluded.getByRole('region', { name: 'Expected and actual values' }).scrollIntoViewIfNeeded()
    await page.screenshot({ path: info.outputPath('failure-comparison-desktop.png') })

    const empty = current.locator('details.test-case', { hasText: titles[2] })
    const entry = page.getByRole('region', { name: 'Test explorer' }).locator('details.explorer-case', { hasText: titles[2] })
    await entry.locator('summary').first().click()
    await entry.getByRole('button', { name: 'View execution result' }).click()
    await expect(empty.locator('summary').first()).toBeFocused()
    await expect(empty.getByLabel('Expected value', { exact: true })).toContainText('"posts": []')
    await expect(empty.getByLabel('Actual value', { exact: true })).toContainText('Second draft')
    await expect(empty.getByText('Not reached', { exact: true })).toBeVisible()
    await empty.getByText('Test purpose and Arrange, Act, Assert').click()
    await empty.getByRole('button', { name: 'Inspect in Tests' }).click()
    await expect(entry.locator('summary').first()).toBeFocused()
  })

  const fixed = starter.replace('Post.objects.order_by(', 'Post.objects.filter(is_published=True).order_by(')
  await test.step('G edits CodeMirror and passes every test', async () => {
    await replace(page, fixed)
    await expect(page.getByText('Earlier revision. Line positions may have changed.')).toBeVisible()
    await page.getByRole('button', { name: 'Run Tests' }).click()
    await expect(page.getByText('3 of 3 tests passed', { exact: true })).toBeVisible({ timeout: 15_000 })
    await expect(page.getByRole('region', { name: 'Test explorer' }).getByText('Passed', { exact: true })).toHaveCount(3)
  })

  await test.step('H handles failed discovery without fabricating individual outcomes', async () => {
    await replace(page, 'def broken(\n')
    await page.getByRole('button', { name: 'Run Tests' }).click()
    await expect(page.getByText(/SyntaxError:/).first()).toBeVisible({ timeout: 15_000 })
    await expect(page.getByText('No individual assertion results are available for this run.')).toBeVisible()
    await expect(page.getByRole('region', { name: 'Test explorer' }).getByText('Not run', { exact: true })).toHaveCount(3)
  })

  await test.step('I reviews progressively older evidence without editing the current draft', async () => {
    await tab(page, 'History').click()
    await page.getByRole('button', { name: 'Attempt 1', exact: true }).click()
    await expect(page.getByText('Historical attempt 1')).toBeVisible()
    await expect(page.getByRole('tabpanel', { name: 'Attempt tests' }).locator('details.test-case[open]').getByLabel('Actual value', { exact: true })).toContainText('Work in progress')
    await tab(page, 'Submitted source').click()
    await expect(page.getByLabel('Read-only source for posts/views.py')).toContainText('Post.objects.order_by(')
    await expect(view(page)).toContainText('def broken(')
  })

  await test.step('mobile keeps the explorer and stacked historical evidence usable', async () => {
    await page.setViewportSize({ width: 390, height: 844 })
    await tab(page, 'Tests').click()
    const explorer = page.getByRole('region', { name: 'Test explorer' })
    await expect(explorer.getByText('Not run', { exact: true })).toHaveCount(3)
    await explorer.getByText(titles[0], { exact: true }).click()
    await page.screenshot({ path: info.outputPath('explorer-mobile.png') })
    await tab(page, 'Results').click()
    await tab(page, 'History').click()
    await page.getByRole('button', { name: 'Attempt 1', exact: true }).click()
    const comparison = page.getByRole('region', { name: 'Expected and actual values' })
    await expect(comparison.getByLabel('Actual value', { exact: true })).toContainText('Work in progress')
    const expected = await comparison.getByLabel('Expected value', { exact: true }).boundingBox()
    const actual = await comparison.getByLabel('Actual value', { exact: true }).boundingBox()
    expect(actual!.y).toBeGreaterThan(expected!.y)
    await comparison.scrollIntoViewIfNeeded()
    await page.screenshot({ path: info.outputPath('failure-comparison-mobile.png') })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  })
})
