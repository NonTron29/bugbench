import { expect, test } from '@playwright/test'

test('write and run personal tests without changing the locked suite or earning a pass', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop' || process.env.BUGBENCH_PERSONAL_TESTS !== '1', 'Opt-in Docker workflow')
  test.setTimeout(60_000)

  await page.goto('/challenges/public-feed')
  const { total } = await (await page.request.get("/api/challenges/")).json() as { total: number }
  const tabs = (name: string) => page.getByRole('tab', { name, exact: true })
  const explorer = page.getByRole('region', { name: 'Test explorer' })
  await tabs('Tests').click()
  const lockedCase = explorer.locator('details').filter({ hasText: 'Draft posts should be excluded from the public feed' })
  await lockedCase.locator('summary').first().click()
  await lockedCase.getByRole('button', { name: 'View Test Source', exact: true }).click()
  const locked = page.getByRole('textbox', { name: 'Editor for posts/tests.py' })
  await expect(locked).toHaveAttribute('contenteditable', 'false')

  const results = page.getByRole('tabpanel', { name: 'Test Results' })
  const personal = page.getByRole('region', { name: 'My tests' })
  await personal.getByRole('button', { name: 'Edit my tests' }).click()
  const editor = page.getByRole('textbox', { name: 'Editor for my_tests.py' })
  await expect(editor).toHaveAttribute('contenteditable', 'true')
  await editor.focus()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.insertText([
    'from django.test import TestCase',
    '',
    'class MyTests(TestCase):',
    '    def test_my_feed_response(self):',
    '        response = self.client.get("/api/posts/")',
    '        self.assertEqual(response.status_code, 200)',
    '',
  ].join('\n'))

  await personal.getByRole('button', { name: 'Run my tests', exact: true }).click()
  await expect(page.getByText('1 of 1 tests passed', { exact: true })).toBeVisible({ timeout: 15_000 })
  await expect(results.getByText('test_my_feed_response', { exact: true })).toBeVisible()
  await expect(page.getByText(`0 of ${total} solved`, { exact: true })).toBeVisible()

  await page.reload()
  await expect(page.getByText('1 of 1 tests passed', { exact: true })).toBeVisible()
  await tabs('Tests').click()
  await personal.getByRole('button', { name: 'Edit my tests' }).click()
  await expect(editor).toContainText('test_my_feed_response')

  await page.getByRole('button', { name: /^Run Tests/ }).click()
  await expect(page.getByText('1 of 3 tests passed', { exact: true })).toBeVisible({ timeout: 15_000 })
  await expect(results.getByText('test_my_feed_response', { exact: true })).toHaveCount(0)
  await tabs('History').click()
  await expect(page.getByRole('row', { name: /Attempt 1.*My tests/ })).toBeVisible()
  await expect(page.getByText(`0 of ${total} solved`, { exact: true })).toBeVisible()
})
