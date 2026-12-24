import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

const path = '/challenges/public-feed'
const views = 'Editor for posts/views.py'
const filter = 'Post.objects.filter(is_published=True).order_by('
const button = (page: Page) => page.getByRole('button', { name: 'Run Tests', exact: false })
const editor = (page: Page) => page.getByRole('textbox', { name: views })

async function current(page: Page) {
  const text = await editor(page).locator('.cm-line').allTextContents()
  return text.join('\n')
}

async function replace(page: Page, text: string) {
  await editor(page).focus()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.insertText(text)
}

async function waitSaved(page: Page) {
  await expect(page.locator('.save-status')).toHaveText('Saved')
}

async function submit(page: Page, shortcut = false) {
  const accepted = page.waitForResponse((response) =>
    response.request().method() === 'POST' && response.url().endsWith('/runs/'))
  if (shortcut) await page.keyboard.press('ControlOrMeta+Enter')
  else await button(page).click()
  const response = await accepted
  expect(response.status()).toBe(202)
  return await response.json() as { id: string; revision: number }
}

test('browser edit, run, debug, recover, and resolve a conflict with the real worker', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'desktop' || process.env.BUGBENCH_BROWSER_LIVE !== '1', 'Opt-in real Docker workflow')
  test.setTimeout(75_000)
  await page.goto('/')
  const { total } = await (await page.request.get("/api/challenges/")).json() as { total: number }
  await page.getByRole('link', { name: 'Start', exact: true }).first().click()
  await expect(editor(page)).toBeVisible()
  const starter = await current(page)
  expect(starter).toContain('Post.objects.order_by(')

  await test.step('A runs the unchanged starter and opens the first failure', async () => {
    const run = await submit(page)
    expect(run.revision).toBe(0)
    await expect(page.getByText('1 of 3 tests passed')).toBeVisible({ timeout: 15_000 })
    await expect(page.getByText(/AssertionError:/).first()).toBeVisible()
    await page.screenshot({ path: info.outputPath('starter-failure.png') })
    await page.getByRole('tab', { name: 'Output', exact: true }).click()
    await expect(page.locator('pre.console-output')).toContainText('FAIL: test_excludes_drafts')
    await page.getByRole('tab', { name: 'Test Results', exact: true }).click()
  })

  const fixed = starter.replace('Post.objects.order_by(', filter)
  await test.step('B edits CodeMirror and submits the confirmed passing revision', async () => {
    await replace(page, fixed)
    await expect(editor(page)).toContainText('is_published=True')
    await page.getByRole('tab', { name: 'Files', exact: true }).click()
    await page.getByRole('treeitem', { name: 'posts', exact: true }).click()
    await page.getByRole('treeitem', { name: 'posts/tests.py' }).click()
    const testsEditor = page.getByRole('textbox', { name: 'Editor for posts/tests.py' })
    await expect(testsEditor).toHaveAttribute('contenteditable', 'false')
    const testsBefore = await testsEditor.textContent()
    await testsEditor.focus()
    await page.keyboard.press('a')
    await expect(testsEditor).toContainText('class PublicFeedTests')
    expect(await testsEditor.textContent()).toBe(testsBefore)
    await page.getByRole('tab', { name: 'posts/views.py' }).click()
    expect(await current(page)).toContain(filter)
    await editor(page).focus()
    await page.keyboard.press('ControlOrMeta+z')
    await expect(editor(page)).toContainText('Post.objects.order_by(')
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await expect(editor(page)).toContainText(filter)
    const run = await submit(page, true)
    expect(run.revision).toBeGreaterThan(0)
    await expect(page.getByText('3 of 3 tests passed', { exact: true })).toBeVisible({ timeout: 15_000 })
    await expect(page.getByText('Challenge completed', { exact: false })).toBeVisible()
    await page.screenshot({ path: info.outputPath('passing.png') })
    await page.getByRole('link', { name: 'Challenges', exact: true }).click()
    await expect(page.getByText(`1 of ${total} solved`)).toBeVisible()
    await page.getByRole('link', { name: 'Review', exact: true }).click()
    await expect(editor(page)).toContainText(filter)
  })

  await test.step('C shows a syntax error and jumps to the traceback', async () => {
    await replace(page, 'def broken(\n')
    await submit(page)
    await expect(page.getByText(/SyntaxError:/).first()).toBeVisible({ timeout: 15_000 })
    await page.getByRole('button', { name: 'posts/views.py:1', exact: true }).click()
    await expect(editor(page)).toBeFocused()
    await expect(page.locator('.cm-trace-line')).toContainText('def broken(')
    await page.screenshot({ path: info.outputPath('traceback.png') })
  })

  await test.step('D autosaves before refresh and restores the saved text', async () => {
    const saved = page.waitForResponse((response) =>
      response.request().method() === 'PUT' && response.url().endsWith('/draft/') && response.ok())
    await replace(page, fixed + '\n# autosaved after syntax failure\n')
    await saved
    await waitSaved(page)
    await page.reload()
    await expect(editor(page)).toContainText('# autosaved after syntax failure')
  })

  await test.step('E keeps newer edits while the submitted snapshot finishes', async () => {
    const slow = 'from time import sleep\n' + fixed.replace('    posts =', '    sleep(1.5)\n    posts =')
    const submissions: string[] = []
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().endsWith('/runs/')) submissions.push(request.url())
    })
    await replace(page, slow)
    const run = await submit(page)
    await expect(page.getByRole('button', { name: 'Running…' })).toBeDisabled()
    await replace(page, fixed + '\n# newer during execution\n')
    await page.keyboard.press('ControlOrMeta+Enter')
    await expect(page.getByText('Earlier revision. Line positions may have changed.')).toBeVisible()
    await waitSaved(page)
    await page.reload()
    await expect(editor(page)).toContainText('# newer during execution')
    await expect(page.getByText('3 of 3 tests passed', { exact: true })).toBeVisible({ timeout: 20_000 })
    await expect(page.locator('.result-overview')).toContainText(`Revision ${run.revision}`)
    await expect(editor(page)).toContainText('# newer during execution')
    expect(submissions).toHaveLength(1)
    await waitSaved(page)
  })

  await test.step('F resets the starter and retains completion', async () => {
    await page.getByRole('button', { name: 'Reset', exact: true }).click()
    await expect(page.getByRole('dialog')).toContainText('Your test attempts and completion will be kept.')
    await page.getByRole('button', { name: 'Cancel' }).click()
    await expect(editor(page)).toContainText('# newer during execution')
    await page.getByRole('button', { name: 'Reset', exact: true }).click()
    await page.getByRole('button', { name: 'Reset draft' }).click()
    await expect(editor(page)).toContainText('Post.objects.order_by(')
    await expect(editor(page)).not.toContainText('# newer during execution')
    await editor(page).focus()
    await page.keyboard.press('ControlOrMeta+z')
    await expect(editor(page)).not.toContainText('# newer during execution')
    await expect(page.getByText(`1 of ${total} solved`)).toBeVisible()
  })

  await test.step('G detects a two-tab conflict and preserves both versions', async () => {
    const other = await context.newPage()
    await other.goto(path)
    await expect(editor(other)).toBeVisible()
    await replace(page, starter + '\n# first tab\n')
    await page.keyboard.press('ControlOrMeta+s')
    await waitSaved(page)
    await replace(other, starter + '\n# second tab\n')
    await expect(other.getByText('Revision conflict', { exact: true })).toBeVisible()
    await other.getByRole('button', { name: 'Compare drafts' }).click()
    const compare = other.getByRole('dialog')
    await expect(compare).toContainText('# first tab')
    await expect(compare).toContainText('# second tab')
    await other.screenshot({ path: info.outputPath('conflict.png') })
    const saved = await page.request.get('/api/challenges/public-feed/')
    const before = await saved.json() as { files: { path: string; text: string }[] }
    expect(before.files.find((file) => file.path === 'posts/views.py')?.text).toContain('# first tab')
    await other.getByRole('button', { name: 'Keep and save my changes' }).click()
    await waitSaved(other)
    await other.reload()
    await expect(editor(other)).toContainText('# second tab')
    await expect(editor(page)).toContainText('# first tab')
    await other.close()
  })
})
