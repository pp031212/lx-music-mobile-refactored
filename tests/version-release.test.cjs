const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')

const project = require('../package.json')
const repositoryUrl = project.repository.url.replace(/^git\+/, '').replace(/\.git$/, '')
const releaseEndpoint = 'https://api.github.com/repos/pp031212/lx-music-mobile-refactored/releases?per_page=20'
const apk = abi => ({ name: 'lx-music-mobile-refactored-v1.9.4-upstream-sync-' + abi + '.apk', state: 'uploaded' })

function setup({ releases = [], abis = [], result = { statusCode: 200, bytesWritten: 10 } } = {}) {
  const exports = {}
  const calls = { requests: [], downloads: [], installs: [] }
  const deps = {
    '@/utils/request': {
      httpGet(url, options, done) {
        calls.requests.push(url)
        done(null, { statusCode: 200 }, releases)
      },
    },
    '@/utils': {
      compareVer(a, b) { return a.localeCompare(b, undefined, { numeric: true }) },
    },
    '../../package.json': project,
    '@/utils/fs': {
      temporaryDirectoryPath: '/cache',
      downloadFile(url, target) {
        calls.downloads.push({ url, target })
        return { promise: Promise.resolve(result) }
      },
    },
    '@/utils/nativeModules/utils': {
      getSupportedAbis: async() => abis,
      installApk: async(...args) => { calls.installs.push(args) },
    },
    '@/config/constant': { APP_PROVIDER_NAME: 'cn.toside.music.mobile.provider' },
    '@/config/repository': { PROJECT_REPOSITORY_URL: repositoryUrl },
  }
  const filename = path.resolve(__dirname, '../src/utils/version.js')
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  vm.runInNewContext(outputText, { exports, require(name) { assert.ok(Object.hasOwn(deps, name), name); return deps[name] } }, { filename })
  return { ...exports, calls }
}

test('checks the independent release channel and picks a published APK in device ABI order', async() => {
  const releases = [
    { tag_name: 'v1.9.2', body: 'Earlier release' },
    { tag_name: 'v1.9.5', draft: true },
    { tag_name: 'v1.9.6', prerelease: true },
    { tag_name: 'v1.9.4', body: 'Current release', assets: [apk('arm64-v8a'), apk('x86_64')] },
  ]
  const { getVersionInfo, calls } = setup({ releases, abis: ['x86_64', 'arm64-v8a'] })
  const info = await getVersionInfo()
  assert.deepEqual(calls.requests, [releaseEndpoint])
  assert.equal(info.version, '1.9.4')
  assert.equal(info.desc, 'Current release')
  assert.deepEqual(Array.from(info.history, item => item.version), ['1.9.2'])
  assert.equal(info.apkUrl, repositoryUrl + '/releases/download/v1.9.4/' + apk('x86_64').name)
})

test('falls back to a universal APK and reports a missing compatible release asset', async() => {
  const releases = [{ tag_name: 'v1.9.4', assets: [apk('arm64-v8a')] }]
  assert.equal((await setup({ releases, abis: ['x86'] }).getVersionInfo()).apkUrl, null)
  releases[0].assets.push(apk('universal'))
  assert.equal((await setup({ releases, abis: ['x86'] }).getVersionInfo()).apkUrl,
    repositoryUrl + '/releases/download/v1.9.4/' + apk('universal').name)
})

test('offers installation only after an APK download completes successfully', async() => {
  const url = repositoryUrl + '/releases/download/v1.9.4/' + apk('x86_64').name
  const success = setup()
  await success.downloadNewVersion(url)
  assert.deepEqual(success.calls.downloads, [{ url, target: '/cache/lx-music-mobile-refactored.apk' }])
  assert.equal(success.calls.installs.length, 1)
  for (const result of [{ statusCode: 404, bytesWritten: 100 }, { statusCode: 200, bytesWritten: 0 }]) {
    const failed = setup({ result })
    await assert.rejects(failed.downloadNewVersion(url), /APK download failed/)
    await assert.rejects(failed.updateApp(), /Save Path is null/)
    assert.equal(failed.calls.installs.length, 0)
  }
})
