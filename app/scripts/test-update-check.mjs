import assert from 'node:assert/strict'
import http from 'node:http'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const {
  checkUpdateFeed,
  compareVersions,
  isNewerVersion,
  parseUpdateFeed
} = require('../.tmp/store-test/main/update-check.js')

// 1. Version comparison.
assert.equal(compareVersions('0.1.0', '0.1.0'), 0)
assert.equal(compareVersions('0.1.1', '0.1.0'), 1)
assert.equal(compareVersions('0.2.0', '0.1.9'), 1)
assert.equal(compareVersions('1.0.0', '0.9.9'), 1)
assert.equal(compareVersions('v0.1.0', '0.1.0'), 0)
assert.equal(compareVersions('0.1.0-beta.2', '0.1.0-beta.1'), 1)
assert.equal(compareVersions('0.1.0-beta.1', '0.1.0'), -1)
assert.equal(compareVersions('0.1.0', '0.1.0-beta.1'), 1)
assert.equal(isNewerVersion('0.1.1', '0.1.0'), true)
assert.equal(isNewerVersion('0.1.0', '0.1.0'), false)
assert.equal(isNewerVersion('0.0.9', '0.1.0'), false)
assert.throws(() => compareVersions('not-a-version', '0.1.0'))

// 2. Feed validation.
const feed = parseUpdateFeed({
  version: 'v0.2.0',
  downloadUrl: 'https://example.com/DDLORB-0.2.0-win.zip',
  notes: '修复了一些问题'
})
assert.equal(feed.version, '0.2.0')
assert.equal(feed.downloadUrl, 'https://example.com/DDLORB-0.2.0-win.zip')
assert.equal(feed.notes, '修复了一些问题')
assert.throws(() => parseUpdateFeed({ version: '0.2.0' }))
assert.throws(() =>
  parseUpdateFeed({ version: '0.2.0', downloadUrl: 'file:///tmp/a.zip' })
)
assert.throws(() =>
  parseUpdateFeed({ version: 'bad', downloadUrl: 'https://example.com/a' })
)

// 3. Fake-fetch checks (no network).
const fakeResponse = (body, ok = true, status = 200) => ({
  ok,
  status,
  json: async () => body
})

const available = await checkUpdateFeed({
  feedUrl: 'https://example.com/version.json',
  currentVersion: '0.1.0',
  fetchImpl: async () => fakeResponse({
    version: '0.2.0',
    downloadUrl: 'https://example.com/new.zip',
    notes: '新版本'
  }),
  now: () => new Date('2026-10-18T00:00:00.000Z')
})
assert.equal(available.status, 'available')
assert.equal(available.currentVersion, '0.1.0')
assert.equal(available.latestVersion, '0.2.0')
assert.equal(available.downloadUrl, 'https://example.com/new.zip')
assert.equal(available.feedConfigured, true)
assert.equal(available.checkedAt, '2026-10-18T00:00:00.000Z')

const upToDate = await checkUpdateFeed({
  feedUrl: 'https://example.com/version.json',
  currentVersion: '0.1.0',
  fetchImpl: async () => fakeResponse({
    version: '0.1.0',
    downloadUrl: 'https://example.com/same.zip'
  })
})
assert.equal(upToDate.status, 'up-to-date')
assert.equal(upToDate.latestVersion, '0.1.0')

const httpError = await checkUpdateFeed({
  feedUrl: 'https://example.com/version.json',
  currentVersion: '0.1.0',
  fetchImpl: async () => fakeResponse({}, false, 500)
})
assert.equal(httpError.status, 'error')
assert.match(httpError.error, /HTTP 500/)

const badJson = await checkUpdateFeed({
  feedUrl: 'https://example.com/version.json',
  currentVersion: '0.1.0',
  fetchImpl: async () => ({
    ok: true,
    status: 200,
    json: async () => {
      throw new Error('invalid json')
    }
  })
})
assert.equal(badJson.status, 'error')

const disabled = await checkUpdateFeed({
  feedUrl: '',
  currentVersion: '0.1.0'
})
assert.equal(disabled.status, 'disabled')
assert.equal(disabled.feedConfigured, false)

// 4. Real local HTTP fetch (validates the production fetch path).
const server = http.createServer((_request, response) => {
  response.writeHead(200, { 'content-type': 'application/json' })
  response.end(
    JSON.stringify({
      version: '0.3.0',
      downloadUrl: 'https://example.com/local.zip'
    })
  )
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
try {
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  const local = await checkUpdateFeed({
    feedUrl: `http://127.0.0.1:${address.port}/version.json`,
    currentVersion: '0.1.0',
    timeoutMs: 5000
  })
  assert.equal(local.status, 'available')
  assert.equal(local.latestVersion, '0.3.0')
} finally {
  await new Promise((resolve) => server.close(resolve))
}

// 5. A server that sends headers and then stalls mid-body must still time out.
//    The abort timer has to stay alive while response.json() is being read.
const stalledBody = await checkUpdateFeed({
  feedUrl: 'https://example.com/version.json',
  currentVersion: '0.2.2',
  timeoutMs: 40,
  fetchImpl: async (_url, init) => ({
    ok: true,
    status: 200,
    json: () =>
      new Promise((_resolve, reject) => {
        const abort = () =>
          reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))
        if (init.signal.aborted) abort()
        else init.signal.addEventListener('abort', abort, { once: true })
      })
  })
})
assert.equal(stalledBody.status, 'error')
assert.match(stalledBody.error, /超时/)

console.log('update-check tests passed')
